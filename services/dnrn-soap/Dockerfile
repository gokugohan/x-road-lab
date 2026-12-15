FROM python:3.13.1-alpine
WORKDIR /app
COPY server.py dnrn-passport.wsdl ./
USER nobody
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8080/health || exit 1
CMD ["python", "-u", "server.py"]
