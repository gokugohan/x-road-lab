import json
from unittest import mock

import requests
from django.test import TestCase, override_settings

from .hints import fix_for
from .models import DocumentCheck, LicenseCheck

XROAD = {
    "SECURITY_SERVER": "http://ss-mtc:8080",
    "CLIENT": "TEST/GOV/4321/DNTT",
    "PROVIDER": "TEST/GOV/1234/DNRN",
    "SERVE_SERVICE": "TEST/GOV/3001/SERVE/business-registration",
    "TAX_SERVICE": "TEST/GOV/3002/TaxAuthority/tax-clearance",
    "USER_ID": "TL-test",
    "TIMEOUT_SECONDS": 5,
}
API = "/api/v1/document-checks/"
PERSON = {"fullName": "João  Exemplo Soares", "dateOfBirth": "1985-09-30"}


def fake_response(status, body, headers=None):
    resp = mock.Mock()
    resp.status_code = status
    resp.headers = requests.structures.CaseInsensitiveDict(headers or {})
    resp.json.return_value = body
    resp.text = str(body)
    return resp


@override_settings(XROAD=XROAD)
class DocumentCheckTests(TestCase):
    @mock.patch("checks.xroad.requests.post")
    def test_identity_card_goes_through_ss_mtc(self, post):
        post.return_value = fake_response(200, {
            "cardNumber": "1002345674", "valid": True, "status": "VALID",
            "expiryDate": "2030-06-30", "transactionId": "DNRN-ABC",
        }, {"x-road-id": "msg-1", "x-road-request-hash": "hash-1"})

        resp = self.client.post(API, {"documentType": "IDENTITY_CARD", "documentNumber": "1002 3456 74", **PERSON},
                                content_type="application/json")

        self.assertEqual(resp.status_code, 201)
        url = post.call_args.args[0]
        self.assertEqual(url, "http://ss-mtc:8080/r1/TEST/GOV/1234/DNRN/IdentityCard/v2/identity-cards/validity")
        self.assertEqual(post.call_args.kwargs["headers"]["X-Road-Client"], "TEST/GOV/4321/DNTT")
        self.assertEqual(json.loads(post.call_args.kwargs["data"]), {
            "cardNumber": "1002345674",
            "holder": {"fullName": "João Exemplo Soares", "dateOfBirth": "1985-09-30"},
        })
        data = resp.json()
        self.assertEqual(data["outcome"], "VALID")
        self.assertEqual(data["xroad"]["messageId"], "msg-1")
        self.assertEqual(data["xroad"]["service"], "TEST/GOV/1234/DNRN/IdentityCard")
        self.assertEqual(DocumentCheck.objects.count(), 1)

    @mock.patch("checks.xroad.requests.post")
    def test_passport_uses_its_own_service(self, post):
        post.return_value = fake_response(200, {"valid": False, "status": "EXPIRED", "expiryDate": "2026-01-15"},
                                         {"x-road-id": "msg-2"})
        resp = self.client.post(API, {"documentType": "PASSPORT", "documentNumber": "p1000033", **PERSON},
                                content_type="application/json")
        self.assertEqual(resp.status_code, 201)
        self.assertEqual(post.call_args.args[0],
                         "http://ss-mtc:8080/r1/TEST/GOV/1234/DNRN/Passport/v2/passports/validity")
        self.assertEqual(resp.json()["documentLabel"], "Passport")

    @mock.patch("checks.xroad.requests.post")
    def test_criminal_record_certificate(self, post):
        post.return_value = fake_response(200, {"valid": False, "status": "REVOKED", "validUntil": "2026-11-12",
                                               "reason": "Issued in error"})
        resp = self.client.post(API, {"documentType": "CRIMINAL_RECORD", "documentNumber": "RC-2026-000295", **PERSON},
                                content_type="application/json")
        self.assertEqual(post.call_args.args[0], "http://ss-mtc:8080/r1/TEST/GOV/1234/DNRN/CriminalRecord"
                                                "/v2/criminal-record-certificates/verification")
        self.assertEqual(resp.json()["outcome"], "REVOKED")
        self.assertEqual(resp.json()["expiryDate"], "2026-11-12")

    @mock.patch("checks.xroad.requests.post")
    def test_access_denied_names_the_service(self, post):
        post.return_value = fake_response(403, {
            "type": "Server.ServerProxy.AccessDenied", "message": "Request is not allowed",
        }, {"x-road-error": "Server.ServerProxy.AccessDenied"})

        resp = self.client.post(API, {"documentType": "PASSPORT", "documentNumber": "P1000017", **PERSON},
                                content_type="application/json")

        self.assertEqual(resp.status_code, 502)
        self.assertEqual(resp.json()["outcome"], "XROAD_ERROR")
        self.assertIn("Passport service", resp.json()["xroad"]["hint"])

    @mock.patch("checks.xroad.requests.post", side_effect=requests.ConnectionError("down"))
    def test_network_error(self, post):
        resp = self.client.post(API, {"documentNumber": "1002345674", **PERSON}, content_type="application/json")
        self.assertEqual(resp.json()["outcome"], "NETWORK_ERROR")

    def test_rejects_malformed_numbers(self):
        for doc_type, number in (("IDENTITY_CARD", "../../admin"), ("PASSPORT", "P10/0017"),
                                 ("CRIMINAL_RECORD", "RC-2026-0004?x"), ("IDENTITY_CARD", "P1000017")):
            resp = self.client.post(API, {"documentType": doc_type, "documentNumber": number, **PERSON},
                                    content_type="application/json")
            self.assertEqual(resp.status_code, 400, number)

    @mock.patch("checks.xroad.requests.post")
    def test_wrong_person(self, post):
        post.return_value = fake_response(200, {"valid": False, "status": "HOLDER_MISMATCH", "holderMatches": False,
                                                "expiryDate": None}, {"x-road-id": "msg-3"})
        data = self.client.post(API, {"documentType": "PASSPORT", "documentNumber": "P1000017", **PERSON},
                                content_type="application/json").json()
        self.assertEqual((data["outcome"], data["valid"], data["outcomeLabel"]), ("HOLDER_MISMATCH", False, "Wrong person"))

    @mock.patch("checks.xroad.requests.post")
    def test_the_applicant_is_required(self, post):
        doc = {"documentType": "PASSPORT", "documentNumber": "P1000017"}
        for person in ({}, {"fullName": "Ana"}, {"dateOfBirth": "1978-01-22"}, {"fullName": " - ", "dateOfBirth": "1978-01-22"},
                       {"fullName": "Ana", "dateOfBirth": "2999-01-01"}, {"fullName": "Ana", "dateOfBirth": "1978-02-31"}):
            resp = self.client.post(API, {**doc, **person}, content_type="application/json")
            self.assertEqual(resp.status_code, 400, person)
        post.assert_not_called()

    def test_checks_made_before_the_applicant_was_sent_still_open(self):
        old = DocumentCheck.objects.create(document_type="PASSPORT", document_number="P1000017", outcome="VALID", valid=True)
        self.assertIsNone(self.client.get(f"{API}{old.pk}/").json()["xroad"]["requestBody"])

    def test_home_opens_the_license_page(self):
        self.assertRedirects(self.client.get("/"), "/transport-license")

    def test_fix_hint_matches_both_error_code_styles(self):
        for code in ("server.serverproxy.unknown_service", "Server.ServerProxy.UnknownService"):
            check = DocumentCheck(outcome="XROAD_ERROR", xroad_error_type=code)
            self.assertIn("4.2", fix_for(check))
        check = DocumentCheck(outcome="XROAD_ERROR", xroad_error_type="server.clientproxy.ssl_authentication_failed")
        self.assertIn("HTTP", fix_for(check))
        check.error_message = "Security server has no authentication certificate"
        self.assertIn("clear-ocsp-cache", fix_for(check))

    def test_unknown_host_hint(self):
        check = DocumentCheck(outcome="XROAD_ERROR", xroad_error_type="server.serverproxy.unknown_host")
        self.assertIn("dnrn-app:8080", fix_for(check))

    def test_pages_render(self):
        for url in ("/transport-license", "/security-server-log", "/api"):
            self.assertEqual(self.client.get(url).status_code, 200, url)

    def test_api_page_shows_the_code(self):
        page = self.client.get("/api")
        self.assertContains(page, "def validate_document")
        self.assertContains(page, "checks/xroad.py")

    def test_api_index_lists_endpoints(self):
        data = self.client.get("/api/v1/").json()
        self.assertEqual(data["baseUrl"], "http://testserver/api/v1/")
        self.assertIn(API, [e["path"] for e in data["endpoints"]])
        self.assertEqual(data["documentTypes"]["CRIMINAL_RECORD"], "TEST/GOV/1234/DNRN/CriminalRecord")


