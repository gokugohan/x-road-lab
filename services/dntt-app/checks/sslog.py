"""Security Server log: the operational records of DNTT's own Security Server.

DNTT reads them through X-Road itself, with the metaservice
getSecurityServerOperationalData sent to ss-mtc (see trace.py). X-Road returns
only the records of exchanges DNTT took part in. The page shows them with
static/checks/sslog.js, which the DNRN app uses too.
"""
import logging
import time

from django.conf import settings

from .trace import operational_records

log = logging.getLogger(__name__)

SERVER = "ss-mtc"
DEFAULT_MINUTES = 60
MAX_RECORDS = 200
# Reading the log is itself an exchange: leave those records out.
OWN_QUERIES = {"getSecurityServerOperationalData", "getSecurityServerHealthData"}


def recent(minutes=DEFAULT_MINUTES):
    """{server, client, minutes, records} with the newest record first, or with an error."""
    now = int(time.time())
    data = {"server": SERVER, "client": settings.XROAD["CLIENT"], "minutes": minutes, "records": []}
    try:
        records = operational_records(SERVER, now - minutes * 60, now)
    except Exception as exc:  # noqa: BLE001 - shown on the page
        log.warning("Cannot read the log of %s: %s", SERVER, exc)
        data["error"] = f"{SERVER} did not return its records: {str(exc)[:300]}"
        return data
    records = [r for r in records if r.get("serviceCode") not in OWN_QUERIES]
    records.sort(key=lambda r: r.get("requestInTs") or 0, reverse=True)
    data["records"] = [{k: v for k, v in r.items() if v not in (None, "")} for r in records[:MAX_RECORDS]]
    return data
