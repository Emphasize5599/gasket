# Loaded by every Python script the build starts (PYTHONPATH). Valhalla's hill download has no time limit, so one stalled
# file would hang an install forever. Here a stall of 30 s is an ordinary download error, which that script retries.
import io
import urllib.request
from http.client import HTTPException
from urllib.error import URLError

_open = urllib.request.urlopen


def _urlopen(url, data=None, timeout=30, **more):
    try:
        with _open(url, data, timeout, **more) as answer:
            return io.BytesIO(answer.read())
    except URLError:
        raise
    except (OSError, HTTPException) as e:
        raise URLError(str(e) or type(e).__name__)


urllib.request.urlopen = _urlopen
