# The official Valhalla image (amd64 and arm64), pinned by digest, plus this app's small manager.
FROM node:22-bookworm-slim AS node

# Country and state borders, complete (tools/valhalla-borders, passed as the build context "borderfile").
# One area's download only holds part of its country's border, and Valhalla drops a country it can't close,
# along with all its states. The database is the same on any processor.
FROM --platform=$BUILDPLATFORM ghcr.io/valhalla/valhalla-scripted:3.9.3@sha256:d438516425e785442562852d2f38d048478b6895bb15850491b81332f85bc4be AS borders
COPY --from=borderfile borders.osm.pbf /b/
RUN valhalla_build_config --mjolnir-admin /b/borders.sqlite --mjolnir-tile-dir /b/tiles > /b/c.json \
    && valhalla_build_admins -c /b/c.json /b/borders.osm.pbf > /b/log 2>&1 \
    && spatialite /b/borders.sqlite "SELECT c.iso_code || ' ' || count(*) FROM admins s JOIN admins c ON c.rowid = s.parent_admin WHERE s.admin_level = 4 AND c.admin_level = 2 AND s.iso_code IS NOT NULL GROUP BY c.iso_code ORDER BY 1" > /b/count \
    && cat /b/count && grep -qx 'CA 13' /b/count && grep -qx 'MX 32' /b/count && grep -qx 'US 53' /b/count && grep -q '^GL ' /b/count

# Valhalla's own road rules, the same version as the image, with the truck-only limits added.
FROM --platform=$BUILDPLATFORM ghcr.io/valhalla/valhalla-scripted:3.9.3@sha256:d438516425e785442562852d2f38d048478b6895bb15850491b81332f85bc4be AS rules
ADD --checksum=sha256:e594750d6dd407a55d627a5165da0901b7c1900411de96326bf2d4c1e7b2fe6e https://raw.githubusercontent.com/valhalla/valhalla/3.9.3/lua/graph.lua /r/valhalla.lua
COPY truck-limits.lua /r/
RUN cat /r/valhalla.lua /r/truck-limits.lua > /r/graph.lua && chmod 644 /r/graph.lua

FROM ghcr.io/valhalla/valhalla-scripted:3.9.3@sha256:d438516425e785442562852d2f38d048478b6895bb15850491b81332f85bc4be
LABEL org.opencontainers.image.source="https://github.com/Emphasize5599/gasket"

COPY --from=node /usr/local/bin/node /usr/local/bin/node
# Valhalla's scripts work in /custom_files; the app's maps live in its data folder.
WORKDIR /app
RUN rm -rf /custom_files && ln -s /data/maps /custom_files \
    && (getent passwd 1000 >/dev/null || useradd --uid 1000 --create-home --shell /usr/sbin/nologin gasket) \
    && node --version && command -v setpriv valhalla_service jq sponge curl
COPY --chmod=755 entrypoint.sh ./
COPY --from=borders /b/borders.sqlite ./
COPY --from=rules /r/graph.lua ./
COPY server.js bans.js bans.json ./
COPY public ./public
COPY net/sitecustomize.py ./net/
COPY net/curlrc ./net/.curlrc
EXPOSE 3000
ENTRYPOINT ["/app/entrypoint.sh"]
CMD []
