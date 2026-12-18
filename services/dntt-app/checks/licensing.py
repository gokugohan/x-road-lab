"""Company transport license: three institutions asked over X-Road, one decision.

    SERVE           Is the company registered and active, and may this person
                    represent it?
    Tax Authority   Does the company have tax debts?
    DNRN            Is the identity card of the representative valid?

DNTT sends every question to its own Security Server, like in xroad.py, with
the officer in X-Road-UserId. SERVE and the Tax Authority are simulations
(services/registry-app). What DNTT really requires for a license is for DNTT to
decide; this is an example of the exchange, not the legal procedure.
"""
import json
import logging
import time

import requests
from django.conf import settings

from .hints import OUTCOME_LABELS, fix_for
from .models import DocumentCheck, LicenseCheck
from .xroad import KEPT_HEADERS, service_id, validate_document

log = logging.getLogger(__name__)
Decision = LicenseCheck.Decision

OK, STOP, ERROR = "ok", "stop", "error"

# Fictional applications for the form; the companies are SERVE's test data.
SAMPLES = [
    {"note": "ready", "tin": "1000011", "full_name": "Maria Exemplo da Costa", "birth_date": "1990-04-12", "card_number": "1002345674"},
    {"note": "tax debts", "tin": "1000029", "full_name": "João Exemplo Soares", "birth_date": "1985-09-30", "card_number": "1003456785"},
    {"note": "company suspended", "tin": "1000037", "full_name": "Maria Exemplo da Costa", "birth_date": "1990-04-12", "card_number": "1002345674"},
    {"note": "not the representative", "tin": "1000011", "full_name": "João Exemplo Soares", "birth_date": "1985-09-30", "card_number": "1003456785"},
    {"note": "identity card expired", "tin": "1000045", "full_name": "Ana Exemplo Pereira", "birth_date": "1978-01-22", "card_number": "1004567895"},
    {"note": "unknown company", "tin": "1000052", "full_name": "Maria Exemplo da Costa", "birth_date": "1990-04-12", "card_number": "1002345674"},
]


def ask(service, path, body):
    """Sends one request through ss-mtc. Returns what was sent and the answer."""
    cfg = settings.XROAD
    url = f"{cfg['SECURITY_SERVER'].rstrip('/')}/r1/{service}{path}"
    sent_at_ms = int(time.time() * 1000)
    headers = {"X-Road-Client": cfg["CLIENT"], "X-Road-UserId": cfg["USER_ID"],
               "Content-Type": "application/json; charset=utf-8", "Accept": "application/json"}
    exchange = {"service": service, "client": cfg["CLIENT"], "requestUrl": url, "requestHeaders": headers, "requestBody": body,
                "sentAtMs": sent_at_ms, "httpStatus": None, "responseHeaders": {}, "messageId": None, "requestHash": None,
                "response": None, "error": None, "errorType": None}
    started = time.monotonic()
    try:
        resp = requests.post(url, data=json.dumps(body, ensure_ascii=False).encode("utf-8"), timeout=(5, cfg["TIMEOUT_SECONDS"]), headers=headers)
    except requests.RequestException as exc:
        log.warning("X-Road request to %s failed: %s", service, exc)
        exchange["error"] = f"DNTT cannot reach its Security Server ({exc.__class__.__name__})."
    else:
        exchange["httpStatus"] = resp.status_code
        exchange["responseHeaders"] = {k.lower(): v for k, v in resp.headers.items() if k.lower() in KEPT_HEADERS}
        exchange["messageId"] = resp.headers.get("x-road-id")
        exchange["requestHash"] = resp.headers.get("x-road-request-hash")
        try:
            answer = resp.json()
        except ValueError:
            answer = None
        exchange["response"] = answer
        if resp.status_code != 200 or not isinstance(answer, dict) or "status" not in answer:
            answer = answer if isinstance(answer, dict) else {}
            exchange["errorType"] = resp.headers.get("x-road-error")
            exchange["error"] = answer.get("message") or answer.get("detail") or f"Unexpected answer (HTTP {resp.status_code})"
    exchange["durationMs"] = int((time.monotonic() - started) * 1000)
    return exchange


