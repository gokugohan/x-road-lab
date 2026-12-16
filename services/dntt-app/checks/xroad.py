"""X-Road client of the DNTT system.

DNTT never calls DNRN directly. It sends a plain HTTP request to its own
Security Server (ss-mtc) and names itself and the service it wants:

    POST {ss-mtc}/r1/TEST/GOV/1234/DNRN/{service code}/{path}
    X-Road-Client: TEST/GOV/4321/DNTT

    {"passportNumber": "...", "holder": {"fullName": "...", "dateOfBirth": "..."}}

The document number and the applicant travel in the body, never in the URL:
the Security Servers write the URL path to their monitoring records.

ss-mtc signs and encrypts the request and sends it to ss-moj, which checks
DNTT's access rights to that service and forwards it to the DNRN app. The
response comes back the same way with the headers x-road-id (message id)
and x-road-request-hash, the evidence of the exchange.

Each document type is a separate X-Road service of DNRN (see dnrn_services.py), so
access is granted per document: DNTT may be allowed to validate identity
cards but not passports.
"""
import json
import logging
import time

import requests
from django.conf import settings

from .dnrn_services import DNRN_SERVICES
from .models import DocumentCheck

log = logging.getLogger(__name__)
Outcome = DocumentCheck.Outcome

# Response headers kept as evidence and shown in the UI.
KEPT_HEADERS = ("x-road-id", "x-road-request-id", "x-road-request-hash", "x-road-client",
                "x-road-service", "x-road-error", "content-type", "content-length", "date")


def service_id(document_type):
    """X-Road service identifier, e.g. TEST/GOV/1234/DNRN/Passport."""
    return f"{settings.XROAD['PROVIDER']}/{DNRN_SERVICES[document_type]['service_code']}"


def document_url(document_type):
    path = DNRN_SERVICES[document_type]["path"]
    return f"{settings.XROAD['SECURITY_SERVER'].rstrip('/')}/r1/{service_id(document_type)}/{path}"


def validate_document(document_type, number, full_name, birth_date):
    """Ask DNRN over X-Road whether a document is valid and belongs to this
    person. Returns a saved DocumentCheck."""
    cfg = settings.XROAD
    url = document_url(document_type)
    sent_at_ms = int(time.time() * 1000)
    request_headers = {
        "X-Road-Client": cfg["CLIENT"],
        "X-Road-UserId": cfg["USER_ID"],
        "Content-Type": "application/json; charset=utf-8",
        "Accept": "application/json",
        # Not part of X-Road: X-Road passes ordinary headers through unchanged.
        # The DNRN live view uses it to play the request in step with this app.
        "X-DNTT-Sent-At": str(sent_at_ms),
    }
    check = DocumentCheck(document_type=document_type, document_number=number,
                          full_name=full_name, birth_date=birth_date,
                          request_url=url, request_headers=request_headers)

    started = time.monotonic()
    check.sent_at_ms = sent_at_ms
    try:
        resp = requests.post(url, data=json.dumps(check.request_body, ensure_ascii=False).encode("utf-8"),
                             headers=request_headers, timeout=(5, cfg["TIMEOUT_SECONDS"]))
    except requests.RequestException as exc:
        check.outcome = Outcome.NETWORK_ERROR
        check.error_message = f"Cannot reach the Security Server {cfg['SECURITY_SERVER']}: {exc.__class__.__name__}"
        log.warning("X-Road request failed: %s", exc)
    else:
        _fill_from_response(check, resp)
    check.duration_ms = int((time.monotonic() - started) * 1000)
    check.save()
    return check


def _fill_from_response(check, resp):
    check.http_status = resp.status_code
    check.response_headers = {k.lower(): v for k, v in resp.headers.items() if k.lower() in KEPT_HEADERS}
    check.xroad_message_id = resp.headers.get("x-road-id", "")
    check.xroad_request_hash = resp.headers.get("x-road-request-hash", "")
    try:
        body = resp.json()
    except ValueError:
        body = {"raw": resp.text[:2000]}
    if not isinstance(body, dict):
        body = {"raw": resp.text[:2000]}
    check.response_body = body

    # X-Road reports its own errors (access denied, unknown service, ...)
    # with the header x-road-error and a JSON body {type, message, detail}.
    xroad_error = resp.headers.get("x-road-error")
    if xroad_error or resp.status_code != 200 or "status" not in body:
        check.outcome = Outcome.XROAD_ERROR
        check.xroad_error_type = xroad_error or body.get("type", "") or f"HTTP {resp.status_code}"
        check.error_message = body.get("message") or body.get("detail") or body.get("raw", "")[:500] or "Unexpected response"
        return

    status = body.get("status")
    check.outcome = status if status in Outcome.values else Outcome.XROAD_ERROR
    check.valid = bool(body.get("valid"))
    # Identity cards and passports have an expiry date, certificates a validUntil.
    check.expiry_date = body.get("expiryDate") or body.get("validUntil") or None
    check.reason = body.get("reason") or ""
    check.dnrn_transaction_id = body.get("transactionId", "")
