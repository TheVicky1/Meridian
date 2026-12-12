"""AES-256-GCM BYOK Vault and ingestion token utilities for Meridian Control Plane."""

from __future__ import annotations

import hashlib
import os
import secrets

from cryptography.hazmat.primitives.ciphers.aead import AESGCM


def _derive_aes_key(master_secret: str | None) -> bytes:
    """Derive a 32-byte AES-256 key from MERIDIAN_VAULT_MASTER_KEY."""
    secret = master_secret or os.environ.get("MERIDIAN_VAULT_MASTER_KEY")
    if not secret:
        env = os.environ.get("MERIDIAN_ENV", "development").strip().lower()
        if env in {"production", "prod"}:
            raise RuntimeError("MERIDIAN_VAULT_MASTER_KEY must be set in production.")
        secret = "meridian-dev-vault-key"
    return hashlib.sha256(secret.encode("utf-8")).digest()


def encrypt_provider_key(plaintext_key: str, *, master_secret: str | None = None) -> tuple[bytes, bytes]:
    """Encrypt a provider API key with AES-256-GCM; returns (ciphertext, 12-byte nonce)."""
    aesgcm = AESGCM(_derive_aes_key(master_secret))
    nonce = secrets.token_bytes(12)
    ciphertext = aesgcm.encrypt(nonce, plaintext_key.encode("utf-8"), None)
    return ciphertext, nonce


def decrypt_provider_key(
    ciphertext: bytes,
    nonce: bytes,
    *,
    master_secret: str | None = None,
) -> str:
    """Decrypt a vaulted provider API key inside worker/control-plane memory."""
    aesgcm = AESGCM(_derive_aes_key(master_secret))
    plaintext = aesgcm.decrypt(nonce, ciphertext, None)
    return plaintext.decode("utf-8")


def generate_ingestion_token() -> tuple[str, str]:
    """Generate (plaintext_token, sha256_hash) for a new monitored agent."""
    token = f"mrd_live_{secrets.token_urlsafe(24)}"
    token_hash = hash_ingestion_token(token)
    return token, token_hash


def hash_ingestion_token(token: str) -> str:
    """Return SHA-256 hex digest of an ingestion token."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()
