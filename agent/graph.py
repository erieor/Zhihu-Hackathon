from __future__ import annotations

from typing import Any, Literal, Optional, TypedDict

from langgraph.graph import END, START, StateGraph

from agent.nodes import (
    draft_node,
    report_node,
    respond_node,
    route_edge,
    route_node,
    validate_node,
)
from agent.schemas import DraftResponse, ReportResponse, SimState


class AgentGraphState(TypedDict, total=False):
    intent: Literal["report", "draft"]
    sim_state: SimState
    instruction: str
    metrics: dict[str, Any]
    risks: list[dict[str, Any]]
    rag_chunks: list[dict[str, Any]]

    draft_markdown: str

    llm_draft_raw: Optional[dict[str, Any]]
    draft_ok: bool
    validated_draft: Optional[dict[str, Any]]
    draft_preview_text: Optional[str]
    draft_preview_lines: list[str]
    draft_reason: Optional[str]
    draft_clarify: Optional[str]

    mode: Literal["llm", "fallback_template", "degraded", "rejected"]
    degraded: bool
    degrade_reason: Optional[str]
    model_name: str
    validation_errors: list[str]
    warnings: list[str]
    response: dict[str, Any]


def build_agent_graph():

    builder = StateGraph(AgentGraphState)
    builder.add_node("route", route_node)
    builder.add_node("report", report_node)
    builder.add_node("draft", draft_node)
    builder.add_node("validate", validate_node)
    builder.add_node("respond", respond_node)

    builder.add_edge(START, "route")
    builder.add_conditional_edges(
        "route",
        route_edge,
        {"report": "report", "draft": "draft"},
    )
    builder.add_edge("report", "validate")
    builder.add_edge("draft", "validate")
    builder.add_edge("validate", "respond")
    builder.add_edge("respond", END)
    return builder.compile()


AGENT_GRAPH = build_agent_graph()


def run_daily_report(sim_state: SimState) -> ReportResponse:

    result = AGENT_GRAPH.invoke({"intent": "report", "sim_state": sim_state})
    return ReportResponse(**result["response"])


def run_draft_instruction(sim_state: SimState, instruction: str) -> DraftResponse:

    result = AGENT_GRAPH.invoke(
        {"intent": "draft", "sim_state": sim_state, "instruction": instruction}
    )
    return DraftResponse(**result["response"])
