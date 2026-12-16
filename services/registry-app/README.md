# Registry App (Node.js): SERVE and Tax Authority

Simulates two service providers of the company transport license scenario. One image runs twice, chosen with `INSTITUTION`. All data is fictional and nothing is connected to the real institutions.

| | SERVE | Tax Authority |
| --- | --- | --- |
| Container, `INSTITUTION` | `serve-app`, `serve` | `tax-app`, `tax` |
| X-Road subsystem | `TEST:GOV:3001:SERVE` | `TEST:GOV:3002:TaxAuthority` |
| Service code | `business-registration` | `tax-clearance` |
| Endpoint | `POST /v1/business-registrations/verification` | `POST /v1/tax-clearances/verification` |
| OpenAPI URL (for `ss-moj`) | `http://serve-app:8080/openapi/business-registration.yaml` | `http://tax-app:8080/openapi/tax-clearance.yaml` |
| Page | <http://localhost:8400> | <http://localhost:8500> |

The API ports are not published on the host, so consumers reach the services only through X-Road. Both follow the portal's API specification, and require the header `X-Road-UserId`.

The page shows the API specification, the requests received (names masked) and the test data. Its style and specification page come from `services/dnrn-app/public/assets`.

To connect the two institutions to X-Road, follow [Company Transport License](../../docs/transport-license.md). Tests: `npm test`.
