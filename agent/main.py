from __future__ import annotations

import logging
import os
import time
import uuid
from pathlib import Path
from typing import Optional

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Header, HTTPException, Request, status
from fastapi.middleware.cors import CORSMiddleware

from agent.config import get_model_config
from agent.graph import run_daily_report, run_draft_instruction
from agent.rag import get_rag_status
from agent.schemas import (
    DraftRequest,
    DraftResponse,
    HealthResponse,
    ReportResponse,
    SimState,
)


_AGENT_ENV = Path(__file__).resolve().parent / ".env"
if _AGENT_ENV.exists():
    load_dotenv(_AGENT_ENV, override=False)

logging.basicConfig(
    level=os.getenv("AGENT_LOG_LEVEL", "INFO").upper(),
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)
logger = logging.getLogger("crossveil.agent")


def _parse_cors_origins() -> list[str]:
    raw = os.getenv(
        "AGENT_CORS_ORIGINS",
        "http://localhost:8080,http://localhost:3000,http://localhost:3100,http://127.0.0.1:8080,http://127.0.0.1:3000,http://127.0.0.1:3100",
    )
    origins = [item.strip() for item in raw.split(",") if item.strip()]
    return origins or ["http://localhost:8080"]


def verify_api_key(x_api_key: Optional[str] = Header(default=None, alias="X-API-Key")) -> None:

    expected = os.getenv("AGENT_API_KEY", "").strip()
    if not expected:
        return
    if not x_api_key or x_api_key != expected:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing X-API-Key",
        )


app = FastAPI(
    title="Crossveil Agent API",
    description="LangGraph + FastAPI backend for Crossveil (daily report + instruction-to-draft).",
    version="0.2.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_parse_cors_origins(),
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "X-API-Key"],
)


@app.middleware("http")
async def request_audit_middleware(request: Request, call_next):
    request_id = uuid.uuid4().hex[:12]
    start = time.perf_counter()
    response = await call_next(request)
    elapsed_ms = round((time.perf_counter() - start) * 1000, 1)
    response.headers["X-Request-Id"] = request_id

    logger.info(
        "req_id=%s method=%s path=%s status=%s elapsed_ms=%s",
        request_id,
        request.method,
        request.url.path,
        response.status_code,
        elapsed_ms,
    )
    return response


@app.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:

    return HealthResponse(
        ok=True,
        model=get_model_config(),
        rag=get_rag_status(),
    )


@app.post(
    "/agent/report",
    response_model=ReportResponse,
    dependencies=[Depends(verify_api_key)],
)
def generate_report(sim_state: SimState) -> ReportResponse:

    result = run_daily_report(sim_state)
    logger.info(
        "daily_report day=%s mode=%s degraded=%s warnings=%d",
        result.day,
        result.mode,
        result.degraded,
        len(result.warnings),
    )
    return result


@app.post(
    "/agent/draft",
    response_model=DraftResponse,
    dependencies=[Depends(verify_api_key)],
)
def generate_draft(payload: DraftRequest) -> DraftResponse:

    result = run_draft_instruction(payload.state, payload.instruction)
    logger.info(
        "draft_instruction day=%s ok=%s op=%s mode=%s degraded=%s has_clarify=%s",
        payload.state.day,
        result.ok,
        result.draft.op if result.draft else "none",
        result.mode,
        result.degraded,
        bool(result.clarify),
    )
    return result
