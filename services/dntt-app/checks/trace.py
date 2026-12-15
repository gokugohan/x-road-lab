"""Where did a check's message go? Real records from every hop.

After an exchange, DNTT collects the evidence that each component wrote:

  ss-mtc  operational monitoring record, security server type "Client"
  ss-moj  operational monitoring record, security server type "Producer"
  DNRN    the register's access log entry

The two Security Server records are read through X-Road itself with the
metaservice getSecurityServerOperationalData, sent by DNTT via ss-mtc.
X-Road returns only records of exchanges DNTT took part in. All records
are matched on the X-Road message ID (header x-road-id) of the check.

The Security Servers write operational records a few seconds after the
exchange, so the page asks again until every hop has reported.
"""
import gzip
import json
import logging
import re
import time
import uuid

import requests
from django.conf import settings

log = logging.getLogger(__name__)

# Member code and server code of each Security Server.
SERVERS = {
    "ss-mtc": ("4321", "ss-mtc", "Client"),
    "ss-moj": ("1234", "ss-moj", "Producer"),
}
GZIP_MAGIC = b"\x1f\x8b\x08"


def _envelope(member_code, server_code, records_from, records_to):
    client = settings.XROAD["CLIENT"].split("/")  # TEST/GOV/4321/DNTT
    idp = f"<id:xRoadInstance>{client[0]}</id:xRoadInstance><id:memberClass>GOV</id:memberClass>"
    return f"""<?xml version="1.0" encoding="UTF-8"?>
<SOAP-ENV:Envelope xmlns:SOAP-ENV="http://schemas.xmlsoap.org/soap/envelope/" xmlns:id="http://x-road.eu/xsd/identifiers" xmlns:xrd="http://x-road.eu/xsd/xroad.xsd" xmlns:om="http://x-road.eu/xsd/op-monitoring.xsd">
<SOAP-ENV:Header>
<xrd:client id:objectType="SUBSYSTEM"><id:xRoadInstance>{client[0]}</id:xRoadInstance><id:memberClass>{client[1]}</id:memberClass><id:memberCode>{client[2]}</id:memberCode><id:subsystemCode>{client[3]}</id:subsystemCode></xrd:client>
<xrd:service id:objectType="SERVICE">{idp}<id:memberCode>{member_code}</id:memberCode><id:serviceCode>getSecurityServerOperationalData</id:serviceCode></xrd:service>
<xrd:securityServer id:objectType="SERVER">{idp}<id:memberCode>{member_code}</id:memberCode><id:serverCode>{server_code}</id:serverCode></xrd:securityServer>
<xrd:id>{uuid.uuid4()}</xrd:id><xrd:userId>dntt-app</xrd:userId><xrd:protocolVersion>4.0</xrd:protocolVersion>
</SOAP-ENV:Header>
<SOAP-ENV:Body><om:getSecurityServerOperationalData><om:searchCriteria><om:recordsFrom>{records_from}</om:recordsFrom><om:recordsTo>{records_to}</om:recordsTo></om:searchCriteria></om:getSecurityServerOperationalData></SOAP-ENV:Body>
</SOAP-ENV:Envelope>"""


def operational_records(server, records_from, records_to):
    """Records of one Security Server, read through X-Road. The answer is
    multipart: a SOAP part, then the records as gzipped JSON."""
    member_code, server_code, _ = SERVERS[server]
    resp = requests.post(
        settings.XROAD["SECURITY_SERVER"],
        data=_envelope(member_code, server_code, records_from, records_to).encode("utf-8"),
        headers={"Content-Type": "text/xml; charset=utf-8"},
        timeout=(5, 15),
    )
    body = resp.content
    start = body.find(GZIP_MAGIC)
    if start < 0:
        fault = re.search(rb"<faultstring>([^<]*)", body)
        raise RuntimeError(fault.group(1).decode() if fault else f"HTTP {resp.status_code}, no records")
    boundary = re.search(r'boundary="?([^";]+)', resp.headers.get("content-type", ""))
    end = body.rfind(b"\r\n--" + boundary.group(1).encode()) if boundary else len(body)
    data = gzip.decompress(body[start:end if end > start else len(body)])
    return json.loads(data).get("records", [])


