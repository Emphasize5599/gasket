FROM debian:bookworm-slim

LABEL org.opencontainers.image.source="https://github.com/Emphasize5599/gasket"

ENV DEBIAN_FRONTEND=noninteractive \
    PUPPETEER_SKIP_DOWNLOAD=1

# Changes once a week (the workflow passes the ISO week), so cached builds still pick up Chromium and Debian security updates.
ARG APT_REFRESH=manual
RUN echo "system packages: $APT_REFRESH" && apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates \
      chromium \
      fonts-liberation \
      gosu \
      nodejs \
      npm \
      novnc \
      websockify \
      x11-utils \
      x11vnc \
      xvfb \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --uid 1000 --create-home --shell /usr/sbin/nologin gasket

WORKDIR /app
# Dependencies before the app's own files: a code-only release reuses the system and npm layers from the cache.
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY --chown=gasket:gasket --chmod=755 start.sh entrypoint.sh ./
COPY --chown=gasket:gasket server.js valhalla.js keys.js ./
COPY --chown=gasket:gasket public ./public
COPY --chown=gasket:gasket readers ./readers
RUN chown gasket:gasket /app

EXPOSE 3000
ENTRYPOINT ["/app/entrypoint.sh"]
