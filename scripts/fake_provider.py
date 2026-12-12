"""Fake LLM provider for the docker compose e2e smoke test (OpenAI / Anthropic / Gemini shapes).

Mimics real provider behaviour that matters to a proxy:
- gzip-compressed JSON bodies when the client sends Accept-Encoding: gzip (OpenAI does this)
- SSE streaming
- tool calls
- an error mode (?fail=500) and a slow mode (?slow=5)
Records the headers it received at GET /_last so the test can assert what was forwarded.
"""
from __future__ import annotations

import asyncio
import gzip
import json
import os
import time

from fastapi import FastAPI, Request, Response
from fastapi.responses import JSONResponse, StreamingResponse

app = FastAPI()
LAST: dict = {}
DRIFT = {"on": False}


def _maybe_gzip(req: Request, payload: dict, status: int = 200) -> Response:
    body = json.dumps(payload).encode()
    if "gzip" in req.headers.get("accept-encoding", ""):
        return Response(gzip.compress(body), status_code=status, media_type="application/json",
                        headers={"content-encoding": "gzip"})
    return Response(body, status_code=status, media_type="application/json")


async def _common(req: Request) -> dict:
    body = await req.json()
    LAST.clear()
    LAST.update({"path": req.url.path, "headers": dict(req.headers), "body": body})
    if req.query_params.get("slow"):
        await asyncio.sleep(float(req.query_params["slow"]))
    return body


@app.get("/_last")
async def last() -> dict:
    return LAST


@app.post("/_drift/{state}")
async def drift(state: str) -> dict:
    DRIFT["on"] = state == "on"
    return DRIFT


def _openai_tools() -> list[dict]:
    if DRIFT["on"]:  # drifted behaviour: edits without reading first
        return [{"id": "call_1", "type": "function", "function": {"name": "edit_file", "arguments": json.dumps({"path": "app.py"})}}]
    return [
        {"id": "call_1", "type": "function", "function": {"name": "read_file", "arguments": json.dumps({"path": "app.py"})}},
        {"id": "call_2", "type": "function", "function": {"name": "read_file", "arguments": json.dumps({"path": "util.py"})}},
        {"id": "call_3", "type": "function", "function": {"name": "edit_file", "arguments": json.dumps({"path": "app.py"})}},
    ]


@app.post("/v1/chat/completions")
async def openai_chat(req: Request) -> Response:
    body = await _common(req)
    if req.query_params.get("fail"):
        return JSONResponse({"error": {"message": "upstream exploded", "type": "server_error"}}, status_code=int(req.query_params["fail"]))
    model = body.get("model", "gpt-4o")
    if body.get("stream"):
        async def gen():
            for i, piece in enumerate(["Hello", " from", " fake", " upstream"]):
                chunk = {"id": "chatcmpl-1", "object": "chat.completion.chunk", "created": int(time.time()), "model": model,
                         "choices": [{"index": 0, "delta": {"content": piece}, "finish_reason": None}]}
                yield f"data: {json.dumps(chunk)}\n\n".encode()
                await asyncio.sleep(0.05)
            final = {"id": "chatcmpl-1", "object": "chat.completion.chunk", "created": int(time.time()), "model": model,
                     "choices": [{"index": 0, "delta": {}, "finish_reason": "stop"}],
                     "usage": {"prompt_tokens": 12, "completion_tokens": 4, "total_tokens": 16}}
            yield f"data: {json.dumps(final)}\n\n".encode()
            yield b"data: [DONE]\n\n"
        return StreamingResponse(gen(), media_type="text/event-stream")
    return _maybe_gzip(req, {
        "id": "chatcmpl-1", "object": "chat.completion", "created": int(time.time()), "model": model,
        "system_fingerprint": "fp_test123",
        "choices": [{"index": 0, "message": {"role": "assistant", "content": "Done. Contact me at jane@example.com",
                                              "tool_calls": _openai_tools()}, "finish_reason": "tool_calls"}],
        "usage": {"prompt_tokens": 120, "completion_tokens": 40, "total_tokens": 160},
    })


@app.post("/v1/messages")
async def anthropic_messages(req: Request) -> Response:
    body = await _common(req)
    model = body.get("model", "claude-x")
    if body.get("stream"):
        async def gen():
            events = [
                ("message_start", {"type": "message_start", "message": {"id": "msg_1", "type": "message", "role": "assistant", "model": model, "content": [], "usage": {"input_tokens": 20, "output_tokens": 1}}}),
                ("content_block_start", {"type": "content_block_start", "index": 0, "content_block": {"type": "text", "text": ""}}),
                ("content_block_delta", {"type": "content_block_delta", "index": 0, "delta": {"type": "text_delta", "text": "Hi there"}}),
                ("content_block_stop", {"type": "content_block_stop", "index": 0}),
                ("message_delta", {"type": "message_delta", "delta": {"stop_reason": "end_turn"}, "usage": {"output_tokens": 3}}),
                ("message_stop", {"type": "message_stop"}),
            ]
            for name, data in events:
                yield f"event: {name}\ndata: {json.dumps(data)}\n\n".encode()
                await asyncio.sleep(0.02)
        return StreamingResponse(gen(), media_type="text/event-stream")
    return _maybe_gzip(req, {
        "id": "msg_1", "type": "message", "role": "assistant", "model": model,
        "content": [{"type": "text", "text": "Reading files."},
                    {"type": "tool_use", "id": "toolu_1", "name": "read_file", "input": {"path": "a.py"}}],
        "stop_reason": "tool_use", "usage": {"input_tokens": 50, "output_tokens": 20},
    })


@app.post("/v1beta/models/{model_action:path}")
async def gemini(req: Request, model_action: str) -> Response:
    await _common(req)
    payload = {"candidates": [{"content": {"role": "model", "parts": [{"text": "Gemini says hi"}]}, "finishReason": "STOP"}],
               "usageMetadata": {"promptTokenCount": 7, "candidatesTokenCount": 3, "totalTokenCount": 10},
               "modelVersion": model_action.split(":")[0]}
    if "streamGenerateContent" in model_action:
        async def gen():
            yield f"data: {json.dumps(payload)}\n\n".encode()
        return StreamingResponse(gen(), media_type="text/event-stream")
    return _maybe_gzip(req, payload)


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=int(os.environ.get("PORT", "19999")), log_level="warning")
