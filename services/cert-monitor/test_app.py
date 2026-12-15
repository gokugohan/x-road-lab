"""python -m unittest (needs `cryptography`)"""
import unittest
from datetime import datetime, timedelta, timezone

from app import assess, assign_use

NOW = datetime(2027, 6, 1, tzinfo=timezone.utc)
CONF = {"members": {("GOV", "1234")}, "auth": {"a1": "ss-moj", "a2": "ss-moj"}, "trust": {"t"}}


def cert(serial="03", type="sign", left=400, life=730, **kw):
    end = NOW + timedelta(days=left)
    return {"serial": serial, "type": type, "sha256": "x", "member_class": "GOV", "member_code": "1234",
            "not_before": end - timedelta(days=life), "not_after": end,
            "ca_status": "issued", "ocsp": "good", **kw}


def run(*certs, conf=CONF):
    assign_use(certs, conf)
    return [assess(c, NOW)[:2] for c in certs]


class Rules(unittest.TestCase):
    def test_sop_times(self):
        for left, want in ((91, ("ok", "Valid")), (89, ("warning", "Plan renewal")), (59, ("warning", "Renew now")),
                           (29, ("critical", "Expires soon")), (-1, ("critical", "Expired"))):
            self.assertEqual(run(cert(left=left)), [want], left)

    def test_short_lived_acme(self):
        for left, want in ((18, ("ok", "Valid")), (2.5, ("warning", "Renewal due")),
                           (1, ("critical", "Renewal overdue")), (-1, ("critical", "Expired"))):
            self.assertEqual(run(cert(left=left, life=30)), [want], left)

    def test_revoked_in_use(self):
        self.assertEqual(run(cert(ca_status="revoked", ocsp="revoked")), [("critical", "Revoked")])

    def test_new_certificate_replaces_old(self):
        old, new = cert("03", left=-1), cert("09", left=700)
        self.assertEqual(run(old, new), [("inactive", "Expired"), ("ok", "Valid")])

    def test_revoked_newest_does_not_hide_the_valid_one(self):
        self.assertEqual(run(cert("03"), cert("09", left=700, ca_status="revoked")),
                         [("ok", "Valid"), ("inactive", "Revoked")])

    def test_auth_registration(self):
        self.assertEqual(run(cert("03", "auth", sha256="a1", left=5), cert("09", "auth", sha256="a2", left=700),
                             cert("0A", "auth", sha256="other")),
                         [("inactive", "Replaced"), ("ok", "Valid"), ("inactive", "Not in use")])

    def test_unregistered_member(self):
        self.assertEqual(run(cert(member_class="COM")), [("inactive", "Not in use")])

    def test_ocsp(self):
        self.assertEqual(run(cert(ocsp="unknown")), [("critical", "Unknown to OCSP")])
        self.assertEqual(run(cert(ocsp="unavailable")), [("warning", "OCSP not checked")])

    def test_expiry_still_reported_without_central_server(self):
        self.assertEqual(run(cert(left=-1), conf=None), [("critical", "Expired")])


if __name__ == "__main__":
    unittest.main()
