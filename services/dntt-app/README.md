# DNTT App (Django REST framework)

The information system of **DNTT** (Direcção Nacional dos Transportes Terrestres, Ministry of Transport and Communications) in the workshop: the **service consumer**. Before a driver's license is issued or renewed, an officer checks the applicant's documents: DNTT asks DNRN over X-Road whether an identity card, a passport or a criminal record certificate is valid. Each document type is a separate X-Road service provided by DNRN; [`checks/dnrn_services.py`](checks/dnrn_services.py) lists the service codes and paths DNTT calls. DNRN grants access per document.

Open it at <http://localhost:8100>.

| Page | Shows |
| --- | --- |
| Validate a document (`/`) | The document type, the form, a live view of the message traveling DNTT app → `ss-mtc` → `ss-moj` → DNRN app and back, and DNRN's answer. Below it the nine steps of the exchange: click one to see its message. For a failed exchange, where it stopped and how to fix it. |
| History (`/history`) | The last 50 checks, stored in SQLite (volume `dntt-data`). |
| API (`/api`) | The API base URL, every endpoint, and the source code of the app. |

## How It Calls X-Road

DNTT sends a plain HTTP request to its own Security Server and names itself in a header ([`checks/xroad.py`](checks/xroad.py)):

```http
POST http://ss-mtc:8080/r1/TEST/GOV/1234/DNRN/IdentityCard/v2/identity-cards/validity
X-Road-Client: TEST/GOV/4321/DNTT
Content-Type: application/json; charset=utf-8
X-DNTT-Sent-At: 1796388537367

{"cardNumber": "1002345674", "holder": {"fullName": "Maria Exemplo da Costa", "dateOfBirth": "1990-04-12"}}
```

| Document | X-Road service | Path |
| --- | --- | --- |
| Identity card | `TEST/GOV/1234/DNRN/IdentityCard` | `/v2/identity-cards/validity` |
| Passport | `TEST/GOV/1234/DNRN/Passport` | `/v2/passports/validity` |
| Criminal record certificate | `TEST/GOV/1234/DNRN/CriminalRecord` | `/v2/criminal-record-certificates/verification` |

The applicant's full name and date of birth are required: a number alone would also be accepted from somebody who presents another person's document. The app stores them with the check, as the record of what was asked.

`X-DNTT-Sent-At` is not part of X-Road. X-Road passes ordinary headers through unchanged, and the DNRN live view uses this one to play the request in step with this app.

Settings come from environment variables set in `compose.yaml`: `XROAD_SECURITY_SERVER`, `XROAD_CLIENT`, `XROAD_PROVIDER`.

## Proof That the Request Went Through X-Road

After each check, the page reads what each server recorded about the same X-Road message ID ([`checks/trace.py`](checks/trace.py)):

| Source | Record | Read with |
| --- | --- | --- |
| `ss-mtc` | Operational monitoring record, type `Client` | X-Road metaservice `getSecurityServerOperationalData`, sent by DNTT through `ss-mtc` |
| `ss-moj` | Operational monitoring record, type `Producer` | The same metaservice, for `ss-moj` |
| DNRN app | Access log entry | `http://dnrn-app:8080/debug/requests` |

Their timestamps fill the step list under the diagram, and clicking a step shows the record itself. The Security Servers write their records a few seconds after the exchange, so the page asks again until all of them have reported (`GET /api/v1/document-checks/{id}/trace/`).

## REST API

Base URL: `http://localhost:8100/api/v1/`. `GET /api/v1/` lists the endpoints as JSON.

The API is open (no authentication) because it is a local demo listening on `127.0.0.1` only. A real deployment must add authentication.

```bash
# Validate a document now (201, or 502 if the X-Road exchange failed).
# documentType: IDENTITY_CARD (default), PASSPORT or CRIMINAL_RECORD
curl -X POST http://localhost:8100/api/v1/document-checks/ \
     -H 'Content-Type: application/json' \
     -d '{"documentType": "IDENTITY_CARD", "documentNumber": "1002345674", "fullName": "Maria Exemplo da Costa", "dateOfBirth": "1990-04-12"}'

# Earlier checks, newest first
curl http://localhost:8100/api/v1/document-checks/
curl http://localhost:8100/api/v1/document-checks/1/
```

## Development

```bash
docker compose build dntt-app
docker run --rm -e DNTT_DATA_DIR=/tmp xroad-workshop/dntt-app:1.0 python manage.py test checks
```
