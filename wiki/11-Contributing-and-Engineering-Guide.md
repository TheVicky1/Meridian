# Engineering & Testing Guide

## 1. Architectural Directory Split (Built Solo by Vicky)

| Track | Directories | Implementer & Status |
| :--- | :--- | :--- |
| **Core Engine** | `infra/db/`, `packages/cassette_schema/`, `apps/proxy/`, `apps/worker/` | **Vicky (`TheVicky1`) - Phases 0-5 Complete** |
| **Control Plane, Web & Infra** | `docker-compose.yml`, `.env.example`, `marketing_page/`, `apps/api/`, `apps/web/`, `.github/actions/meridian-gate/` | **Vicky (`TheVicky1`) - `#4` - `#14` Done (`55/55` tests passing); `#15` - `#17` Queued** |

---

## 2. Local Python Setup & Test Suite (Windows PowerShell)

```powershell
# Create & activate virtual environment
python -m venv .venv

# Install all editable packages
.\.venv\Scripts\python.exe -m pip install -e "packages/cassette_schema[dev]" -e "infra/db" -e "apps/proxy[dev]" -e "apps/worker[dev]"

# Run the complete 37-test suite
.\.venv\Scripts\python.exe -m pytest packages/cassette_schema/tests infra/db/tests apps/proxy/tests apps/worker/tests -v
```

---

## 3. PostgreSQL 16 Migrations & Dev Seed

```powershell
$env:DATABASE_URL="postgresql+psycopg://meridian:meridian@localhost:5432/meridian"
.\.venv\Scripts\python.exe -m alembic -c infra/db/alembic.ini upgrade head
.\.venv\Scripts\python.exe infra/db/seed.py
```

---

## 4. CI & Branching Standards
* **GitHub Actions CI (`.github/workflows/ci.yml`):** Automatically scans root, 1-level, and 2-level directories for Python and Node.js packages and runs `ruff` + `pytest` / `lint` + `typecheck` + `test` + `build`.
* **Branch Naming:** `feat/<owner>/<MRD-ID>-<slug>` -> PR into `main`.
* **Documentation Rule:** `README.md` exists strictly at the repository root; subdirectory documentation uses descriptive filenames (e.g., `marketing_page/marketing_page.md`).
