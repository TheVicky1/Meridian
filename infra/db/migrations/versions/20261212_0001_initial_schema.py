"""Initial PostgreSQL 16 schema for Meridian (all 10 core tables).

Revision ID: 20261212_0001
Revises:
Create Date: 2026-12-12 03:40:00
"""

from __future__ import annotations

from alembic import op

revision: str = "20261212_0001"
down_revision: str | None = None
branch_labels: str | tuple[str, ...] | None = None
depends_on: str | tuple[str, ...] | None = None


def upgrade() -> None:
    op.execute(
        """
        CREATE EXTENSION IF NOT EXISTS pgcrypto;

        CREATE TABLE organizations (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          name TEXT NOT NULL,
          plan TEXT NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'pro', 'enterprise')),
          stripe_customer_id TEXT UNIQUE,
          stripe_subscription_id TEXT,
          retention_days INT NOT NULL DEFAULT 7,
          max_agents INT NOT NULL DEFAULT 1,
          monthly_replay_limit INT NOT NULL DEFAULT 0,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        CREATE TABLE agents (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
          name TEXT NOT NULL,
          ingestion_token_hash TEXT NOT NULL UNIQUE,
          default_provider TEXT NOT NULL,
          circuit_breaker_enabled BOOLEAN NOT NULL DEFAULT false,
          circuit_breaker_state TEXT NOT NULL DEFAULT 'CLOSED' CHECK (circuit_breaker_state IN ('CLOSED', 'TRIPPED')),
          fallback_route JSONB,
          canary_rollout_pct INT NOT NULL DEFAULT 0 CHECK (canary_rollout_pct BETWEEN 0 AND 100),
          max_daily_canary_spend_usd NUMERIC(10,2) NOT NULL DEFAULT 2.00,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        CREATE TABLE encrypted_provider_keys (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
          provider TEXT NOT NULL,
          ciphertext BYTEA NOT NULL,
          key_nonce BYTEA NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          UNIQUE (org_id, provider)
        );

        CREATE TABLE sessions (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
          external_session_id TEXT,
          stack_snapshot JSONB NOT NULL,
          cassette JSONB NOT NULL,
          is_golden BOOLEAN NOT NULL DEFAULT false,
          expires_at TIMESTAMPTZ NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE INDEX idx_sessions_agent_created ON sessions (agent_id, created_at DESC);
        CREATE INDEX idx_sessions_expires_at ON sessions (expires_at);

        CREATE TABLE fingerprints (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          session_id UUID NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
          agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
          vector JSONB NOT NULL,
          rule_violations JSONB NOT NULL DEFAULT '[]'::jsonb,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE INDEX idx_fingerprints_agent_created ON fingerprints (agent_id, created_at DESC);

        CREATE TABLE behaviour_rules (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
          name TEXT NOT NULL,
          rule_spec JSONB NOT NULL,
          source TEXT NOT NULL CHECK (source IN ('manual', 'auto_mined')),
          status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('suggested', 'active', 'disabled')),
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        CREATE TABLE drift_alarms (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
          severity TEXT NOT NULL CHECK (severity IN ('info', 'warning', 'critical')),
          confidence_pct NUMERIC(5,2) NOT NULL,
          p_value DOUBLE PRECISION NOT NULL,
          e_value DOUBLE PRECISION NOT NULL,
          radar_diff JSONB NOT NULL,
          bisect_attribution JSONB,
          evidence_pack JSONB NOT NULL,
          status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'acknowledged', 'resolved')),
          started_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE INDEX idx_drift_alarms_agent_started ON drift_alarms (agent_id, started_at DESC);

        CREATE TABLE replay_jobs (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
          mode TEXT NOT NULL CHECK (mode IN ('step_locked', 'free_run', 'what_if_grid', 'attack_splice', 'bisect')),
          candidate_config JSONB NOT NULL,
          repeat_n INT NOT NULL DEFAULT 1,
          pass_k_rate NUMERIC(5,4),
          avg_fidelity_score NUMERIC(5,4),
          cost_delta_usd NUMERIC(10,4),
          latency_delta_ms INT,
          results JSONB,
          status TEXT NOT NULL DEFAULT 'queued',
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );

        CREATE TABLE usage_ledger (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
          agent_id UUID REFERENCES agents(id) ON DELETE SET NULL,
          usage_type TEXT NOT NULL CHECK (usage_type IN ('canary_spend', 'replay_run')),
          amount NUMERIC(10,4) NOT NULL,
          recorded_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE INDEX idx_usage_org_date ON usage_ledger (org_id, usage_type, recorded_at DESC);

        CREATE TABLE audit_logs (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
          actor_id TEXT NOT NULL,
          action TEXT NOT NULL,
          target_id TEXT,
          metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE INDEX idx_audit_logs_org_created ON audit_logs (org_id, created_at DESC);
        """
    )


def downgrade() -> None:
    op.execute(
        """
        DROP TABLE IF EXISTS audit_logs;
        DROP TABLE IF EXISTS usage_ledger;
        DROP TABLE IF EXISTS replay_jobs;
        DROP TABLE IF EXISTS drift_alarms;
        DROP TABLE IF EXISTS behaviour_rules;
        DROP TABLE IF EXISTS fingerprints;
        DROP TABLE IF EXISTS sessions;
        DROP TABLE IF EXISTS encrypted_provider_keys;
        DROP TABLE IF EXISTS agents;
        DROP TABLE IF EXISTS organizations;
        """
    )
