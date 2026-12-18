"""The DNTT REST API endpoints, listed on the API page and at GET /api/v1/."""

ENDPOINTS = [
    {"method": "GET", "path": "/api/v1/", "summary": "List the API endpoints (this list)."},
    {"method": "POST", "path": "/api/v1/document-checks/",
     "summary": "Validate a document and its holder with DNRN over X-Road and store the result. "
                "documentType: IDENTITY_CARD, PASSPORT or CRIMINAL_RECORD.",
     "body": '{"documentType": "PASSPORT", "documentNumber": "P1000017", '
             '"fullName": "Maria Exemplo da Costa", "dateOfBirth": "1990-04-12"}'},
    {"method": "GET", "path": "/api/v1/document-checks/", "summary": "List earlier checks, newest first."},
    {"method": "GET", "path": "/api/v1/document-checks/{id}/", "summary": "Get one check."},
    {"method": "GET", "path": "/api/v1/document-checks/{id}/trace/",
     "summary": "What ss-mtc, ss-moj and DNRN recorded about the check (X-Road operational data)."},
    {"method": "POST", "path": "/api/v1/license-checks/",
     "summary": "Company transport license: ask SERVE, the Tax Authority and DNRN over X-Road and store the decision.",
     "body": '{"tin": "1000011", "representative": {"fullName": "Maria Exemplo da Costa", '
             '"dateOfBirth": "1990-04-12"}, "cardNumber": "1002345674"}'},
    {"method": "GET", "path": "/api/v1/license-checks/", "summary": "List earlier applications, newest first."},
    {"method": "GET", "path": "/api/v1/license-checks/{id}/", "summary": "Get one application."},
    {"method": "GET", "path": "/api/v1/license-checks/{id}/trace/",
     "summary": "What ss-mtc, ss-moj and each institution recorded about the three messages."},
    {"method": "GET", "path": "/api/v1/license-checks/{id}/wire/",
     "summary": "The bytes on the network, readable and encrypted. Demo only, kept for 10 minutes."},
    {"method": "GET", "path": "/api/v1/security-server-log/",
     "summary": "Security Server log: the operational records of ss-mtc for DNTT, read through X-Road. "
                "?minutes=60 (at most 1440)."},
    {"method": "GET", "path": "/health", "summary": "Liveness check."},
]
