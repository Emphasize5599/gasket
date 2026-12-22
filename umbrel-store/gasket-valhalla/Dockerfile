# The official Valhalla image (amd64 and arm64), pinned by digest, plus this app's small manager.
FROM node:22-bookworm-slim AS node

FROM ghcr.io/valhalla/valhalla-scripted:3.9.3@sha256:d438516425e785442562852d2f38d048478b6895bb15850491b81332f85bc4be
LABEL org.opencontainers.image.source="https://github.com/Emphasize5599/gasket"

COPY --from=node /usr/local/bin/node /usr/local/bin/node
# Valhalla's scripts work in /custom_files; the app's maps live in its data folder.
WORKDIR /app
RUN rm -rf /custom_files && ln -s /data/maps /custom_files \
    && (getent passwd 1000 >/dev/null || useradd --uid 1000 --create-home --shell /usr/sbin/nologin gasket) \
    && node --version && command -v setpriv valhalla_service jq sponge curl
COPY --chmod=755 entrypoint.sh ./
COPY server.js ./
COPY public ./public
EXPOSE 3000
ENTRYPOINT ["/app/entrypoint.sh"]
CMD []
