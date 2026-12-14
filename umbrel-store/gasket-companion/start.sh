#!/bin/sh
# Desktop services for the sign-in browser. Node owns Chromium so a sign-out can restart it.
set -eu
export DISPLAY="${DISPLAY:-:99}"
export HOME="${HOME:-/data}"
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/tmp/runtime}"
mkdir -p "$HOME" "$XDG_RUNTIME_DIR"
chmod 700 "$HOME" "$XDG_RUNTIME_DIR" 2>/dev/null || true

Xvfb "$DISPLAY" -screen 0 1280x900x24 -nolisten tcp >/tmp/xvfb.log 2>&1 &
i=0
while [ "$i" -lt 25 ]; do
  if xdpyinfo -display "$DISPLAY" >/dev/null 2>&1; then
    break
  fi
  i=$((i + 1))
  sleep 0.2
done

x11vnc -display "$DISPLAY" -localhost -rfbport 5900 -nopw -shared -forever -noxdamage >/tmp/x11vnc.log 2>&1 &
websockify --web /usr/share/novnc 127.0.0.1:6080 127.0.0.1:5900 >/tmp/websockify.log 2>&1 &
exec node /app/server.js
