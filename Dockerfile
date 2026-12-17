FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HF_HOME=/app/runtime/huggingface
WORKDIR /app

# CPU wheels avoid pulling GPU runtimes for this small CPU-only demo.
RUN pip install --no-cache-dir torch --index-url https://download.pytorch.org/whl/cpu
COPY pyproject.toml ./
COPY app ./app
COPY data ./data
RUN pip install --no-cache-dir . \
    && useradd --create-home --uid 10001 shopper \
    && mkdir -p /app/runtime \
    && chown -R shopper:shopper /app/runtime
USER shopper
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8000/health', timeout=3)"
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
