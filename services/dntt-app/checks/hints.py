"""What to do when the X-Road exchange fails, by error code or message."""

OUTCOME_LABELS = {
    "VALID": "Valid",
    "EXPIRED": "Expired",
    "CANCELLED": "Canceled",
    "REVOKED": "Revoked",
    "HOLDER_MISMATCH": "Wrong person",
    "NOT_FOUND": "Not found",
    "INVALID_NUMBER": "Invalid number",
    "XROAD_ERROR": "X-Road error",
    "NETWORK_ERROR": "Network error",
}

# {service} is the service code of the document, e.g. Passport.
FIXES = [
    ("HTTP 404", "The DNRN app does not know this path: rebuild it with docker compose up -d --build dnrn-app."),
    ("AccessDenied", "Grant DNTT access to the {service} service on ss-moj (guide 5.2)."),
    ("ServiceDisabled", "Enable the {service} service on ss-moj (guide 4.2)."),
    ("UnknownService", "Publish the {service} service on ss-moj (guide 4.2)."),
    ("UnknownMember", "Wait until DNTT and DNRN are REGISTERED (guide 4.1 and 5.1)."),
    ("no authentication certificate", "Refresh the OCSP responses: scripts/clear-ocsp-cache.sh ss-mtc (and ss-moj)."),
    ("SslAuthenticationFailed", "Set the connection type of DNTT on ss-mtc to HTTP (guide 5.1)."),
    ("UnknownHost", "ss-moj cannot find the DNRN app: check that the service URL of the DNRN services on ss-moj is http://dnrn-app:8080/api (guide 4.2) and that dnrn-app is running."),
    ("NetworkError", "ss-moj cannot reach DNRN: docker compose up -d dnrn-app."),
    ("NETWORK_ERROR", "The application cannot reach ss-mtc: docker compose up -d ss-mtc."),
]


def _norm(text):
    # X-Road writes error codes as "Server.ServerProxy.AccessDenied" or
    # "server.serverproxy.access_denied" depending on the message type.
    return "".join(ch for ch in text.lower() if ch.isalnum())


def fix_for(check):
    key = _norm((check.xroad_error_type or check.outcome) + " " + check.error_message)
    for needle, text in FIXES:
        if _norm(needle) in key:
            return text.replace("{service}", check.document["service_code"])
    return None
