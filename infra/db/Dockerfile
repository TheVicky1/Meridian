FROM python:3.12-slim

WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1

COPY packages/cassette_schema /app/packages/cassette_schema
COPY infra /app/infra

RUN pip install --no-cache-dir /app/packages/cassette_schema /app/infra/db \
    && useradd --create-home meridian
USER meridian

# Demo data (a fixed, publicly known org/agent id and 10 sample sessions) is only
# loaded when MERIDIAN_SEED is true. docker-compose enables it for local dev;
# production deployments leave it unset.
CMD ["sh", "-c", "python -m alembic -c infra/db/alembic.ini upgrade head && case \"${MERIDIAN_SEED:-false}\" in 1|true|TRUE|yes) python infra/db/seed.py ;; *) echo 'MERIDIAN_SEED not set; skipping demo seed.' ;; esac"]
