"""The DNRN services that DNTT calls (DNTT is the consumer, not the provider).

DNRN provides these services on its subsystem TEST:GOV:1234:DNRN and
publishes them on ss-moj. DNTT keeps only what a client needs to call them:

  service_code   X-Road service to put in the request URL (see xroad.py)
  path           REST path of the service, as in DNRN's OpenAPI description
  pattern        input check before sending, so the number cannot change the
                 path; whether the number is correct (format, check digit)
                 is for DNRN to decide
  label, ...     text of the Validate page
  samples        fictional test numbers from DNRN's test data, for the form

Each document is a separate service, so DNRN grants access per document:
ss-moj refuses a service DNTT has no access right to.
"""

DNRN_SERVICES = {
    "IDENTITY_CARD": {
        "label": "Identity card",
        "number_label": "Identity card number",
        "service_code": "IdentityCard",
        "path": "v1/identity-cards/{number}/validity",
        "pattern": r"^[0-9]{6,20}$",
        "placeholder": "1002345674",
        "help": "10 digits; the last one is a check digit.",
        "samples": ["1002345674", "1004567895", "1005678915", "1007891235", "1002345675"],
    },
    "PASSPORT": {
        "label": "Passport",
        "number_label": "Passport number",
        "service_code": "Passport",
        "path": "v1/passports/{number}/validity",
        "pattern": r"^[A-Za-z0-9]{4,20}$",
        "placeholder": "P1000017",
        "help": "One letter and 7 digits.",
        "samples": ["P1000017", "D2000018", "P1000033", "P1000041", "P9999999"],
    },
    "CRIMINAL_RECORD": {
        "label": "Criminal record certificate",
        "number_label": "Certificate number",
        "service_code": "CriminalRecord",
        "path": "v1/criminal-record-certificates/{number}/verification",
        "pattern": r"^[A-Za-z0-9-]{4,30}$",
        "placeholder": "RC-2026-000412",
        "help": "RC-YYYY-NNNNNN.",
        "samples": ["RC-2026-000412", "RC-2026-000388", "RC-2026-000127", "RC-2026-000295", "RC-2026-999999"],
    },
}

DEFAULT_TYPE = "IDENTITY_CARD"
CHOICES = [(key, doc["label"]) for key, doc in DNRN_SERVICES.items()]
