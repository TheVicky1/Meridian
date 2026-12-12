"""Alerting dispatcher formatting Slack Block Kit, PagerDuty v2, Linear/Jira, Email, and HMAC-signed webhooks."""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import ipaddress
import json
import socket
from dataclasses import dataclass
from typing import Any, Literal
from urllib.parse import urlparse

import httpx

ChannelType = Literal["slack", "pagerduty", "linear", "jira", "email", "webhook"]


def validate_webhook_url(url: str) -> str:
    """Validate that an alert target_url is public HTTP(S) and not an internal/SSRF target."""
    parsed = urlparse(url.strip())
    if parsed.scheme not in {"http", "https"} or not parsed.netloc or not parsed.hostname:
        raise ValueError("target_url must be a valid http:// or https:// URL.")
    host = parsed.hostname.lower()
    if host in {"localhost", "localhost.localdomain"} or host.endswith(".local") or host.endswith(".internal"):
        raise ValueError("target_url cannot point to a local or internal hostname.")
    try:
        ip = ipaddress.ip_address(host)
    except ValueError:
        # Single-label names ("postgres", "api") resolve to sibling containers, and
        # all-numeric hosts ("2130706433") are alternate spellings of an IP address.
        if "." not in host or host.replace(".", "").isdigit():
            raise ValueError("target_url must use a fully qualified public hostname.") from None
        return url.strip()
    if _is_blocked_ip(ip):
        raise ValueError("target_url cannot target private, loopback, or link-local IP addresses.")
    return url.strip()


