"""The DNRN services that DNTT calls (DNTT is the consumer, not the provider).

DNRN provides these services on its subsystem TEST:GOV:1234:DNRN and
publishes them on ss-moj. DNTT keeps only what a client needs to call them:

  service_code   X-Road service to put in the request URL (see xroad.py)
  path           REST path of the service, as in DNRN's OpenAPI description
  number_field   name of the document number in the JSON request
  pattern        input check before sending; whether the number is correct
                 (format, check digit) is for DNRN to decide
  label, ...     labels and test data (API page, license page)
  samples        fictional test requests from DNRN's test data, for the form

A number alone proves nothing about the person at the counter, so DNTT also
sends the applicant's full name and date of birth. DNRN answers whether they
belong to the holder of the document.

Each document is a separate service, so DNRN grants access per document:
ss-moj refuses a service DNTT has no access right to.
"""

# Fictional people of DNRN's test data: name, date of birth.
MARIA = ("Maria Exemplo da Costa", "1990-04-12")
JOAO = ("João Exemplo Soares", "1985-09-30")
ANA = ("Ana Exemplo Pereira", "1978-01-22")
JOSE = ("José Exemplo Martins", "1995-07-03")


def sample(number, person, note):
    return {"number": number, "full_name": person[0], "birth_date": person[1], "note": note}


DNRN_SERVICES = {
    "IDENTITY_CARD": {
        "label": "Identity card",
        "number_label": "Identity card number",
        "service_code": "IdentityCard",
        "path": "v2/identity-cards/validity",
        "number_field": "cardNumber",
        "pattern": r"^[0-9]{6,20}$",
        "placeholder": "1002345674",
        "help": "10 digits; the last one is a check digit.",
        "samples": [sample("1002345674", MARIA, "valid"), sample("1002345674", JOAO, "wrong person"),
                    sample("1004567895", ANA, "expired"), sample("1005678915", JOSE, "canceled"),
                    sample("1007891235", MARIA, "not registered")],
    },
    "PASSPORT": {
        "label": "Passport",
        "number_label": "Passport number",
        "service_code": "Passport",
        "path": "v2/passports/validity",
        "number_field": "passportNumber",
        "pattern": r"^[A-Za-z0-9]{4,20}$",
        "placeholder": "P1000017",
        "help": "One letter and 7 digits.",
        "samples": [sample("P1000017", MARIA, "valid"), sample("P1000017", JOAO, "wrong person"),
                    sample("P1000033", ANA, "expired"), sample("P1000041", JOSE, "canceled"),
                    sample("P9999999", MARIA, "not registered")],
    },
    "CRIMINAL_RECORD": {
        "label": "Criminal record certificate",
        "number_label": "Certificate number",
        "service_code": "CriminalRecord",
        "path": "v2/criminal-record-certificates/verification",
        "number_field": "certificateNumber",
        "pattern": r"^[A-Za-z0-9-]{4,30}$",
        "placeholder": "RC-2026-000412",
        "help": "RC-YYYY-NNNNNN.",
        "samples": [sample("RC-2026-000412", MARIA, "valid"), sample("RC-2026-000412", JOAO, "wrong person"),
                    sample("RC-2026-000388", JOAO, "has a record"), sample("RC-2026-000127", ANA, "expired"),
                    sample("RC-2026-000295", JOSE, "revoked")],
    },
}

DEFAULT_TYPE = "IDENTITY_CARD"
CHOICES = [(key, doc["label"]) for key, doc in DNRN_SERVICES.items()]
