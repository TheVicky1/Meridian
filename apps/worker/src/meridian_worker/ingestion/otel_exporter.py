"""OpenTelemetry Span Exporter (MRD-V14): exports cassettes & fingerprints for Datadog/Grafana."""

from __future__ import annotations

from typing import Any

from cassette_schema import ActionFingerprintVector, OpenCassetteV1, cassette_to_otel_attributes


def export_cassette_as_otel_spans(
    cassette: OpenCassetteV1,
    fingerprint: ActionFingerprintVector | None = None,
) -> dict[str, Any]:
    """Serialize an OpenCassetteV1 and optional fingerprint into OTel OTLP-compatible span JSON."""
    root_attrs = cassette_to_otel_attributes(cassette)
    if fingerprint is not None:
        root_attrs.update(
            {
                "meridian.fingerprint.files_read_before_edit": fingerprint.files_read_before_edit,
                "meridian.fingerprint.tests_run_before_done": fingerprint.tests_run_before_done,
                "meridian.fingerprint.checks_before_write_actions": fingerprint.checks_before_write_actions,
                "meridian.fingerprint.read_before_write_ratio": fingerprint.read_before_write_ratio,
                "meridian.fingerprint.refusal_flag": fingerprint.refusal_flag,
            }
        )

    child_spans = [
        {
            "name": f"meridian.step.{step.role.value}",
            "step_index": step.step_index,
            "attributes": {
                "meridian.step.role": step.role.value,
                "meridian.step.thinking_tokens": step.thinking_tokens,
                "meridian.step.latency_ms": step.latency_ms,
                "meridian.step.cost_usd": step.cost_usd,
                "meridian.step.tool_names": [tc.name for tc in step.tool_calls],
            },
        }
        for step in cassette.steps
    ]

    return {
        "trace_id": cassette.otel_trace_id or cassette.session_id,
        "root_span": {
            "name": f"meridian.agent.{cassette.agent_id}",
            "attributes": root_attrs,
        },
        "child_spans": child_spans,
    }