def dnrn_record(message_id):
    """The DNRN register's access log entry for this message."""
    resp = requests.get(settings.DNRN_DEBUG_URL, timeout=5)
    for entry in resp.json().get("requests", []):
        if entry.get("headers", {}).get("x-road-id") == message_id:
            return entry
    return None


def _ss_hop(rec):
    return {
        "found": True,
        "requestInTs": rec.get("requestInTs"),
        "requestOutTs": rec.get("requestOutTs"),
        "responseInTs": rec.get("responseInTs"),
        "responseOutTs": rec.get("responseOutTs"),
        "succeeded": rec.get("succeeded"),
        "faultCode": rec.get("faultCode"),
        "client": ":".join(filter(None, [rec.get("clientXRoadInstance"), rec.get("clientMemberClass"),
                                         rec.get("clientMemberCode"), rec.get("clientSubsystemCode")])),
        "service": rec.get("serviceCode"),
        "request": f"{rec.get('restMethod') or ''} {rec.get('restPath') or ''}".strip(),
        # The whole operational record, shown as it is on the Validate page.
        "record": {k: v for k, v in rec.items() if v not in (None, "")},
    }


def collect(check):
    """Builds the trace of a check. Stores it once every hop has reported."""
    if check.trace and check.trace.get("complete"):
        return check.trace

    sent_ms = check.sent_at_ms or int(check.created_at.timestamp() * 1000) - check.duration_ms
    trace = {
        "messageId": check.xroad_message_id or None,
        "complete": False,
        "hops": {
            "dntt": {"found": True, "requestOutTs": sent_ms, "responseInTs": sent_ms + check.duration_ms,
                     "client": check.request_headers.get("X-Road-Client")},
            "ss-mtc": {"found": False},
            "ss-moj": {"found": False},
            "dnrn": {"found": False},
        },
        "errors": {},
    }
    if not check.xroad_message_id:
        # X-Road answered with an error and no message ID: no records to match.
        trace["complete"] = True
        return trace

    previous = (check.trace or {}).get("hops", {})
    now = int(time.time())
    records_from = sent_ms // 1000 - 60
    for server, (_, _, ss_type) in SERVERS.items():
        if previous.get(server, {}).get("found"):
            trace["hops"][server] = previous[server]
            continue
        try:
            recs = operational_records(server, records_from, now)
            rec = next((r for r in recs if r.get("messageId") == check.xroad_message_id
                        and r.get("securityServerType") == ss_type), None)
            if rec:
                trace["hops"][server] = _ss_hop(rec)
        except Exception as exc:  # noqa: BLE001 - shown to the user, never fatal
            log.warning("Cannot read operational data of %s: %s", server, exc)
            trace["errors"][server] = str(exc)[:300]

    if previous.get("dnrn", {}).get("found"):
        trace["hops"]["dnrn"] = previous["dnrn"]
    else:
        try:
            entry = dnrn_record(check.xroad_message_id)
            if entry:
                trace["hops"]["dnrn"] = {
                    "found": True,
                    "receivedTs": int(_iso_ms(entry["receivedAt"])),
                    "client": entry.get("client"),
                    "request": f"{entry.get('method')} {entry.get('path')}",
                    "transactionId": entry.get("transactionId"),
                    "status": entry.get("status"),
                    # What DNRN received, the rules it applied and what it answered.
                    "method": entry.get("method"),
                    "path": entry.get("path"),
                    "httpVersion": entry.get("httpVersion"),
                    "headers": entry.get("headers", {}),
                    "requestBody": entry.get("request"),  # the person is masked in DNRN's log
                    "durationMs": entry.get("durationMs"),
                    "steps": entry.get("steps", []),
                    "response": entry.get("response"),
                }
        except Exception as exc:  # noqa: BLE001
            trace["errors"]["dnrn"] = str(exc)[:300]

    trace["complete"] = all(h["found"] for h in trace["hops"].values())
    check.trace = trace
    check.save(update_fields=["trace"])
    return trace


def _iso_ms(iso):
    from datetime import datetime
    return datetime.fromisoformat(iso.replace("Z", "+00:00")).timestamp() * 1000
