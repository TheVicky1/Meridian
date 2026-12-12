"""Alert webhook SSRF guards (hostname checks + resolve-before-send)."""

import socket

import pytest

from meridian_api.alerts_dispatcher import assert_resolves_public, validate_webhook_url


@pytest.mark.parametrize(
    "url",
    [
        "http://postgres:5432/",  # sibling container by service name
        "http://api:8000/v1/agents",
        "http://2130706433/",  # decimal 127.0.0.1
        "http://169.254.169.254/latest/meta-data",
        "http://[::ffff:127.0.0.1]/",
        "http://100.100.100.200/latest/meta-data",  # CGNAT range, Alibaba Cloud metadata
        "http://localhost/",
        "ftp://hooks.example.com/",
    ],
)
def test_rejects_internal_targets(url: str) -> None:
    with pytest.raises(ValueError):
        validate_webhook_url(url)


def test_accepts_public_hostname() -> None:
    assert validate_webhook_url("https://hooks.slack.com/services/T/B/X") == "https://hooks.slack.com/services/T/B/X"


@pytest.mark.asyncio
async def test_hostname_resolving_to_metadata_ip_is_refused(monkeypatch) -> None:
    def fake_getaddrinfo(host, *args, **kwargs):
        return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("169.254.169.254", 0))]

    monkeypatch.setattr(socket, "getaddrinfo", fake_getaddrinfo)
    with pytest.raises(ValueError, match="private"):
        await assert_resolves_public("http://169.254.169.254.nip.io/")


@pytest.mark.asyncio
async def test_hostname_resolving_public_is_allowed(monkeypatch) -> None:
    def fake_getaddrinfo(host, *args, **kwargs):
        return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("93.184.216.34", 0))]

    monkeypatch.setattr(socket, "getaddrinfo", fake_getaddrinfo)
    await assert_resolves_public("https://hooks.example.com/x")


@pytest.mark.asyncio
async def test_resolved_address_is_returned_for_pinning(monkeypatch) -> None:
    from meridian_api.alerts_dispatcher import pin_url_to_ip

    def fake_getaddrinfo(host, *args, **kwargs):
        return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("93.184.216.34", 0))]

    monkeypatch.setattr(socket, "getaddrinfo", fake_getaddrinfo)
    ip = await assert_resolves_public("https://hooks.example.com:8443/x?y=1")
    assert ip == "93.184.216.34"
    assert pin_url_to_ip("https://hooks.example.com:8443/x?y=1", ip) == (
        "https://93.184.216.34:8443/x?y=1",
        "hooks.example.com",
    )
