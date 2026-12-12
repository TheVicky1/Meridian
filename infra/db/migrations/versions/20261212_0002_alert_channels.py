"""Create alert_channels (previously created at request time by apps/api).

Revision ID: 20261212_0002
Revises: 20261212_0001
Create Date: 2026-12-12 18:30:00
"""

from __future__ import annotations

from alembic import op

revision: str = "20261212_0002"
down_revision: str | None = "20261212_0001"
branch_labels: str | tuple[str, ...] | None = None
depends_on: str | tuple[str, ...] | None = None


def upgrade() -> None:
    # IF NOT EXISTS: databases that already served alert requests have this table,
    # created on the fly by the API with the same definition.
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS alert_channels (
          id UUID PRIMARY KEY,
          agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
          channel_type TEXT NOT NULL,
          target_url TEXT NOT NULL,
          config JSONB NOT NULL DEFAULT '{}'::jsonb,
          enabled BOOLEAN NOT NULL DEFAULT true,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS idx_alert_channels_agent ON alert_channels (agent_id);
        """
    )


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS alert_channels;")
