"""Certificate monitor: every certificate the X-Road CA has issued, and its state.

Combines three sources, all read-only:
  1. the CA's records (index.txt and newcerts/): what was issued or revoked
  2. the CA's OCSP responder: the status Security Servers get right now
  3. the global configuration of the Central Server: which certificates are in use

Standard library plus `cryptography`. See README.md for the API and the rules.
"""
import base64
import json
import os
import re
import sys
import threading
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding
from cryptography.x509 import ocsp
from cryptography.x509.oid import ExtendedKeyUsageOID, NameOID

CA_DIR = Path(os.environ.get("CA_DIR", "/data/ca/CA"))
OCSP_URL = os.environ.get("OCSP_URL", "http://ca:8888")
# Without a version the Central Server sends version 2, which has SHA-1 hashes.
GLOBALCONF_URL = os.environ.get("GLOBALCONF_URL", "http://cs/internalconf?version=6")
REFRESH_SECONDS = int(os.environ.get("REFRESH_SECONDS", "30"))

# Warning times before expiry, in days (SOP: Certificate management).
NOTICE_DAYS, WARN_DAYS, CRITICAL_DAYS = 90, 60, 30
# Certificates this short-lived come from ACME and are renewed by the Security
# Server about 3 days before expiry, so the SOP times do not fit them.
SHORT_LIVED_DAYS = 90
SHORT_WARN_DAYS, SHORT_CRITICAL_DAYS = 3, 2


# ---------- Rules (no input or output, see test_app.py) ----------

def assign_use(certs, conf):
    """Sets use ("in_use", "replaced", "not_in_use", "unknown") and use_detail."""
    if conf is None:
        for c in certs:
            c["use"], c["use_detail"] = "unknown", "The Central Server configuration could not be read."
        return
    groups = {}
    for c in certs:
        if c["type"] in ("auth", "sign"):
            if c["type"] == "auth":
                server = conf["auth"].get(c["sha256"])
                c["used_by"] = server
                key = ("auth", server) if server else None
                missing = "Not registered on the Central Server."
            else:
                member = (c["member_class"], c["member_code"])
                key = ("sign", member) if member in conf["members"] else None
                missing = "No member {}/{} on the Central Server.".format(*member)
            if key:
                groups.setdefault(key, []).append(c)
            else:
                c["use"], c["use_detail"] = "not_in_use", missing
        elif c["sha256"] in conf["trust"]:
            c["use"], c["use_detail"] = "in_use", "Approved trust service on the Central Server."
        else:
            c["use"], c["use_detail"] = "not_in_use", "Not an approved trust service on the Central Server."
    for (kind, _), group in groups.items():
        # The newest one that is not revoked is the one in use.
        current = max(group, key=lambda c: (c["ca_status"] != "revoked", c["not_before"], int(c["serial"], 16)))
        for c in group:
            if c is current:
                c["use"] = "in_use"
                c["use_detail"] = ("Registered on the Central Server." if kind == "auth"
                                   else "Newest sign certificate of this member.")
            else:
                c["use"] = "replaced"
                c["use_detail"] = f"Replaced by certificate {current['serial']}."


def assess(c, now):
    """Returns (level, label, detail). Levels: critical, warning, ok, inactive."""
    left = c["not_after"] - now
    days = left.total_seconds() / 86400
    expired, revoked = days <= 0, c["ca_status"] == "revoked" or c["ocsp"] == "revoked"
    if c["use"] in ("replaced", "not_in_use"):
        label = "Revoked" if revoked else "Expired" if expired else (
            "Replaced" if c["use"] == "replaced" else "Not in use")
        return "inactive", label, c["use_detail"]
    if revoked:
        return "critical", "Revoked", "Revoked but still in use. Request a new certificate."
    if expired:
        return "critical", "Expired", "Expired but still in use. Renew it now."
    if c["ocsp"] == "unknown":
        return "critical", "Unknown to OCSP", "The OCSP responder does not know this certificate, so Security Servers reject it."
    lifetime = (c["not_after"] - c["not_before"]).total_seconds() / 86400
    if lifetime <= SHORT_LIVED_DAYS:
        if days <= SHORT_CRITICAL_DAYS:
            return "critical", "Renewal overdue", "Automatic renewal should have replaced it by now. Check ACME on the Security Server."
        if days <= SHORT_WARN_DAYS:
            return "warning", "Renewal due", "The Security Server should renew it now."
    elif days <= CRITICAL_DAYS:
        return "critical", "Expires soon", f"Less than {CRITICAL_DAYS} days left. Renew it now."
    elif days <= WARN_DAYS:
        return "warning", "Renew now", f"Less than {WARN_DAYS} days left. Start the renewal."
    elif days <= NOTICE_DAYS:
        return "warning", "Plan renewal", f"Less than {NOTICE_DAYS} days left."
    if c["ocsp"] == "unavailable":
        return "warning", "OCSP not checked", "The OCSP responder did not give a valid answer."
    return "ok", "Valid", c["use_detail"]


