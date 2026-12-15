FROM python:3.13.1-alpine
WORKDIR /app
COPY app.py test_app.py ./
# Runs as root with a single capability, NET_RAW, needed to listen (compose.yaml).
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:9100/health >/dev/null || exit 1
CMD ["python", "-u", "app.py"]
