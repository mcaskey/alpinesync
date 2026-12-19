"""Cloud + local portable SmartRouter bridge (prefers mike_core, falls back to standalone Gemini 4)."""

from __future__ import annotations

import json
import os
import time
from collections.abc import Sequence
from dataclasses import dataclass, field
from typing import Any

_GEMINI_MODEL_MAP: dict[str, str] = {
    "reasoning": os.environ.get("GOOGLE_GEMINI_PRO_MODEL", "gemini-4-carbon"),
    "analysis": os.environ.get("GOOGLE_GEMINI_PRO_MODEL", "gemini-4-carbon"),
    "legal": os.environ.get("GOOGLE_GEMINI_PRO_MODEL", "gemini-4-carbon"),
    "architecture": os.environ.get("GOOGLE_GEMINI_PRO_MODEL", "gemini-4-carbon"),
    "deep_reasoning": os.environ.get("GOOGLE_GEMINI_PRO_MODEL", "gemini-4-carbon"),
    "coding": os.environ.get("GOOGLE_GEMINI_CODE_MODEL", "gemini-4-neon"),
    "agentic": os.environ.get("GOOGLE_GEMINI_CODE_MODEL", "gemini-4-neon"),
    "lightweight": os.environ.get("GOOGLE_GEMINI_LITE_MODEL", "gemini-3.5-flash-lite"),
    "classify": os.environ.get("GOOGLE_GEMINI_LITE_MODEL", "gemini-3.5-flash-lite"),
    "extract": os.environ.get("GOOGLE_GEMINI_LITE_MODEL", "gemini-3.5-flash-lite"),
}


@dataclass(frozen=True)
class FallbackResourceSnapshot:
    gemini_cloud_available: bool
    google_metal_available: bool = False
    google_metal_models: list[str] = field(default_factory=list)
    local_mlx_available: bool = False
    local_mlx_models: list[str] = field(default_factory=list)
    local_mlx_wakeable: bool = False
    local_ollama_available: bool = False
    local_ollama_models: list[str] = field(default_factory=list)
    colab_cli_available: bool = False
    probe_ms: int = 0
    probe_cache_hit: bool = False


@dataclass(frozen=True)
class FallbackRouteDecision:
    kind: str
    task: str
    tier: str
    model: str | None = None
    thinking_level: str | None = None
    fallback_chain: tuple[str, ...] = ()
    reason: str = ""


def _resolve_fallback_model(task: str, model: str | None = None) -> str:
    if model and str(model).strip():
        return str(model).strip()
    norm = (task or "general").strip().lower()
    return _GEMINI_MODEL_MAP.get(norm, os.environ.get("GOOGLE_GEMINI_MODEL", "gemini-4-hydrogen"))


def probe_all_resources(**kwargs: Any) -> Any:
    """Delegate to `mike_core.llm.probe_all_resources` or return standalone cloud snapshot."""
    try:
        from mike_core.llm import probe_all_resources as _mc_probe

        return _mc_probe(**kwargs)
    except ImportError:
        has_key = bool(os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY"))
        return FallbackResourceSnapshot(gemini_cloud_available=has_key)


def decide_route(task: str = "auto", **kwargs: Any) -> Any:
    """Delegate to `mike_core.llm.decide_route` or return standalone Gemini 4 decision."""
    try:
        from mike_core.llm import decide_route as _mc_decide

        return _mc_decide(task, **kwargs)
    except ImportError:
        norm = "general" if task == "auto" else task
        chosen = _resolve_fallback_model(norm)
        has_key = bool(os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY"))
        return FallbackRouteDecision(
            kind="llm",
            task=norm,
            tier="gemini_cloud" if has_key else "offline",
            model=chosen if has_key else None,
            thinking_level="HIGH" if norm == "reasoning" else None,
            reason="Standalone google-genai Gemini 4 fallback.",
        )


def smart_generate(prompt: str, *, task: str = "auto", **kwargs: Any) -> Any:
    """Use `mike_core.llm.smart_generate` when installed, else standalone `google-genai` Gemini 4."""
    try:
        from mike_core.llm import smart_generate as _mc_smart_generate

        return _mc_smart_generate(prompt, task=task, **kwargs)
    except ImportError:
        from google import genai

        chosen = _resolve_fallback_model(task, kwargs.get("model"))
        client = genai.Client()
        resp = client.models.generate_content(model=chosen, contents=prompt)
        return getattr(resp, "text", str(resp))


def smart_structured(prompt: str, response_schema: Any, *, task: str = "auto", **kwargs: Any) -> Any:
    """Use `mike_core.llm.smart_structured` when installed, else standalone `google-genai` JSON output."""
    if response_schema is None:
        raise ValueError("response_schema is required for smart_structured()")
    try:
        from mike_core.llm import smart_structured as _mc_smart_structured

        return _mc_smart_structured(prompt, response_schema, task=task, **kwargs)
    except ImportError:
        from google import genai
        from google.genai import types as genai_types

        chosen = _resolve_fallback_model(task, kwargs.get("model"))
        client = genai.Client()
        cfg = genai_types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=response_schema,
        )
        resp = client.models.generate_content(model=chosen, contents=prompt, config=cfg)
        raw_text = getattr(resp, "text", str(resp))
        return json.loads(raw_text)


def smart_chat(messages: Sequence[dict[str, Any]], *, task: str = "auto", **kwargs: Any) -> dict[str, Any]:
    """Use `mike_core.llm.smart_chat` when installed, else standalone `google-genai` Gemini 4."""
    try:
        from mike_core.llm import smart_chat as _mc_smart_chat

        return _mc_smart_chat(messages, task=task, **kwargs)
    except ImportError:
        from google import genai

        started = time.monotonic()
        chosen = _resolve_fallback_model(task, kwargs.get("model"))
        joined = "\n\n".join(str(m.get("content", "")) for m in messages if m.get("content"))
        client = genai.Client()
        resp = client.models.generate_content(model=chosen, contents=joined)
        text = getattr(resp, "text", str(resp))
        return {
            "content": text,
            "parsed": None,
            "tier": "gemini_cloud",
            "model": chosen,
            "reasoning": "",
            "auth_mode": "api_key",
            "usage": {"prompt_tokens": 0, "completion_tokens": 0, "thoughts_tokens": 0, "total_tokens": 0},
            "latency_ms": max(0, int(round((time.monotonic() - started) * 1000))),
            "probe_ms": 0,
            "fallback_count": 0,
            "cache_hit": False,
            "route_reason": "Standalone google-genai Gemini 4 fallback.",
            "cu_used": 0.0,
        }