def _xroad_reason(exchange):
    """What an officer or administrator should read when the exchange failed."""
    kind = f"{exchange['errorType'] or ''} {exchange['error'] or ''}".lower()
    if "access_denied" in kind or "accessdenied" in kind:
        return "DNTT has no access right to this service yet."
    if "unknown_member" in kind or "unknown_service" in kind or "unknownmember" in kind or "unknownservice" in kind:
        return "This service is not published on X-Road yet."
    return exchange["error"]


def check_company(data):
    service = settings.XROAD["SERVE_SERVICE"]
    x = ask(service, "/v1/business-registrations/verification", {
        "tin": data["tin"],
        "representative": {"fullName": data["full_name"], "dateOfBirth": data["birth_date"].isoformat()},
    })
    result = {"key": "company", "institution": "SERVE", "question": "Company registered and active", "exchange": x}
    if x["error"]:
        return {**result, "state": ERROR, "text": _xroad_reason(x)}
    answer = x["response"]
    name = answer.get("companyName")
    if answer["status"] != "ACTIVE":
        return {**result, "state": STOP, "name": name, "text": answer.get("statusDescription") or answer["status"]}
    if not answer.get("representativeAuthorized"):
        return {**result, "state": STOP, "name": name, "text": "This person may not represent the company."}
    return {**result, "state": OK, "name": name, "text": "Active, and this person may represent it."}


def check_tax(data):
    x = ask(settings.XROAD["TAX_SERVICE"], "/v1/tax-clearances/verification", {"tin": data["tin"]})
    result = {"key": "tax", "institution": "Tax Authority", "question": "No tax debts", "exchange": x}
    if x["error"]:
        return {**result, "state": ERROR, "text": _xroad_reason(x)}
    answer = x["response"]
    if answer["status"] != "CLEAR":
        return {**result, "state": STOP, "text": answer.get("statusDescription") or answer["status"]}
    return {**result, "state": OK, "text": f"Clear until {answer['validUntil']}." if answer.get("validUntil") else "Clear."}


def check_representative(data):
    """The same identity card check as POST /api/v1/document-checks/; it is stored with them."""
    check = validate_document("IDENTITY_CARD", data["card_number"], data["full_name"], data["birth_date"])
    failed = check.is_exchange_error
    result = {"key": "identity", "institution": "DNRN", "question": "Identity card of the representative valid", "exchange": {
        "service": service_id("IDENTITY_CARD"), "client": check.request_headers["X-Road-Client"], "requestUrl": check.request_url,
        "requestHeaders": check.request_headers, "requestBody": check.request_body, "sentAtMs": check.sent_at_ms,
        "httpStatus": check.http_status, "responseHeaders": check.response_headers, "messageId": check.xroad_message_id or None,
        "requestHash": check.xroad_request_hash or None, "response": check.response_body,
        "error": check.error_message if failed else None, "errorType": check.xroad_error_type or None, "durationMs": check.duration_ms,
    }}
    if failed:
        fix = fix_for(check)
        return {**result, "state": ERROR, "text": fix if isinstance(fix, str) and fix else check.error_message}
    if check.outcome == DocumentCheck.Outcome.VALID:
        return {**result, "state": OK, "text": f"Valid until {check.expiry_date}."}
    return {**result, "state": STOP, "text": f"{OUTCOME_LABELS.get(check.outcome, check.outcome)}."}


def check_license(data):
    """data: tin, full_name, birth_date (date), card_number. Returns a saved LicenseCheck."""
    # One after another: "On the wire" (wire.py) finds the encrypted bytes of a
    # message by time, which works only while no other message is traveling.
    results = [check_company(data), check_tax(data), check_representative(data)]
    states = {r["state"] for r in results}
    # One clear "no" is enough to stop, even if another institution did not answer.
    decision = Decision.STOPPED if STOP in states else Decision.INCOMPLETE if ERROR in states else Decision.READY
    return LicenseCheck.objects.create(
        tin=data["tin"], full_name=data["full_name"], birth_date=data["birth_date"], card_number=data["card_number"],
        company_name=results[0].get("name") or "", decision=decision, results=results)
