from __future__ import annotations

import os
from typing import Any

from agent.schemas import TEST_DATA_LABEL

DEFAULT_DEEPSEEK_BASE_URL = "https://api.deepseek.com"
DEFAULT_DEEPSEEK_MODEL = "deepseek-chat"


def get_deepseek_api_key() -> str:

    return os.getenv("DEEPSEEK_API_KEY", "").strip()


def get_model_config() -> dict[str, Any]:

    api_key = get_deepseek_api_key()
    base_url = os.getenv("DEEPSEEK_BASE_URL", DEFAULT_DEEPSEEK_BASE_URL).strip() or DEFAULT_DEEPSEEK_BASE_URL
    model = os.getenv("DEEPSEEK_MODEL", DEFAULT_DEEPSEEK_MODEL).strip() or DEFAULT_DEEPSEEK_MODEL
    return {
        "provider": "deepseek",
        "name": model,
        "baseUrl": base_url,
        "configured": bool(api_key),
    }


__all__ = [
    "DEFAULT_DEEPSEEK_BASE_URL",
    "DEFAULT_DEEPSEEK_MODEL",
    "TEST_DATA_LABEL",
    "get_deepseek_api_key",
    "get_model_config",
]
