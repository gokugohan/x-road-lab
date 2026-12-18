# Registry App (Node.js): SERVE and Tax Authority

Simulates two service providers of the company transport license scenario. One image runs twice, chosen with `INSTITUTION`. All data is fictional and nothing is connected to the real institutions.

| | SERVE | Tax Authority |
| --- | --- | --- |
| Container, `INSTITUTION` | `serve-app`, `serve` | `tax-app`, `tax` |
| X-Road subsystem | `TEST:GOV:3001:SERVE` | `TEST:GOV:3002:TaxAuthority` |
| Service code | `business-registration` | `tax-clearance` |
| Endpoint | `POST /v1/business-registrations/verification` | `POST /v1/tax-clearances/verification` |
| OpenAPI URL (for `ss-moj`) | `http://serve-app:8080/openapi/business-registration.yaml` | `http://tax-app:8080/openapi/tax-clearance.yaml` |

The API ports are not published on the host, so consumers reach the services only through X-Road. Both follow the portal's API specification, and require the header `X-Road-UserId`.

There is no page of their own: the answers appear in the DNTT app's license page, the test data is the buttons on that page (see [Company Transport License](../../docs/transport-license.md)), and the requests received (names masked) are kept at `GET /debug/requests` on the internal network for DNTT's trace.

To connect the two institutions to X-Road, follow [Company Transport License](../../docs/transport-license.md). Tests: `npm test`.
