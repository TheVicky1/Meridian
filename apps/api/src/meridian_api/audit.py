"""EU AI Act immutable append-only audit_logs helper."""

from __future__ import annotations

import json
from typing import Any
from uuid import uuid4

from sqlalchemy import text


def record_audit_log(
    conn: Any,
    *,
    is_pg: bool,
    org_id: str,
    actor_id: str,
    action: str,
    target_id: str | None = None,
    metadata: dict[str, Any] | None = None,
) -> str:
    """Append an immutable audit log entry to audit_logs."""
    audit_id = str(uuid4())
    id_expr = "CAST(:id AS uuid)" if is_pg else ":id"
    org_expr = "CAST(:org_id AS uuid)" if is_pg else ":org_id"
    meta_expr = "CAST(:metadata AS jsonb)" if is_pg else ":metadata"

    conn.execute(
        text(
            f"""
            INSERT INTO audit_logs (id, org_id, actor_id, action, target_id, metadata)
            VALUES ({id_expr}, {org_expr}, :actor_id, :action, :target_id, {meta_expr})
            """
        ),
        {
            "id": audit_id,
            "org_id": org_id,
            "actor_id": actor_id,
            "action": action,
            "target_id": target_id,
            "metadata": json.dumps(metadata or {}),
        },
    )
    return audit_id
