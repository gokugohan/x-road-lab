"""The bytes of an exchange on the network, for the page "On the wire".

A listener beside each Security Server (services/wire-tap, demo only) keeps the
last packets for ten minutes: the readable HTTP inside each ministry and the
encrypted connection between the two servers. It holds no keys.
"""
from urllib.parse import quote

import requests
from django.conf import settings


def _get(base, message_id, **params):
    resp = requests.get(f"{base.rstrip('/')}/exchange/{quote(message_id, safe='')}", params=params, timeout=5)
    if resp.status_code == 404:
        return None
    resp.raise_for_status()
    return resp.json()


def capture(message_id):
    """{"mtc": ..., "moj": ...} of one message, or {"error": text}."""
    if not message_id:
        return {"error": "X-Road stopped this request before the exchange was completed, so there is nothing to show."}
    try:
        mtc = _get(settings.WIRE_MTC_URL, message_id)
        if not mtc or not mtc["secure"]:
            return {"error": "The bytes of this exchange are no longer kept (10 minutes). Check the application again."}
        # The same connection, seen by the listener at the other end.
        moj = _get(settings.WIRE_MOJ_URL, message_id, conn=mtc["secure"]["conn"], **{"from": mtc["from"], "to": mtc["to"]})
        if not moj:
            return {"error": "The exchange was not captured beside ss-moj. Check the application again."}
    except (requests.RequestException, ValueError):
        return {"error": "The capture is not available. Start it with: docker compose up -d wire-mtc wire-moj"}
    return {"mtc": mtc, "moj": moj}


def collect(check):
    return {r["key"]: capture(r["exchange"]["messageId"]) for r in check.results}
