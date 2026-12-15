"""DNRN passport check as a SOAP service: an example X-Road SOAP producer.

The same check as the REST service Passport of the DNRN app, offered the
SOAP way, to show what a SOAP service needs to work with X-Road:

  GET  /passport?wsdl   the WSDL, with the X-Road header elements and
                        xrd:version; ss-moj reads it when the service is added
  POST /passport        the operation getPassportValidity (SOAP 1.1,
                        document/literal); only ss-moj calls it
  GET  /health          for Docker

Rules of the X-Road message protocol 4.0 this service follows:
  - the request header has client, service, id and protocolVersion 4.0;
  - the response returns the request header unchanged;
  - errors are SOAP Faults with HTTP status 500;
  - business answers ("expired", "not found") are normal responses.

Python standard library only. Fictional data.
"""
import datetime
import json
import os
import unicodedata
import uuid
import xml.etree.ElementTree as ET
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from xml.sax.saxutils import escape

SOAP_ENV = "http://schemas.xmlsoap.org/soap/envelope/"
XRD = "http://x-road.eu/xsd/xroad.xsd"
IDEN = "http://x-road.eu/xsd/identifiers"
TNS = "http://dnrn.test/passport"  # namespace of this service, as in the WSDL

for prefix, ns in (("soapenv", SOAP_ENV), ("xrd", XRD), ("id", IDEN)):
    ET.register_namespace(prefix, ns)

PORT = int(os.environ.get("PORT", "8080"))
# Address written into the WSDL: where ss-moj sends the requests.
SERVICE_URL = os.environ.get("SERVICE_URL", "http://dnrn-soap:8080/passport")
MAX_BODY = 64 * 1024
WSDL = (Path(__file__).parent / "dnrn-passport.wsdl").read_text(encoding="utf-8")

# The DNRN app's passport test data (services/dnrn-app/data/passports.json).
PASSPORTS = {
    "P1000017": {"holder": ("Maria Exemplo da Costa", "1990-04-12"), "type": "ORDINARY", "expiry": "2031-04-30"},
    "P1000025": {"holder": ("João Exemplo Soares", "1985-09-30"), "type": "ORDINARY", "expiry": "2029-09-12"},
    "P1000033": {"holder": ("Ana Exemplo Pereira", "1978-01-22"), "type": "ORDINARY", "expiry": "2026-01-15"},
    "P1000041": {"holder": ("José Exemplo Martins", "1995-07-03"), "type": "ORDINARY", "expiry": "2030-02-28", "cancelled": True, "reason": "Reported stolen"},
    "D2000018": {"holder": ("Teresa Exemplo Guterres", "2001-12-18"), "type": "DIPLOMATIC", "expiry": "2028-07-01"},
}