# ---------- Sources ----------

def fetch(url, data=None, headers=None):
    req = urllib.request.Request(url, data=data, headers=headers or {})
    with urllib.request.urlopen(req, timeout=5) as r:
        return r.read(5_000_000)


def sha256(cert):
    return cert.fingerprint(hashes.SHA256()).hex()


def name(cert, oid):
    found = cert.subject.get_attributes_for_oid(oid)
    return found[0].value if found else None


def extension(cert, cls):
    try:
        return cert.extensions.get_extension_for_class(cls).value
    except x509.ExtensionNotFound:
        return None


def cert_type(cert):
    bc = extension(cert, x509.BasicConstraints)
    eku = extension(cert, x509.ExtendedKeyUsage) or []
    ku = extension(cert, x509.KeyUsage)
    if bc and bc.ca:
        return "ca"
    if ExtendedKeyUsageOID.OCSP_SIGNING in eku:
        return "ocsp"
    if ExtendedKeyUsageOID.TIME_STAMPING in eku:
        return "tsa"
    # X-Road: sign certificates have nonRepudiation, authentication ones do not.
    if ku and ku.content_commitment:
        return "sign"
    return "auth"


def read_index():
    """OpenSSL CA index: serial -> (status, revocation time)."""
    out = {}
    for line in (CA_DIR / "index.txt").read_text().splitlines():
        f = line.split("\t")
        if len(f) >= 6:
            revoked = None
            if f[2]:
                stamp = f[2].split(",")[0]
                fmt = "%y%m%d%H%M%SZ" if len(stamp) == 13 else "%Y%m%d%H%M%SZ"
                revoked = datetime.strptime(stamp, fmt).replace(tzinfo=timezone.utc)
            out[int(f[3], 16)] = ("revoked" if f[0] == "R" else "issued", revoked)
    return out


def describe(cert, ca_status, revoked_at):
    key = cert.public_key()
    return {
        "serial": f"{cert.serial_number:02X}",
        "type": cert_type(cert),
        "name": name(cert, NameOID.COMMON_NAME),
        "organization": name(cert, NameOID.ORGANIZATION_NAME),
        "member_class": name(cert, NameOID.BUSINESS_CATEGORY),
        "member_code": name(cert, NameOID.SERIAL_NUMBER),
        "issuer": cert.issuer.rfc4514_string(),
        "not_before": cert.not_valid_before_utc,
        "not_after": cert.not_valid_after_utc,
        "key": f"{type(key).__name__.strip('_').replace('PublicKey', '')} {getattr(key, 'key_size', '')}".strip(),
        "sha256": sha256(cert),
        "ca_status": ca_status,
        "revoked_at": revoked_at,
        "ocsp": "not_applicable",
        "used_by": None,
    }


def load_certificate(data):
    """The global configuration holds PEM or DER, depending on what was uploaded."""
    if data.lstrip().startswith(b"-----BEGIN"):
        return x509.load_pem_x509_certificate(data)
    return x509.load_der_x509_certificate(data)


def read_globalconf():
    """Members, registered authentication certificates and trust services."""
    listing = fetch(GLOBALCONF_URL).decode("utf-8", "replace")
    m = re.search(r"^Content-location:\s*(\S+/shared-params\.xml)\s*$", listing, re.I | re.M)
    if not m:
        raise ValueError("no shared-params.xml in the configuration directory")
    root = ET.fromstring(fetch(urllib.parse.urljoin(GLOBALCONF_URL, m.group(1))))
    members, auth, trust = set(), {}, set()
    for el in root.iter("member"):
        members.add((el.findtext("memberClass/code"), el.findtext("memberCode")))
    for el in root.iter("securityServer"):
        for h in el.iter("authCertHash"):
            digest = base64.b64decode(h.text)
            if len(digest) != 32:
                raise ValueError("authCertHash is not SHA-256; use configuration version 3 or later")
            auth[digest.hex()] = el.findtext("serverCode")
    for path in (".//approvedCA//cert", ".//approvedTSA/cert"):
        for el in root.iterfind(path):
            trust.add(sha256(load_certificate(base64.b64decode(el.text))))
    return {"members": members, "auth": auth, "trust": trust}


