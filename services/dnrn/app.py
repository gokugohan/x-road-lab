"""DNRN identity card register (mock) for the X-Road workshop demonstration.

Plays the information system of DNRN (Direcção Nacional dos Registos e
Notariado, Ministry of Justice). It answers one question for other
institutions: is this identity card (Bilhete de Identidade) number valid?

Only the validity is returned, never the holder's personal data
(data minimization). All card numbers are fictional test data.

Endpoints:
  GET /api/v1/identity-cards/{cardNumber}/validity   validation result (JSON)
  GET /openapi.yaml                                  OpenAPI 3 description for ss-moj
  GET /health                                        liveness check
  GET /debug/requests                                last requests received, with
                                                     the X-Road headers ss-moj added
                                                     (used by the portal demo)

Standard library only; runs with `python -I app.py`.
"""
import json
import os
import re
import threading
import uuid
from collections import deque
from datetime import date, datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
PORT = int(os.environ.get("PORT", "8080"))

with open(os.path.join(HERE, "cards.json"), encoding="utf-8") as f:
    CARDS = {c["cardNumber"]: c for c in json.load(f)["cards"]}
with open(os.path.join(HERE, "openapi.yaml"), encoding="utf-8") as f:
    OPENAPI = f.read()

RECENT = deque(maxlen=25)
LOCK = threading.Lock()
VALIDITY_PATH = re.compile(r"^/api/v1/identity-cards/([^/]+)/validity/?$")

STATUS_TEXT = {
    "VALID": "The identity card is valid.",
    "EXPIRED": "The identity card has expired.",
    "CANCELLED": "The identity card has been canceled.",
    "NOT_FOUND": "No identity card with this number exists in the register.",
    "INVALID_NUMBER": "The number is not a valid identity card number (format or check digit).",
}


def luhn_ok(number: str) -> bool:
    total = 0
    for i, ch in enumerate(reversed(number)):
        d = int(ch)
        if i % 2 == 1:
            d *= 2
            if d > 9:
                d -= 9
        total += d
    return total % 10 == 0


def validate(card_number: str) -> dict:
    now = datetime.now(timezone.utc)
    result = {
        "cardNumber": card_number,
        "documentType": "BILHETE_DE_IDENTIDADE",
        "valid": False,
        "status": None,
        "statusDescription": None,
        "expiryDate": None,
        "issuer": "DNRN - Direcção Nacional dos Registos e Notariado",
        "checkedAt": now.isoformat(timespec="seconds").replace("+00:00", "Z"),
        "transactionId": "DNRN-" + uuid.uuid4().hex[:12].upper(),
    }
    if not re.fullmatch(r"\d{10}", card_number) or not luhn_ok(card_number):
        status = "INVALID_NUMBER"
    elif card_number not in CARDS:
        status = "NOT_FOUND"
    else:
        card = CARDS[card_number]
        result["expiryDate"] = card["expiryDate"]
        if card.get("cancelled"):
            status = "CANCELLED"
            result["reason"] = card.get("reason")
        elif date.fromisoformat(card["expiryDate"]) < now.date():
            status = "EXPIRED"
        else:
            status = "VALID"
            result["valid"] = True
    result["status"] = status
    result["statusDescription"] = STATUS_TEXT[status]
    return result


class Handler(BaseHTTPRequestHandler):
    server_version = "DNRN-Register/1.0"
    sys_version = ""

    def _send(self, code, body, ctype="application/json; charset=utf-8"):
        data = body if isinstance(body, bytes) else (
            json.dumps(body, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)
        return code

    def do_GET(self):
        path = self.path.split("?", 1)[0]
        m = VALIDITY_PATH.match(path)
        if m:
            result = validate(m.group(1))
            code = self._send(200, result)
            self._record(path, code, result)
        elif path == "/openapi.yaml":
            self._send(200, OPENAPI.encode("utf-8"), "application/yaml; charset=utf-8")
        elif path == "/health":
            self._send(200, {"status": "UP", "cards": len(CARDS)})
        elif path == "/debug/requests":
            with LOCK:
                items = list(RECENT)[::-1]
            self._send(200, {"requests": items})
        else:
            self._send(404, {"error": "NOT_FOUND", "message": "Unknown path " + path})

    def _record(self, path, code, result):
        headers = {k: v for k, v in self.headers.items()
                   if k.lower().startswith("x-road-") or k.lower() in
                   ("host", "user-agent", "accept", "content-type")}
        with LOCK:
            RECENT.append({
                "receivedAt": datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z"),
                "method": self.command,
                "path": path,
                "httpVersion": self.request_version,
                "headers": headers,
                "status": code,
                "viaXRoad": any(k.lower() == "x-road-id" for k in headers),
                "transactionId": result.get("transactionId"),
            })

    def log_message(self, fmt, *args):
        print("%s %s" % (self.log_date_time_string(), fmt % args), flush=True)


if __name__ == "__main__":
    print(f"DNRN identity card register listening on :{PORT} ({len(CARDS)} test cards)", flush=True)
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
