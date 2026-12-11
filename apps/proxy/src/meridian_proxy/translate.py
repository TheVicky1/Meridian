"""Cross-provider request body translation for Layer 5 Circuit Breaker & Canary failover."""

from __future__ import annotations

from typing import Any

from cassette_schema import Provider


def translate_subpath(
    subpath: str,
    *,
    source_provider: Provider,
    target_provider: Provider,
) -> str:
    """Translate provider endpoint subpath on cross-provider Circuit Breaker failover."""
    if source_provider == target_provider:
        return subpath
    clean = subpath.lstrip("/")
    if source_provider == Provider.ANTHROPIC and target_provider == Provider.OPENAI:
        if clean == "messages":
            return "chat/completions"
    if source_provider == Provider.OPENAI and target_provider == Provider.ANTHROPIC:
        if clean == "chat/completions":
            return "messages"
    return subpath


def translate_request_body(
    body: dict[str, Any],
    *,
    source_provider: Provider,
    target_provider: Provider,
    target_model: str | None = None,
) -> dict[str, Any]:
    """Translate request payload when Circuit Breaker fails over across provider families."""
    out = dict(body)
    if target_model:
        out["model"] = target_model

    if source_provider == target_provider:
        return out

    # Anthropic -> OpenAI
    if source_provider == Provider.ANTHROPIC and target_provider == Provider.OPENAI:
        messages: list[dict[str, Any]] = []
        if out.get("system"):
            sys_val = out.pop("system")
            sys_text = sys_val if isinstance(sys_val, str) else str(sys_val)
            messages.append({"role": "system", "content": sys_text})
        for msg in out.get("messages") or []:
            messages.append(msg)
        out["messages"] = messages
        out.pop("thinking", None)
        return out

    # OpenAI -> Anthropic
    if source_provider == Provider.OPENAI and target_provider == Provider.ANTHROPIC:
        sys_parts: list[str] = []
        non_sys: list[dict[str, Any]] = []
        for msg in out.get("messages") or []:
            if msg.get("role") in {"system", "developer"}:
                if isinstance(msg.get("content"), str):
                    sys_parts.append(msg["content"])
            else:
                non_sys.append(msg)
        if sys_parts:
            out["system"] = "\n".join(sys_parts)
        out["messages"] = non_sys
        out.setdefault("max_tokens", 4096)
        out.pop("reasoning_effort", None)
        return out

    return out
