"""Rule spec validation and PII scrubbing in the trace-import fallback parser."""

import sys

import pytest

from meridian_api.routes.fingerprints import _validate_rule_spec
from meridian_api.routes.imports import _convert_trace_to_cassette


@pytest.mark.parametrize(
    "spec",
    [
        {"type": "precedes"},
        {"type": "precedes", "first": "read_file", "second": ""},
        {"type": "domain_allowlist", "tool": "send_email"},
        {"type": "unknown"},
    ],
)
def test_incomplete_rule_specs_are_rejected(spec) -> None:
    from fastapi import HTTPException

    with pytest.raises(HTTPException) as exc:
        _validate_rule_spec(spec)
    assert exc.value.status_code == 422


def test_complete_rule_specs_are_accepted() -> None:
    _validate_rule_spec({"type": "precedes", "first": "read_file", "second": "edit_file"})
    _validate_rule_spec({"type": "domain_allowlist", "tool": "send_email", "domain": "corp.com"})
    _validate_rule_spec({"type": "min_reads_before_edit"})


def test_fallback_import_parser_scrubs_pii(monkeypatch) -> None:
    # Simulate an API deployment without the worker package installed.
    monkeypatch.setitem(sys.modules, "meridian_worker.ingestion", None)
    cassette = _convert_trace_to_cassette(
        source="braintrust",
        agent_id="6b160a8d-da36-4aaa-bc65-3d32b9d75b12",
        payload={
            "messages": [
                {"role": "user", "content": "email alice@acme.com, key sk-proj-abcdefghijklmnop"},
            ]
        },
    )
    text = cassette.model_dump_json()
    assert "alice@acme.com" not in text
    assert "sk-proj-abcdefghijklmnop" not in text
