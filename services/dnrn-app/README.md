# DNRN App (Node.js)

The information system of **DNRN** (Direcção Nacional dos Registos e Notariado, Ministry of Justice) in the demonstration: the **service provider**. It answers other institutions' questions about documents DNRN issued, and returns only the status of a document, never the holder's personal data. The consumer sends the document number with the holder's full name and date of birth, and DNRN answers whether they belong together. All data is fictional.

| Listener | Address | Who uses it |
| --- | --- | --- |
| REST API | `http://dnrn-app:8080/api` (Docker network only) | `ss-moj`, on behalf of X-Road consumers |
| Landing page | <http://localhost:8200> | People: **Live** view of each request as it is received, processed and returned; **API specification**: the OpenAPI 3 description of each service, as documentation and as the YAML file, with snippets for a consumer application; **Test data** |

The API port is not published on the host, so consumers can only reach DNRN through X-Road. `GET /api/v1/` lists the endpoints as JSON, on the API and at <http://localhost:8200/api/v1/>.

From the host, call a service through the consumer Security Server `ss-mtc`:

```bash
curl -H 'X-Road-Client: TEST/GOV/4321/DNTT' \
     -H 'Content-Type: application/json' \
     -d '{"cardNumber": "1002345674", "holder": {"fullName": "Maria Exemplo da Costa", "dateOfBirth": "1990-04-12"}}' \
     'http://localhost:2080/r1/TEST/GOV/1234/DNRN/IdentityCard/v2/identity-cards/validity'
```

## Services

Each service is a separate X-Road REST service on the subsystem `TEST:GOV:1234:DNRN`, with its own OpenAPI description and access rights.

| X-Road service code | Endpoint | OpenAPI URL (for ss-moj) |
| --- | --- | --- |
| `IdentityCard` | `POST /v2/identity-cards/validity` | `http://dnrn-app:8080/openapi/identity-card.yaml` |
| `Passport` | `POST /v2/passports/validity` | `http://dnrn-app:8080/openapi/passport.yaml` |
| `CriminalRecord` | `POST /v2/criminal-record-certificates/verification` | `http://dnrn-app:8080/openapi/criminal-record.yaml` |

`http://dnrn-app:8080/openapi.yaml` also serves the identity card description.

### API Specification

The files in `openapi/` follow OpenAPI 3.0.3, which X-Road accepts (3.0.x, or exactly 3.1.0), and the rules on the portal's **API specification** page. `ss-moj` reads them, and the landing page draws the documentation from the same files (<http://localhost:8200/#api>), so the two cannot differ. `npm test` checks that the services answer what the files say.

Errors of DNRN are Problem Details (RFC 9457, `application/problem+json`). Errors of X-Road have the header `X-Road-Error`.

### Checking the Holder

```json
{"passportNumber": "P1000017", "holder": {"fullName": "Maria Exemplo da Costa", "dateOfBirth": "1990-04-12"}}
```

- The full name is compared without case, accents, punctuation and extra spaces; every word must be there, in the same order. The date of birth must be equal.
- If one of them differs, the status is `HOLDER_MISMATCH`. The answer does not say which one, and has no dates, type, reason or content of the document.
- The request log, and so the **Live** page, shows the document number but masks the name and the date of birth.
- A real service should also limit how many mismatches one consumer may cause, and alert on them. The demo does not.

Version 1 took only a number in the URL. It was removed, because it confirmed a document without checking who presented it.

## Live View

The **Live** page receives every API request as it happens, with Server-Sent Events from `GET /ui/events`. For each request it shows:

1. **Received**: the X-Road client, service, path and message ID that `ss-moj` passed on.
2. **Processed**: each rule the register applied, for example format, check digit, register lookup, holder, cancellation and expiry.
3. **Returned**: the result, the JSON answer and the time DNRN took.

Requests that X-Road refuses (for example, without access rights) never reach the DNRN app, so they don't appear.

The test numbers and their expected results are listed on the landing page under **Test data**.

The Live view follows the timeline of the DNTT app, so the packet reaches DNRN on both screens at the same moment. A request from X-Road is played when the DNTT animation leaves `ss-moj`. The DNTT app sends the header `X-DNTT-Sent-At`, which X-Road passes through unchanged, so the delivery time through X-Road (`deliveryMs`) is known exactly. Without it, 150 ms is assumed.

## Adding a Service

To add a service, for example birth certificates:

1. Copy `src/services/passport.js` to `src/services/birth-certificate.js` and change the code, path and rules.
2. Add its data in `data/` and its OpenAPI description in `openapi/`.
3. List the module in `src/services/index.js`.
4. Rebuild: `docker compose up -d --build dnrn-app`.
5. On `ss-moj`, add the service to `DNRN` with **Add REST** → **OpenAPI 3 Description** and grant access to the consumers that need it.

## Development

```bash
docker run --rm -v "$PWD":/app -w /app node:22-alpine sh -c "npm ci && npm test"
```