SERVE_OK = {"tin": "1000011", "status": "ACTIVE", "companyName": "Exemplo Transportes, Lda", "representativeAuthorized": True}
TAX_OK = {"tin": "1000011", "status": "CLEAR", "validUntil": "2027-01-15"}
CARD_OK = {"cardNumber": "1002345674", "valid": True, "status": "VALID", "expiryDate": "2030-06-30"}


@override_settings(XROAD=XROAD)
class LicenseTests(TestCase):
    URL = "/api/v1/license-checks/"
    BODY = {"tin": "1000011", "cardNumber": "1002345674",
            "representative": {"fullName": "Maria Exemplo da Costa", "dateOfBirth": "1990-04-12"}}

    def apply(self, serve=SERVE_OK, tax=TAX_OK, card=CARD_OK):
        """Answers each service; a tuple is an X-Road error (type, message)."""
        def post(url, **kwargs):
            self.calls[url] = kwargs
            answer = serve if "/SERVE/" in url else tax if "/TaxAuthority/" in url else card
            if isinstance(answer, Exception):
                raise answer
            if isinstance(answer, tuple):
                return fake_response(500, {"type": answer[0], "message": answer[1]}, {"x-road-error": answer[0]})
            return fake_response(200, answer, {"x-road-id": "msg"})
        self.calls = {}
        with mock.patch("checks.xroad.requests.post", side_effect=post):
            resp = self.client.post(self.URL, self.BODY, content_type="application/json")
        self.assertEqual(resp.status_code, 201, resp.content)
        return resp.json()

    def test_ready_when_all_three_confirm(self):
        data = self.apply()
        self.assertEqual(data["decision"], "READY")
        self.assertEqual([r["state"] for r in data["results"]], ["ok", "ok", "ok"])
        url = "http://ss-mtc:8080/r1/TEST/GOV/3001/SERVE/business-registration/v1/business-registrations/verification"
        self.assertEqual(json.loads(self.calls[url]["data"]), {"tin": "1000011", "representative": self.BODY["representative"]})
        for call in self.calls.values():  # every institution learns who asks
            self.assertEqual(call["headers"]["X-Road-Client"], "TEST/GOV/4321/DNTT")
            self.assertEqual(call["headers"]["X-Road-UserId"], "TL-test")
        tax = next(c for u, c in self.calls.items() if "TaxAuthority" in u)
        self.assertEqual(json.loads(tax["data"]), {"tin": "1000011"})  # no personal data to the Tax Authority
        self.assertContains(self.client.get(f"/transport-license?check={data['id']}"), "Ready to license")

    def test_one_no_stops(self):
        for change, who in [({"tax": {"status": "NOT_CLEAR"}}, "Tax Authority"),
                            ({"serve": {**SERVE_OK, "status": "SUSPENDED"}}, "SERVE"),
                            ({"serve": {**SERVE_OK, "representativeAuthorized": False}}, "SERVE"),
                            ({"serve": {"status": "NOT_FOUND"}}, "SERVE"),
                            ({"card": {"status": "EXPIRED", "valid": False}}, "DNRN")]:
            data = self.apply(**change)
            self.assertEqual((data["decision"], data["summary"]), ("STOPPED", f"Reason: {who}."))

    def test_never_ready_without_an_answer(self):
        data = self.apply(serve=("server.clientproxy.unknown_member", "Could not find addresses"))
        self.assertEqual((data["decision"], data["summary"]), ("INCOMPLETE", "No answer from: SERVE."))
        self.assertEqual(data["results"][0]["text"], "This service is not published on X-Road yet.")
        data = self.apply(tax=("server.serverproxy.access_denied", "Request is not allowed"))
        self.assertEqual(data["results"][1]["text"], "DNTT has no access right to this service yet.")
        data = self.apply(serve=requests.ConnectionError(), tax=requests.Timeout(), card=requests.Timeout())
        self.assertEqual(data["decision"], "INCOMPLETE")
        self.assertEqual(self.client.get(f"/transport-license?check={data['id']}").status_code, 200)

    def test_bad_input_is_refused_before_sending(self):
        with mock.patch("checks.xroad.requests.post") as post:
            for bad in ({}, [], {**self.BODY, "tin": "12"}, {**self.BODY, "representative": "x"}, {**self.BODY, "cardNumber": "a"}):
                self.assertEqual(self.client.post(self.URL, bad, content_type="application/json").status_code, 400, bad)
            self.assertContains(self.client.post("/transport-license", {"tin": "12"}), "The TIN has 7 digits.")
            post.assert_not_called()
        self.assertEqual(LicenseCheck.objects.count(), 0)

    def test_trace_matches_each_message_with_the_records(self):
        ids = {"/SERVE/": "m-serve", "/TaxAuthority/": "m-tax", "/DNRN/": "m-dnrn"}

        def post(url, **kwargs):
            key = next(k for k in ids if k in url)
            body = {"/SERVE/": SERVE_OK, "/TaxAuthority/": TAX_OK, "/DNRN/": CARD_OK}[key]
            return fake_response(200, body, {"x-road-id": ids[key]})
        with mock.patch("checks.xroad.requests.post", side_effect=post):
            check = self.client.post(self.URL, self.BODY, content_type="application/json").json()
        for r in check["results"]:
            self.assertEqual(r["exchange"]["requestHeaders"]["X-Road-UserId"], "TL-test")
            self.assertTrue(r["exchange"]["sentAtMs"])

        def records(server, *_):
            kind = {"ss-mtc": "Client", "ss-moj": "Producer"}[server]
            return [{"messageId": m, "securityServerType": kind, "requestInTs": 1} for m in ids.values()]

        def log_entry(url, message_id):
            return {"receivedAt": "2026-12-16T12:00:00Z", "status": message_id}
        with mock.patch("checks.trace.operational_records", side_effect=records) as read, \
                mock.patch("checks.trace.provider_record", side_effect=log_entry):
            trace = self.client.get(f"{self.URL}{check['id']}/trace/").json()
            self.assertTrue(trace["complete"])
            self.assertEqual({k: m["hops"]["provider"]["status"] for k, m in trace["messages"].items()},
                             {"company": "m-serve", "tax": "m-tax", "identity": "m-dnrn"})
            self.client.get(f"{self.URL}{check['id']}/trace/")
        self.assertEqual(read.call_count, 2)  # once per Security Server, then stored

    def test_wire_asks_both_listeners_for_the_same_connection(self):
        check = self.apply()
        near = {"secure": {"conn": "10.0.0.2:5"}, "from": 1.5, "to": 2.5}
        with mock.patch("checks.wire.requests.get", side_effect=lambda url, **kw: fake_response(200, {**near, "url": url, "params": kw["params"]})):
            wire = self.client.get(f"{self.URL}{check['id']}/wire/").json()
        self.assertEqual(set(wire), {"company", "tax", "identity"})
        self.assertIn("ss-mtc", wire["tax"]["mtc"]["url"])
        self.assertIn("ss-moj", wire["tax"]["moj"]["url"])
        self.assertEqual(wire["tax"]["moj"]["params"], {"conn": "10.0.0.2:5", "from": 1.5, "to": 2.5})
        with mock.patch("checks.wire.requests.get", return_value=fake_response(404, {})):
            self.assertIn("10 minutes", self.client.get(f"{self.URL}{check['id']}/wire/").json()["tax"]["error"])
        with mock.patch("checks.wire.requests.get", side_effect=requests.ConnectionError()):
            self.assertIn("not available", self.client.get(f"{self.URL}{check['id']}/wire/").json()["tax"]["error"])


