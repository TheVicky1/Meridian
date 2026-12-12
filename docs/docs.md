# Meridian Engineering Documentation & Case Studies

This directory stores structured verification runs, QA audits, remediation logs, and technical case studies for **Meridian**.

## Case Studies

### [001 - Full-Stack End-to-End Verification & Remediation](./001/)

- [test_001.md](./001/test_001.md) - Full-stack live verification report covering all web routes, FastAPI Control Plane endpoints, blockers, dead ends, static UI gaps, and security posture.
- [result_001.md](./001/result_001.md) - Production remediation log documenting fixes for all 4 blockers and 6 dead ends/UI gaps, plus post-fix verification (`56/56` pytest and `apps/web` lint/typecheck/build).
- [analysis_001.md](./001/analysis_001.md) - End-to-end case study synthesis connecting the `test_001` findings, root causes, `result_001` implementations, and remaining operational items.

### [002 - Deep Contract, Error-Handling & WCAG Contrast Audit](./002/)

- [test_002.md](./002/test_002.md) - Deep audit covering `32` OpenAPI routes vs. `apps/web/src/lib/api.ts`, unhandled `OperationalError` `500`s, unhandled UI rejections, RBAC error masking, theme/nav state, and Cream-mode WCAG contrast.
- [result_002.md](./002/result_002.md) - Remediation log for `B1` and `U1`-`U6` plus post-fix verification (`57/57` pytest and `apps/web` lint/typecheck/build across `12` routes).
- [analysis_002.md](./002/analysis_002.md) - Case study synthesis for Verification Cycle `002` connecting root causes, fixes, and remaining operational items.
