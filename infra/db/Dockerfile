FROM python:3.12-slim

WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1

COPY packages/cassette_schema /app/packages/cassette_schema
COPY infra /app/infra

RUN pip install --no-cache-dir /app/packages/cassette_schema /app/infra/db

CMD ["sh", "-c", "python -m alembic -c infra/db/alembic.ini upgrade head && python infra/db/seed.py"]
