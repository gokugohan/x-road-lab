# DNRN App (Node.js)

The information system of **DNRN** (Direcção Nacional dos Registos e Notariado, Ministry of Justice) in the workshop: the **service provider**. It answers other institutions' questions about documents DNRN issued, and returns only the status of a document, never the holder's personal data. All data is fictional.

| Listener | Address | Who uses it |
| --- | --- | --- |
| REST API | `http://dnrn-app:8080/api` (Docker network only) | `ss-moj`, on behalf of X-Road consumers |
| Landing page | <http://localhost:8200> | People: **Live** view of each request as it is received, processed and returned; **API** endpoints and source code (`/ui/source`, a fixed list of files); **Test data** |

The API port is not published on the host, so consumers can only reach DNRN through X-Road. `GET /api/v1/` lists the endpoints as JSON, on the API and at <http://localhost:8200/api/v1/>.

From the host, call a service through the consumer Security Server `ss-mtc`:

```bash
curl -H 'X-Road-Client: TEST/GOV/4321/DNTT' \
     'http://localhost:2080/r1/TEST/GOV/1234/DNRN/IdentityCard/v1/identity-cards/1002345674/validity'
```

## Services

Each service is a separate X-Road REST service on the subsystem `TEST:GOV:1234:DNRN`, with its own OpenAPI description and access rights.

| X-Road service code | Endpoint | OpenAPI URL (for ss-moj) |
| --- | --- | --- |
| `IdentityCard` | `GET /v1/identity-cards/{cardNumber}/validity` | `http://dnrn-app:8080/openapi/identity-card.yaml` |
| `Passport` | `GET /v1/passports/{passportNumber}/validity` | `http://dnrn-app:8080/openapi/passport.yaml` |
| `CriminalRecord` | `GET /v1/criminal-record-certificates/{certificateNumber}/verification` | `http://dnrn-app:8080/openapi/criminal-record.yaml` |

`http://dnrn-app:8080/openapi.yaml` also serves the identity card description.

## Live View

The **Live** page receives every API request as it happens, with Server-Sent Events from `GET /ui/events`. For each request it shows:

1. **Received**: the X-Road client, service, path and message ID that `ss-moj` passed on.
2. **Processed**: each rule the register applied, for example format, check digit, register lookup, cancellation and expiry.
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