def _is_blocked_ip(ip: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped:
        ip = ip.ipv4_mapped
    # is_global also excludes shared/CGNAT space (100.64.0.0/10, e.g. Alibaba Cloud's
    # 100.100.100.200 metadata endpoint) and other special-purpose ranges.
    return not ip.is_global or ip.is_multicast


async def assert_resolves_public(url: str) -> str:
    """Resolve the target host right before delivery, refuse internal addresses and
    return the vetted IP to connect to.

    validate_webhook_url only sees the hostname; names like 169.254.169.254.nip.io or a
    customer-controlled DNS record can still point at metadata or internal services.
    The caller must connect to the returned address (not re-resolve the name), otherwise
    a rebinding DNS record could answer differently the second time.
    """
    host = urlparse(url).hostname or ""
    try:
        literal = ipaddress.ip_address(host)
    except ValueError:
        literal = None
    if literal is not None:
        if _is_blocked_ip(literal):
            raise ValueError("target_url cannot target private, loopback, or link-local IP addresses.")
        return str(literal)
    try:
        infos = await asyncio.to_thread(socket.getaddrinfo, host, None, proto=socket.IPPROTO_TCP)
    except socket.gaierror as exc:
        raise ValueError(f"target_url host does not resolve: {host}") from exc
    addrs = [ipaddress.ip_address(info[4][0].split("%", 1)[0]) for info in infos]
    if not addrs or any(_is_blocked_ip(a) for a in addrs):
        raise ValueError("target_url resolves to a private, loopback, or link-local address.")
    return str(addrs[0])


def pin_url_to_ip(url: str, ip: str) -> tuple[str, str]:
    """Return (url with the host replaced by ip, original host for Host/SNI)."""
    parsed = httpx.URL(url)
    return str(parsed.copy_with(host=ip)), parsed.host


@dataclass(frozen=True)
class AlarmNotification:
    alarm_id: str
    agent_id: str
    agent_name: str
    severity: str
    confidence_pct: float
    summary: str
    bisect_summary: str | None
    evidence_url: str


def build_alarm_summary(radar_diff: dict[str, Any]) -> str:
    """Build a plain-English summary from a drift_alarms.radar_diff dict."""
    if isinstance(radar_diff.get("summary"), str) and radar_diff["summary"].strip():
        return radar_diff["summary"].strip()
    deltas = radar_diff.get("deltas")
    if isinstance(deltas, dict) and deltas:
        parts = [f"{k}: {v}" for k, v in list(deltas.items())[:4]]
        return "; ".join(parts)
    return "Statistically significant behaviour drift detected against calibrated baseline."


def build_bisect_summary(bisect_attribution: dict[str, Any] | None) -> str | None:
    if not bisect_attribution:
        return None
    cause = bisect_attribution.get("primary_cause") or bisect_attribution.get("cause")
    detail = bisect_attribution.get("detail") or bisect_attribution.get("summary")
    if cause and detail:
        return f"{cause}: {detail}"
    return str(cause or detail) if (cause or detail) else None


def format_slack_block_kit(alarm: AlarmNotification) -> dict[str, Any]:
    fields = [
        {"type": "mrkdwn", "text": f"*Agent:*\n{alarm.agent_name}"},
        {"type": "mrkdwn", "text": f"*Severity:*\n{alarm.severity.upper()}"},
        {"type": "mrkdwn", "text": f"*Confidence:*\n{alarm.confidence_pct:.1f}%"},
    ]
    if alarm.bisect_summary:
        fields.append({"type": "mrkdwn", "text": f"*Attribution:*\n{alarm.bisect_summary}"})

    return {
        "text": f"[{alarm.severity.upper()}] Meridian Drift Alarm for {alarm.agent_name} ({alarm.confidence_pct:.1f}% confidence)",
        "blocks": [
            {
                "type": "header",
                "text": {
                    "type": "plain_text",
                    "text": f"Meridian Drift Alarm: {alarm.agent_name}",
                },
            },
            {"type": "section", "fields": fields},
            {
                "type": "section",
                "text": {"type": "mrkdwn", "text": f"*Metric Deltas:*\n{alarm.summary}"},
            },
            {
                "type": "actions",
                "elements": [
                    {
                        "type": "button",
                        "text": {"type": "plain_text", "text": "Inspect Evidence Pack"},
                        "url": alarm.evidence_url,
                        "style": "danger" if alarm.severity == "critical" else "primary",
                    }
                ],
            },
        ],
    }


def format_pagerduty_v2(alarm: AlarmNotification, routing_key: str) -> dict[str, Any]:
    pd_severity = "critical" if alarm.severity == "critical" else ("warning" if alarm.severity == "warning" else "info")
    return {
        "routing_key": routing_key,
        "event_action": "trigger",
        "dedup_key": f"meridian-alarm-{alarm.alarm_id}",
        "payload": {
            "summary": f"[{alarm.agent_name}] {alarm.summary} ({alarm.confidence_pct:.1f}% confidence)",
            "severity": pd_severity,
            "source": f"meridian-agent-{alarm.agent_id}",
            "custom_details": {
                "alarm_id": alarm.alarm_id,
                "agent_id": alarm.agent_id,
                "confidence_pct": alarm.confidence_pct,
                "bisect_attribution": alarm.bisect_summary,
                "evidence_url": alarm.evidence_url,
            },
        },
        "links": [{"href": alarm.evidence_url, "text": "Meridian Alarm & Evidence Pack"}],
    }


def format_issue_or_email_payload(alarm: AlarmNotification, channel_type: str) -> dict[str, Any]:
    return {
        "channel_type": channel_type,
        "title": f"[{alarm.severity.upper()}] Drift detected on {alarm.agent_name} ({alarm.confidence_pct:.1f}%)",
        "description": (
            f"Summary: {alarm.summary}\n"
            f"Attribution: {alarm.bisect_summary or 'Pending bisect'}\n"
            f"Evidence Pack: {alarm.evidence_url}"
        ),
        "severity": alarm.severity,
        "confidence_pct": alarm.confidence_pct,
        "evidence_url": alarm.evidence_url,
    }


def sign_webhook_payload(raw_body: bytes, secret: str) -> str:
    digest = hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
    return f"sha256={digest}"


async def dispatch_to_channel(
    *,
    channel_type: str,
    target_url: str,
    config: dict[str, Any],
    alarm: AlarmNotification,
    transport: httpx.AsyncBaseTransport | None = None,
) -> dict[str, Any]:
    """Dispatch a formatted drift alarm notification to a configured channel."""
    headers = {"Content-Type": "application/json"}

    if channel_type == "slack":
        payload = format_slack_block_kit(alarm)
    elif channel_type == "pagerduty":
        routing_key = str(config.get("routing_key") or "")
        payload = format_pagerduty_v2(alarm, routing_key=routing_key)
    elif channel_type in {"linear", "jira", "email"}:
        payload = format_issue_or_email_payload(alarm, channel_type=channel_type)
    else:
        payload = {
            "event": "meridian.drift_alarm",
            "alarm_id": alarm.alarm_id,
            "agent_id": alarm.agent_id,
            "agent_name": alarm.agent_name,
            "severity": alarm.severity,
            "confidence_pct": alarm.confidence_pct,
            "summary": alarm.summary,
            "bisect_attribution": alarm.bisect_summary,
            "evidence_url": alarm.evidence_url,
        }

    raw_body = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    signing_secret = config.get("signing_secret")
    if isinstance(signing_secret, str) and signing_secret:
        headers["X-Meridian-Signature"] = sign_webhook_payload(raw_body, signing_secret)

    request_url = target_url
    extensions: dict[str, Any] = {}
    if transport is None:  # real network delivery (tests inject a mock transport)
        try:
            validate_webhook_url(target_url)
            vetted_ip = await assert_resolves_public(target_url)
        except ValueError as exc:
            return {
                "channel_type": channel_type,
                "status_code": None,
                "delivered": False,
                "error": str(exc),
            }
        # Connect to the vetted address; keep the hostname for the Host header and for
        # TLS SNI / certificate verification.
        request_url, original_host = pin_url_to_ip(target_url, vetted_ip)
        headers["Host"] = original_host
        extensions["sni_hostname"] = original_host

    try:
        async with httpx.AsyncClient(transport=transport, timeout=10.0, follow_redirects=False) as client:
            resp = await client.post(
                request_url, content=raw_body, headers=headers, extensions=extensions or None
            )
            return {
                "channel_type": channel_type,
                "status_code": resp.status_code,
                "delivered": 200 <= resp.status_code < 300,
            }
    except httpx.HTTPError as exc:
        return {
            "channel_type": channel_type,
            "status_code": None,
            "delivered": False,
            "error": str(exc),
        }