OPMON = [
    {"messageId": "old", "securityServerType": "Client", "serviceCode": "IdentityCard", "requestInTs": 1000, "faultCode": None},
    {"messageId": "new", "securityServerType": "Client", "serviceCode": "tax-clearance", "requestInTs": 3000},
    {"messageId": "self", "securityServerType": "Client", "serviceCode": "getSecurityServerOperationalData", "requestInTs": 2000},
]


@override_settings(XROAD=XROAD)
class SecurityServerLogTests(TestCase):
    URL = "/api/v1/security-server-log/"

    @mock.patch("checks.sslog.operational_records", return_value=OPMON)
    def test_newest_first_without_its_own_queries(self, records):
        data = self.client.get(self.URL).json()
        self.assertEqual([r["messageId"] for r in data["records"]], ["new", "old"])
        self.assertNotIn("faultCode", data["records"][1])
        self.assertEqual((data["server"], data["client"], data["minutes"]), ("ss-mtc", "TEST/GOV/4321/DNTT", 60))
        self.assertEqual(records.call_args.args[0], "ss-mtc")

    @mock.patch("checks.sslog.operational_records", return_value=[])
    def test_period_is_limited_to_a_day(self, records):
        self.assertEqual(self.client.get(self.URL + "?minutes=99999").json()["minutes"], 1440)
        self.assertEqual(self.client.get(self.URL + "?minutes=abc").json()["minutes"], 60)

    @mock.patch("checks.sslog.operational_records", side_effect=RuntimeError("Client specifies HTTPS"))
    def test_error_is_reported(self, records):
        resp = self.client.get(self.URL)
        self.assertEqual(resp.status_code, 502)
        self.assertIn("Client specifies HTTPS", resp.json()["error"])
