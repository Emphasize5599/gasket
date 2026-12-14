FROM debian:bookworm-slim

LABEL org.opencontainers.image.source="https://github.com/Emphasize5599/gasket"

ENV DEBIAN_FRONTEND=noninteractive \
    PUPPETEER_SKIP_DOWNLOAD=1

RUN apt-get update && apt-get install -y --no-install-recommends \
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
COPY package.json server.js start.sh entrypoint.sh ./
COPY public ./public
COPY readers ./readers
RUN npm install --omit=dev --no-audit --no-fund \
    && chown -R gasket:gasket /app \
    && chmod 755 /app/start.sh /app/entrypoint.sh

EXPOSE 3000
ENTRYPOINT ["/app/entrypoint.sh"]
