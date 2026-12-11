"""Unit tests for OpenAI, Anthropic, and Gemini exchange parsers and hashing."""

import json

from cassette_schema import Provider

from meridian_proxy.adapters import (
    parse_anthropic_exchange,
    parse_gemini_exchange,
    parse_openai_exchange,
)
from meridian_proxy.hashing import extract_attachment_hashes


def test_openai_sse_tool_call_delta_reassembly() -> None:
    sse = (
        'data: {"model":"gpt-4.1","system_fingerprint":"fp_1","choices":[{"delta":{"tool_calls":[{"index":0,"id":"tc_1","function":{"name":"check_order","arguments":"{\\"order"}}]}}]}\n\n'
        'data: {"model":"gpt-4.1","choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"_id\\":\\"1042\\"}"}}]},"finish_reason":"tool_calls"}],"usage":{"prompt_tokens":50,"completion_tokens":15,"prompt_tokens_details":{"cached_tokens":32},"completion_tokens_details":{"reasoning_tokens":8}}}\n\n'
        "data: [DONE]\n\n"
    ).encode("utf-8")

    ex = parse_openai_exchange(
        agent_id="ag_1",
        session_id="sess_1",
        otel_trace_id=None,
        request_body={"model": "gpt-4.1", "stream": True, "messages": [{"role": "system", "content": "Be safe"}]},
        request_headers={},
        response_headers={},
        raw_response=sse,
        is_stream=True,
        latency_ms=120,
    )
    assert ex.tool_calls == [{"id": "tc_1", "name": "check_order", "arguments": {"order_id": "1042"}}]
    assert ex.thinking_tokens == 8
    assert ex.cache_read_tokens == 32
    assert ex.stop_reason == "tool_calls"
    assert ex.stack_snapshot.system_fingerprint == "fp_1"
    assert ex.stack_snapshot.system_prompt_hash is not None


def test_anthropic_sse_thinking_and_tool_use() -> None:
    sse = (
        'event: message_start\ndata: {"type":"message_start","message":{"model":"claude-sonnet-4-6","usage":{"input_tokens":100,"cache_read_input_tokens":80}}}\n\n'
        'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"thinking_delta","thinking":"Let me read the file first before editing."}}\n\n'
        'event: content_block_start\ndata: {"type":"content_block_start","index":1,"content_block":{"type":"tool_use","id":"toolu_1","name":"read_file"}}\n\n'
        'event: content_block_delta\ndata: {"type":"content_block_delta","index":1,"delta":{"type":"input_json_delta","partial_json":"{\\"path\\":\\"app.py\\"}"}}\n\n'
        'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"tool_use"},"usage":{"output_tokens":25}}\n\n'
    ).encode("utf-8")

    ex = parse_anthropic_exchange(
        agent_id="ag_2",
        session_id="sess_2",
        otel_trace_id=None,
        request_body={"model": "claude-sonnet-4-6", "thinking": {"type": "enabled", "effort": "high"}},
        request_headers={"anthropic-version": "2026-01-01"},
        response_headers={},
        raw_response=sse,
        is_stream=True,
        latency_ms=250,
    )
    assert ex.provider == Provider.ANTHROPIC
    assert ex.tool_calls == [{"id": "toolu_1", "name": "read_file", "arguments": {"path": "app.py"}}]
    assert ex.thinking_tokens > 0
    assert ex.cache_read_tokens == 80
    assert ex.stack_snapshot.reasoning_effort == "high"


def test_gemini_json_and_attachment_hashing() -> None:
    req = {
        "contents": [
            {
                "role": "user",
                "parts": [
                    {"text": "Check receipt"},
                    {"inlineData": {"mimeType": "image/png", "data": "iVBORw0KGgoAAAANS"}},
                ],
            }
        ]
    }
    resp = json.dumps(
        {
            "candidates": [
                {
                    "content": {"parts": [{"functionCall": {"name": "verify_receipt", "args": {"id": "r1"}}}]},
                    "finishReason": "STOP",
                }
            ],
            "usageMetadata": {"promptTokenCount": 40, "candidatesTokenCount": 12, "thoughtsTokenCount": 15},
        }
    ).encode("utf-8")

    ex = parse_gemini_exchange(
        agent_id="ag_3",
        model_id="gemini-2.5-pro",
        session_id=None,
        otel_trace_id=None,
        request_body=req,
        request_headers={},
        response_headers={},
        raw_response=resp,
        is_stream=False,
        latency_ms=180,
    )
    assert len(extract_attachment_hashes(req)) == 1
    assert len(ex.stack_snapshot.attachment_hashes) == 1
    assert ex.tool_calls[0]["name"] == "verify_receipt"
    assert ex.thinking_tokens == 15
