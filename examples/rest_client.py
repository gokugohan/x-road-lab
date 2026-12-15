#!/usr/bin/env python3
"""Example X-Road REST consumer (Python standard library only).

Calls a REST service of another organization through the consumer's OWN
Security Server, the way the DNTT app does:

    python3 rest_client.py IdentityCard 1002345674 "Maria Exemplo da Costa" 1990-04-12
    python3 rest_client.py Passport P1000017 "Maria Exemplo da Costa" 1990-04-12
    python3 rest_client.py --allowed      # services this client may call

Configuration (environment, defaults for the workshop Docker network):
    XROAD_SECURITY_SERVER  own Security Server  http://ss-mtc:8080
                           (from the host: http://localhost:2080)
    XROAD_CLIENT           own subsystem         TEST/GOV/4321/DNTT
    XROAD_PROVIDER         provider subsystem    TEST/GOV/1234/DNRN
    XROAD_USER_ID          end user, for audits  officer-17
"""
import json
import os
import sys
import urllib.error
import urllib.request
import uuid

SECURITY_SERVER = os.environ.get("XROAD_SECURITY_SERVER", "http://ss-mtc:8080").rstrip("/")
CLIENT = os.environ.get("XROAD_CLIENT", "TEST/GOV/4321/DNTT")
PROVIDER = os.environ.get("XROAD_PROVIDER", "TEST/GOV/1234/DNRN")
USER_ID = os.environ.get("XROAD_USER_ID", "officer-17")


# Path and number field of each DNRN service, from its OpenAPI description.
SERVICES = {
    "IdentityCard": ("/v2/identity-cards/validity", "cardNumber"),
    "Passport": ("/v2/passports/validity", "passportNumber"),
    "CriminalRecord": ("/v2/criminal-record-certificates/verification", "certificateNumber"),
}


def check(service_code, number, full_name, birth_date):
    """Is this document valid, and does it belong to this person? The personal
    data goes in the body, not in the URL, because URLs end up in logs."""
    path, number_field = SERVICES[service_code]
    return call(service_code, path, {number_field: number, "holder": {"fullName": full_name, "dateOfBirth": birth_date}})


def call(service_code, path, body=None):
    """{own Security Server}/r1/{provider}/{service code}{path}: POST with a body, else GET."""
    url = f"{SECURITY_SERVER}/r1/{PROVIDER}/{service_code}{path}"
    data = None if body is None else json.dumps(body, ensure_ascii=False).encode("utf-8")
    request = urllib.request.Request(url, data=data, headers={
        "Content-Type": "application/json; charset=utf-8",
        "X-Road-Client": CLIENT,          # required: who is calling
        "X-Road-Id": str(uuid.uuid4()),   # optional: our own message ID, for our logs
        "X-Road-UserId": USER_ID,         # optional: the end user, logged by both sides
        "Accept": "application/json",
    })
    print(f"{request.get_method()} {url}\nX-Road-Client: {CLIENT}\n")
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            show(response.status, response.headers, response.read())
            return 0
    except urllib.error.HTTPError as error:
        show(error.code, error.headers, error.read())
        return 1
    except urllib.error.URLError as error:
        print(f"Cannot reach the Security Server {SECURITY_SERVER}: {error.reason}")
        return 2


def show(status, headers, body):
    # An X-Road error (access denied, unknown service, ...) has this header;
    # an error of the provider's own service does not.
    xroad_error = headers.get("X-Road-Error")
    if xroad_error:
        print(f"X-Road refused the request: {xroad_error} (HTTP {status})")
    else:
        print(f"HTTP {status}, X-Road message ID {headers.get('X-Road-Id')}")
    try:
        print(json.dumps(json.loads(body), indent=2, ensure_ascii=False))
    except ValueError:
        print(body.decode("utf-8", "replace"))


if __name__ == "__main__":
    if sys.argv[1:] == ["--allowed"]:
        sys.exit(call("allowedMethods", ""))
    if len(sys.argv) != 5 or sys.argv[1] not in SERVICES:
        sys.exit(__doc__)
    sys.exit(check(*sys.argv[1:]))
