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
    {"method": "GET", "path": "/health", "summary": "Liveness check."},
]