class SoapFault(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code, self.message = code, message


def normalize_name(name):
    """Case, accents, punctuation and extra spaces don't count."""
    plain = "".join(ch for ch in unicodedata.normalize("NFD", name) if not unicodedata.combining(ch))
    return " ".join("".join(ch if ch.isalpha() else " " for ch in plain.upper()).split())


def holder_matches(record, full_name, birth_date):
    name, born = record["holder"]
    return normalize_name(name) == normalize_name(full_name) and born == birth_date


def check_passport(number, full_name, birth_date):
    """The business logic: the same rules as the REST service."""
    number = number.strip().upper()
    result = {"passportNumber": number, "valid": False}
    record = PASSPORTS.get(number)
    if not (len(number) == 8 and number[0].isalpha() and number[1:].isdigit()):
        result["status"] = "INVALID_NUMBER"
    elif not record:
        result["status"] = "NOT_FOUND"
    elif not holder_matches(record, full_name, birth_date):
        result["status"] = "HOLDER_MISMATCH"  # not which field, and nothing else about the passport
    else:
        result.update(passportType=record["type"], expiryDate=record["expiry"])
        if record.get("cancelled"):
            result.update(status="CANCELLED", reason=record["reason"])
        elif record["expiry"] < datetime.date.today().isoformat():
            result["status"] = "EXPIRED"
        else:
            result.update(status="VALID", valid=True)
    result["checkedAt"] = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")
    result["transactionId"] = "DNRN-SOAP-" + uuid.uuid4().hex[:12].upper()
    return result


def read_request(body):
    """Parse the envelope; return (header element, X-Road fields, operation element)."""
    try:
        root = ET.fromstring(body)  # ElementTree does not resolve external entities
    except ET.ParseError as exc:
        raise SoapFault("soapenv:Client", f"Not well-formed XML: {exc}")
    header = root.find(f"{{{SOAP_ENV}}}Header")
    soap_body = root.find(f"{{{SOAP_ENV}}}Body")
    if header is None or soap_body is None or len(soap_body) == 0:
        raise SoapFault("soapenv:Client", "A SOAP envelope with a Header and a Body is required")

    xroad = {name: header.find(f"{{{XRD}}}{name}") for name in ("client", "service", "id", "userId", "protocolVersion")}
    missing = [name for name in ("client", "service", "id", "protocolVersion") if xroad[name] is None]
    if missing:
        raise SoapFault("soapenv:Client", "Missing X-Road header elements: " + ", ".join(missing))
    if xroad["protocolVersion"].text != "4.0":
        raise SoapFault("soapenv:Client", "Unsupported X-Road protocol version, expected 4.0")
    return header, xroad, soap_body[0]


def identifier(element):
    """xrd:client or xrd:service as TEST/GOV/4321/DNTT."""
    return "/".join((child.text or "").strip() for child in element)


def response_envelope(header, result):
    fields = "".join(f"<p:{key}>{escape(str(value).lower() if isinstance(value, bool) else str(value))}</p:{key}>"
                     for key, value in result.items())
    return (f'<soapenv:Envelope xmlns:soapenv="{SOAP_ENV}">'
            + ET.tostring(header, encoding="unicode")  # the request header, unchanged
            + f'<soapenv:Body><p:getPassportValidityResponse xmlns:p="{TNS}">{fields}'
            + "</p:getPassportValidityResponse></soapenv:Body></soapenv:Envelope>")


def fault_envelope(code, message):
    return (f'<soapenv:Envelope xmlns:soapenv="{SOAP_ENV}"><soapenv:Body><soapenv:Fault>'
            f"<faultcode>{escape(code)}</faultcode><faultstring>{escape(message)}</faultstring>"
            "</soapenv:Fault></soapenv:Body></soapenv:Envelope>")


class Handler(BaseHTTPRequestHandler):
    server_version = "dnrn-soap/1.0"

    def do_GET(self):
        path, _, query = self.path.partition("?")
        if path == "/passport" and query.lower() == "wsdl":
            self.send("text/xml; charset=UTF-8", WSDL.replace("{SERVICE_URL}", escape(SERVICE_URL)))
        elif path == "/health":
            self.send("application/json", json.dumps({"status": "UP"}))
        else:
            self.send("text/plain", "Not found\n", 404)

    def do_POST(self):
        if self.path.split("?")[0] != "/passport":
            return self.send("text/plain", "Not found\n", 404)
        length = int(self.headers.get("Content-Length") or 0)
        try:
            if length > MAX_BODY:
                raise SoapFault("soapenv:Client", "Request too large")
            header, xroad, operation = read_request(self.rfile.read(length))
            if operation.tag != f"{{{TNS}}}getPassportValidity":
                raise SoapFault("soapenv:Client", f"Unknown operation {operation.tag}")
            fields = {name: (operation.findtext(f"{{{TNS}}}{name}") or "").strip()
                      for name in ("passportNumber", "fullName", "dateOfBirth")}
            missing = [name for name, value in fields.items() if not value]
            if missing:
                raise SoapFault("soapenv:Client", "Required: " + ", ".join(missing))
            result = check_passport(fields["passportNumber"], fields["fullName"], fields["dateOfBirth"])
        except SoapFault as fault:
            self.log_json(status="FAULT", fault=fault.message)
            return self.send("text/xml; charset=UTF-8", fault_envelope(fault.code, fault.message), 500)
        # Log the X-Road message id and user with our own transaction id, so an
        # audit can match this entry with the Security Servers' message logs.
        self.log_json(xroadId=xroad["id"].text, client=identifier(xroad["client"]),
                      userId=xroad["userId"].text if xroad["userId"] is not None else None,
                      status=result["status"], transactionId=result["transactionId"])
        self.send("text/xml; charset=UTF-8", response_envelope(header, result))

    def send(self, content_type, text, status=200):
        data = text.encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_json(self, **fields):
        print(json.dumps({"time": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"), **fields}), flush=True)

    def log_message(self, *args):  # replaced by log_json
        pass


if __name__ == "__main__":
    print(f"dnrn-soap listening on :{PORT}, WSDL at {SERVICE_URL}?wsdl", flush=True)
    ThreadingHTTPServer(("", PORT), Handler).serve_forever()
