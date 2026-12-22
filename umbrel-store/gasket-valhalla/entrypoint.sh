#!/bin/sh
set -eu
# Umbrel creates the data folder as root. Hand it to the unprivileged user, then drop privileges.
mkdir -p "${GASKET_DATA:-/data}/maps"
chown 1000:1000 "${GASKET_DATA:-/data}" "${GASKET_DATA:-/data}/maps" || echo "Could not change the data folder's owner"
export HOME=/tmp
exec setpriv --reuid=1000 --regid=1000 --clear-groups node /app/server.js
