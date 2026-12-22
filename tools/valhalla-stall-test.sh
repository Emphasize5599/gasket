#!/usr/bin/env bash
# Checks that Valhalla's own downloads give up on a server that stops answering: tools/valhalla-stall-test.sh <image>
set -euo pipefail
docker run --rm --entrypoint bash "$1" -c '
set -u
export CURL_HOME=/app/net PYTHONPATH=/app/net
cat > /tmp/stall.py <<P
import socket, threading, time
s = socket.socket(); s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1); s.bind(("127.0.0.1", 9999)); s.listen(5)
def talk(c):
    c.recv(4096); c.sendall(b"HTTP/1.1 200 OK\r\nContent-Length: 1000000\r\n\r\nabc"); time.sleep(600)
while True: threading.Thread(target=talk, args=(s.accept()[0],), daemon=True).start()
P
python3 /tmp/stall.py & server=$!
sleep 1; bad=0
( timeout 90 curl -s -o /dev/null --retry 0 http://127.0.0.1:9999/; [ $? = 28 ] ) & a=$!
( timeout 90 python3 -c "
from urllib import request
from urllib.error import URLError
try: request.urlopen(\"http://127.0.0.1:9999/\")
except URLError as e: print(\"python gave up:\", e.reason)
" | grep "gave up" ) & b=$!
wait $a && echo "curl gave up" || { echo "curl did not give up"; bad=1; }
wait $b || { echo "python did not give up"; bad=1; }
kill $server; exit $bad'