def check_ocsp(cert, ca, responder):
    """The status a Security Server would get: good, revoked or unknown."""
    req = ocsp.OCSPRequestBuilder().add_certificate(cert, ca, hashes.SHA1()).build()
    raw = fetch(OCSP_URL, req.public_bytes(serialization.Encoding.DER),
                {"Content-Type": "application/ocsp-request"})
    resp = ocsp.load_der_ocsp_response(raw)
    if resp.response_status != ocsp.OCSPResponseStatus.SUCCESSFUL or resp.serial_number != cert.serial_number:
        raise ValueError("unusable OCSP response")
    responder.public_key().verify(resp.signature, resp.tbs_response_bytes,
                                  padding.PKCS1v15(), resp.signature_hash_algorithm)
    return resp.certificate_status.name.lower()


def collect():
    now = datetime.now(timezone.utc)
    sources = {}

    def source(key, fn):
        try:
            result = fn()
            sources[key] = {"ok": True}
            return result
        except Exception as e:  # a source that is down must not hide the others
            print(f"{key}: {type(e).__name__}: {e}", file=sys.stderr)
            sources[key] = {"ok": False}
            return None

    def load():
        pem = lambda p: x509.load_pem_x509_certificate(p.read_bytes())
        return (read_index(), pem(CA_DIR / "certs/ca.cert.pem"), pem(CA_DIR / "certs/ocsp.cert.pem"),
                [pem(p) for p in sorted((CA_DIR / "newcerts").glob("*.pem"))])

    certs, problems = [], []
    records = source("ca_records", load)
    conf = source("global_configuration", read_globalconf)
    if records:
        index, ca, responder, issued = records
        root = describe(ca, "issued", None)
        root["serial"] = "Root"
        certs.append(root)
        responder_up = True
        for cert in issued:
            status, revoked_at = index.get(cert.serial_number, ("not_in_index", None))
            c = describe(cert, status, revoked_at)
            c["ocsp"] = "unavailable"
            if responder_up:
                try:
                    c["ocsp"] = check_ocsp(cert, ca, responder)
                except OSError as e:  # no connection: do not wait for every certificate
                    print(f"ocsp: {e}", file=sys.stderr)
                    responder_up = False
                except Exception as e:
                    print(f"ocsp {c['serial']}: {type(e).__name__}: {e}", file=sys.stderr)
            certs.append(c)
        sources["ocsp"] = {"ok": all(c["ocsp"] != "unavailable" for c in certs)}
        assign_use(certs, conf)
        for c in certs:
            c["level"], c["status"], c["detail"] = assess(c, now)
            c["days_left"] = int((c["not_after"] - now) / timedelta(days=1))
            c["lifetime_days"] = round((c["not_after"] - c["not_before"]) / timedelta(days=1))
            c["automatic_renewal_expected"] = c["type"] in ("auth", "sign") and c["lifetime_days"] <= SHORT_LIVED_DAYS
        if conf:
            known = {c["sha256"] for c in certs}
            problems += [f"{server} has a registered authentication certificate that is not in the CA's records."
                         for h, server in conf["auth"].items() if h not in known]
    return {
        "checked_at": now,
        "sources": sources,
        "problems": problems,
        "summary": {
            "issued": len(certs),
            "in_use": sum(c["use"] == "in_use" for c in certs),
            **{lvl: sum(c["level"] == lvl for c in certs) for lvl in ("critical", "warning", "ok", "inactive")},
        },
        "certificates": certs,
    }


# ---------- API ----------

snapshot = None


def refresh_forever():
    global snapshot
    while True:
        try:
            snapshot = collect()
        except Exception as e:
            print(f"collect: {type(e).__name__}: {e}", file=sys.stderr)
        time.sleep(REFRESH_SECONDS)


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        path = self.path.split("?")[0]
        if path == "/health":
            self.reply(200, {"status": "up"})
        elif path == "/api/v1/":
            self.reply(200, {"service": "X-Road certificate monitor", "endpoints": {
                "GET /api/v1/": "this list",
                "GET /api/v1/certificates": "every issued certificate with its status",
            }})
        elif path == "/api/v1/certificates":
            s = snapshot
            self.reply(200, s) if s else self.reply(503, {"error": "The first check is still running."})
        else:
            self.reply(404, {"error": "Not found. See GET /api/v1/"})

    def reply(self, code, body):
        data = json.dumps(body, default=lambda d: d.isoformat()).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    threading.Thread(target=refresh_forever, daemon=True).start()
    ThreadingHTTPServer(("", 8080), Handler).serve_forever()
