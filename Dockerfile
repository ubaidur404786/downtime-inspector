# One image: the API, and the web app that it serves. Start it with: docker compose up
FROM node:22-slim AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
COPY samples/ /samples/
RUN npm test && npm run build

FROM python:3.12-slim AS app
WORKDIR /app
COPY api/constraints.txt ./
# The large packages first: they change rarely, so a new build is fast.
RUN pip install --no-cache-dir -c constraints.txt numpy pandas pyyaml fastapi uvicorn paho-mqtt
COPY core/ core/
COPY api/ api/
RUN pip install --no-cache-dir -c constraints.txt ./core ./api && useradd --no-create-home --uid 1000 downtime && mkdir /data && chown downtime /data
COPY --from=web /web/dist web/
LABEL org.opencontainers.image.source=https://github.com/ubaidur404786/downtime-inspector
ENV DOWNTIME_WEB=/app/web DOWNTIME_DATA=/data PYTHONUNBUFFERED=1
# The database of the monitor. Without a volume it is gone when the container is removed.
VOLUME /data
USER downtime
EXPOSE 8000
HEALTHCHECK --interval=30s --start-period=15s --timeout=5s CMD ["python", "-c", "import urllib.request as u; u.urlopen('http://127.0.0.1:8000/api/health', timeout=4)"]
CMD ["uvicorn", "downtime_api.main:app", "--host", "0.0.0.0", "--port", "8000"]

# All Python tests inside the same image: docker compose run --rm --build test
FROM app AS test
USER root
RUN pip install --no-cache-dir pytest httpx2
COPY pytest.ini ./
COPY samples/ samples/
ENV DOWNTIME_WEB=
USER downtime
CMD ["pytest", "-q", "-p", "no:cacheprovider"]
