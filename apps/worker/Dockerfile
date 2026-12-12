FROM python:3.12-slim AS builder
WORKDIR /app
COPY packages/cassette_schema /app/packages/cassette_schema
COPY apps/worker /app/apps/worker
RUN pip wheel --no-cache-dir --wheel-dir /wheels /app/packages/cassette_schema /app/apps/worker

FROM python:3.12-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY --from=builder /wheels /wheels
RUN pip install --no-cache-dir /wheels/*.whl && rm -rf /wheels \
    && useradd --create-home meridian
USER meridian
CMD ["python", "-m", "meridian_worker"]
