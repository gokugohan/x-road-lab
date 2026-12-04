from unittest import mock

import requests
from django.test import TestCase, override_settings

from .hints import fix_for
from .models import DocumentCheck

XROAD = {
    "SECURITY_SERVER": "http://ss-mtc:8080",
    "CLIENT": "TEST/GOV/4321/DNTT",
    "PROVIDER": "TEST/GOV/1234/DNRN",
    "TIMEOUT_SECONDS": 5,
}
API = "/api/v1/document-checks/"


def fake_response(status, body, headers=None):
    resp = mock.Mock()
    resp.status_code = status
    resp.headers = requests.structures.CaseInsensitiveDict(headers or {})
    resp.json.return_value = body
    resp.text = str(body)
    return resp


@override_settings(XROAD=XROAD)
class DocumentCheckTests(TestCase):
    @mock.patch("checks.xroad.requests.get")
    def test_identity_card_goes_through_ss_mtc(self, get):
        get.return_value = fake_response(200, {
            "cardNumber": "1002345674", "valid": True, "status": "VALID",
            "expiryDate": "2030-06-30", "transactionId": "DNRN-ABC",
        }, {"x-road-id": "msg-1", "x-road-request-hash": "hash-1"})

        resp = self.client.post(API, {"documentType": "IDENTITY_CARD", "documentNumber": "1002 3456 74"},
                                content_type="application/json")

        self.assertEqual(resp.status_code, 201)
        url = get.call_args.args[0]
        self.assertEqual(url, "http://ss-mtc:8080/r1/TEST/GOV/1234/DNRN/IdentityCard/v1/identity-cards/1002345674/validity")
        self.assertEqual(get.call_args.kwargs["headers"]["X-Road-Client"], "TEST/GOV/4321/DNTT")
        data = resp.json()
        self.assertEqual(data["outcome"], "VALID")
        self.assertEqual(data["xroad"]["messageId"], "msg-1")
        self.assertEqual(data["xroad"]["service"], "TEST/GOV/1234/DNRN/IdentityCard")
        self.assertEqual(DocumentCheck.objects.count(), 1)

    @mock.patch("checks.xroad.requests.get")
    def test_passport_uses_its_own_service(self, get):
        get.return_value = fake_response(200, {"valid": False, "status": "EXPIRED", "expiryDate": "2026-01-15"},
                                         {"x-road-id": "msg-2"})
        resp = self.client.post(API, {"documentType": "PASSPORT", "documentNumber": "p1000033"},
                                content_type="application/json")
        self.assertEqual(resp.status_code, 201)
        self.assertEqual(get.call_args.args[0],
                         "http://ss-mtc:8080/r1/TEST/GOV/1234/DNRN/Passport/v1/passports/P1000033/validity")
        self.assertEqual(resp.json()["documentLabel"], "Passport")

    @mock.patch("checks.xroad.requests.get")
    def test_criminal_record_certificate(self, get):
        get.return_value = fake_response(200, {"valid": False, "status": "REVOKED", "validUntil": "2026-11-12",
                                               "reason": "Issued in error"})
        resp = self.client.post(API, {"documentType": "CRIMINAL_RECORD", "documentNumber": "RC-2026-000295"},
                                content_type="application/json")
        self.assertEqual(get.call_args.args[0], "http://ss-mtc:8080/r1/TEST/GOV/1234/DNRN/CriminalRecord"
                                                "/v1/criminal-record-certificates/RC-2026-000295/verification")
        self.assertEqual(resp.json()["outcome"], "REVOKED")
        self.assertEqual(resp.json()["expiryDate"], "2026-11-12")

    @mock.patch("checks.xroad.requests.get")
    def test_access_denied_names_the_service(self, get):
        get.return_value = fake_response(403, {
            "type": "Server.ServerProxy.AccessDenied", "message": "Request is not allowed",
        }, {"x-road-error": "Server.ServerProxy.AccessDenied"})

        resp = self.client.post(API, {"documentType": "PASSPORT", "documentNumber": "P1000017"},
                                content_type="application/json")

        self.assertEqual(resp.status_code, 502)
        self.assertEqual(resp.json()["outcome"], "XROAD_ERROR")
        self.assertIn("Passport service", resp.json()["xroad"]["hint"])

    @mock.patch("checks.xroad.requests.get", side_effect=requests.ConnectionError("down"))
    def test_network_error(self, get):
        resp = self.client.post(API, {"documentNumber": "1002345674"}, content_type="application/json")
        self.assertEqual(resp.json()["outcome"], "NETWORK_ERROR")

    def test_rejects_numbers_that_would_change_the_path(self):
        for doc_type, number in (("IDENTITY_CARD", "../../admin"), ("PASSPORT", "P10/0017"),
                                 ("CRIMINAL_RECORD", "RC-2026-0004?x"), ("IDENTITY_CARD", "P1000017")):
            resp = self.client.post(API, {"documentType": doc_type, "documentNumber": number},
                                    content_type="application/json")
            self.assertEqual(resp.status_code, 400, number)

    @mock.patch("checks.xroad.requests.get")
    def test_form_post_redirects_to_result(self, get):
        get.return_value = fake_response(200, {"valid": False, "status": "EXPIRED", "expiryDate": "2025-03-31"})
        resp = self.client.post("/", {"document_type": "IDENTITY_CARD", "document_number": "1004567895"})
        self.assertEqual(resp.status_code, 302)
        page = self.client.get(resp["Location"])
        self.assertContains(page, "Identity card is not valid")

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
        for url in ("/", "/?type=PASSPORT", "/history", "/api"):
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
