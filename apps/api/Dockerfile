FROM python:3.12-slim AS builder
WORKDIR /app
COPY packages/cassette_schema /app/packages/cassette_schema
COPY apps/worker /app/apps/worker
COPY apps/api /app/apps/api
COPY infra/db /app/infra/db
# The worker package provides the PII-scrubbing trace importers used by
# POST /v1/imports/{source}. Without it the API fell back to a parser that stored
# imported traces unscrubbed.
RUN pip wheel --no-cache-dir --wheel-dir /wheels /app/packages/cassette_schema /app/apps/worker /app/apps/api /app/infra/db

FROM python:3.12-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY --from=builder /wheels /wheels
RUN pip install --no-cache-dir /wheels/*.whl && rm -rf /wheels \
    && useradd --create-home meridian
# Migrations and the optional demo seed, so a host can run them before each deploy:
#   python -m infra.db.deploy
COPY infra/__init__.py /app/infra/__init__.py
COPY infra/db/__init__.py infra/db/alembic.ini infra/db/urls.py infra/db/seed.py infra/db/deploy.py /app/infra/db/
COPY infra/db/migrations /app/infra/db/migrations
USER meridian
EXPOSE 8000
CMD ["uvicorn", "meridian_api.app:app", "--host", "0.0.0.0", "--port", "8000"]
