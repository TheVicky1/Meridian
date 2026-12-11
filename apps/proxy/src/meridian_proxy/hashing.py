"""Deterministic SHA-256 hashing for Stack Snapshots and multimodal attachments."""

from __future__ import annotations

import hashlib
import json
from typing import Any


def sha256_canonical(obj: Any) -> str | None:
    """Return 'sha256:<hex>' for a JSON-serializable object, or None if empty."""
    if obj is None or obj == "" or obj == []:
        return None
    if isinstance(obj, str):
        payload = obj.encode("utf-8")
    else:
        payload = json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode(
            "utf-8"
        )
    return f"sha256:{hashlib.sha256(payload).hexdigest()}"


def extract_attachment_hashes(request_body: dict[str, Any]) -> list[str]:
    """Extract SHA-256 hashes for multimodal image/file/inlineData parts without storing blobs."""
    hashes: list[str] = []

    def _walk(node: Any) -> None:
        if isinstance(node, dict):
            # OpenAI image_url / input_image
            if node.get("type") in {"image_url", "input_image"} and "image_url" in node:
                val = node["image_url"]
                url = val.get("url") if isinstance(val, dict) else val
                if isinstance(url, str):
                    h = sha256_canonical(url)
                    if h:
                        hashes.append(h)
            # Anthropic base64 image/document source
            elif node.get("type") in {"image", "document"} and isinstance(node.get("source"), dict):
                data = node["source"].get("data") or node["source"].get("url")
                if isinstance(data, str):
                    h = sha256_canonical(data)
                    if h:
                        hashes.append(h)
            # Gemini inlineData / fileData
            elif "inlineData" in node and isinstance(node["inlineData"], dict):
                data = node["inlineData"].get("data")
                if isinstance(data, str):
                    h = sha256_canonical(data)
                    if h:
                        hashes.append(h)
            else:
                for v in node.values():
                    _walk(v)
        elif isinstance(node, list):
            for item in node:
                _walk(item)

    _walk(request_body)
    return hashes
