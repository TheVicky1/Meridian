FROM python:3.12-slim AS builder
WORKDIR /app
COPY packages/cassette_schema /app/packages/cassette_schema
COPY apps/proxy /app/apps/proxy
RUN pip wheel --no-cache-dir --wheel-dir /wheels /app/packages/cassette_schema /app/apps/proxy

FROM python:3.12-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY --from=builder /wheels /wheels
RUN pip install --no-cache-dir /wheels/*.whl && rm -rf /wheels \
    && useradd --create-home meridian
USER meridian
EXPOSE 8001
CMD ["uvicorn", "meridian_proxy.app:app", "--host", "0.0.0.0", "--port", "8001"]
