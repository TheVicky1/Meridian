"""Re-export of the shared PII scrubber (single implementation lives in cassette_schema.pii)."""

from __future__ import annotations

from cassette_schema.pii import SessionPiiScrubber

__all__ = ["SessionPiiScrubber"]
