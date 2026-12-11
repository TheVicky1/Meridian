"""JSON Schema export utilities for OpenCassetteV1 and related models."""

from __future__ import annotations

import json
import sys
from pathlib import Path

from cassette_schema.models import (
    ActionFingerprintVector,
    OpenCassetteV1,
    StackSnapshot,
    Step,
    ToolCall,
)


def export_schemas(output_dir: Path | None = None) -> dict[str, dict]:
    """Return JSON Schemas for core models, optionally writing them to disk."""
    schemas = {
        "open_cassette_v1": OpenCassetteV1.model_json_schema(),
        "stack_snapshot": StackSnapshot.model_json_schema(),
        "step": Step.model_json_schema(),
        "tool_call": ToolCall.model_json_schema(),
        "action_fingerprint_vector": ActionFingerprintVector.model_json_schema(),
    }
    if output_dir is not None:
        output_dir.mkdir(parents=True, exist_ok=True)
        for name, schema in schemas.items():
            (output_dir / f"{name}.schema.json").write_text(
                json.dumps(schema, indent=2) + "\n", encoding="utf-8"
            )
    return schemas


if __name__ == "__main__":
    target = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("schemas")
    export_schemas(target)
    print(f"Exported schemas to {target.resolve()}")
