#!/bin/sh
set -eu

# Umbrel creates APP_DATA_DIR as root. Prepare its mounted data directory
# before dropping privileges so the browser profile and token can persist.
mkdir -p "${GASKET_DATA:-/data}"
chown -R gasket:gasket "${GASKET_DATA:-/data}"
exec gosu gasket /app/start.sh
