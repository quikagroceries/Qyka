FROM python:3.12-slim

WORKDIR /code

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential libpq-dev \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

RUN chmod +x entrypoint.sh

ENTRYPOINT ["sh", "entrypoint.sh"]
# Production default: no --reload, and bind to $PORT when the host sets one
# (Render does). docker-compose.yml overrides this with --reload for local dev.
# WEB_CONCURRENCY = worker processes (each holds its own DB pool: see db_pool_size in
# core/config.py before raising it). --proxy-headers because Render terminates TLS in
# front of us; --no-access-log because our own request logger replaces it (and never
# prints query strings). `exec`, so the host's "please stop" reaches uvicorn rather than the
# shell, and requests and jobs in progress finish instead of being killed.
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --workers ${WEB_CONCURRENCY:-2} --proxy-headers --forwarded-allow-ips='*' --no-access-log"]
