# Example Requests

These requests show the workshop scenario: **DNTT** (`TEST:GOV:4321:DNTT`) asks **DNRN** (`TEST:GOV:1234:DNRN`) over X-Road whether a document is valid and belongs to the person who presented it. Every request goes to DNTT's own Security Server `ss-mtc`, never to the DNRN app directly.

Send them from the repository root with [`scripts/send-request.sh`](../scripts/send-request.sh), which runs curl in a container on the workshop network, so `ss-mtc:8080` can be reached by name. Add `-i` to see the response headers. From the host without the script, use plain `curl` and `http://localhost:2080` in place of `http://ss-mtc:8080`.

Every request has the same form:

```text
http://ss-mtc:8080/r1/TEST/GOV/1234/DNRN/{service code}/{path of the service}
X-Road-Client: TEST/GOV/4321/DNTT
```

The validation requests are `POST`s: the document number and the holder's full name and date of birth go in a JSON body, not in the URL, because the Security Servers write the URL path to their monitoring records.

## 1. Find the Services

### List DNRN's services

The X-Road metaservice `listMethods` lists every REST service of a subsystem and its endpoints:

```bash
scripts/send-request.sh -H 'X-Road-Client: TEST/GOV/4321/DNTT' -H 'Accept: application/json' \
  'http://ss-mtc:8080/r1/TEST/GOV/1234/DNRN/listMethods'
```

The response lists `IdentityCard`, `Passport` and `CriminalRecord`, for example:

```json
{
  "service": [
    {
      "xroad_instance": "TEST",
      "member_class": "GOV",
      "member_code": "1234",
      "subsystem_code": "DNRN",
      "service_code": "IdentityCard",
      "service_type": "OPENAPI",
      "object_type": "SERVICE",
      "endpoint_list": [
        { "method": "POST", "path": "/v2/identity-cards/validity" }
      ]
    }
  ]
}
```

### List the services DNTT may call

`allowedMethods` has the same format but lists only the services DNRN has granted to DNTT. With the setup of the [Configuration Guide](configuration-guide.md), that is `IdentityCard` only.

```bash
scripts/send-request.sh -H 'X-Road-Client: TEST/GOV/4321/DNTT' -H 'Accept: application/json' \
  'http://ss-mtc:8080/r1/TEST/GOV/1234/DNRN/allowedMethods'
```

### Get the OpenAPI description of a service

```bash
scripts/send-request.sh -H 'X-Road-Client: TEST/GOV/4321/DNTT' \
  'http://ss-mtc:8080/r1/TEST/GOV/1234/DNRN/getOpenAPI?serviceCode=IdentityCard'
```

The response is the OpenAPI 3 description (YAML) that DNRN registered on `ss-moj`. A developer of a consumer system can generate client code from it.

## 2. Validate Documents

### Identity card

```bash
scripts/send-request.sh -i -H 'X-Road-Client: TEST/GOV/4321/DNTT' -H 'X-Road-UserId: officer-17' \
  -H 'Content-Type: application/json' \
  -d '{"cardNumber": "1002345674", "holder": {"fullName": "Maria Exemplo da Costa", "dateOfBirth": "1990-04-12"}}' \
  'http://ss-mtc:8080/r1/TEST/GOV/1234/DNRN/IdentityCard/v2/identity-cards/validity'
```

```http
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8
x-road-id: TEST-66cf1386-b8bc-4634-af77-29cac0fb4deb
x-road-client: TEST/GOV/4321/DNTT
x-road-service: TEST/GOV/1234/DNRN/IdentityCard
x-road-request-id: 94e1941e-2f7c-4d10-9b4a-7de7520c9fa0
x-road-request-hash: cef8yVzSdf9gPXXiOpMomshOOL6bbPFyILHqRbo2zHuEfQuNBa6qRJ1goxD7ojlPVSJvaWXcExTHcuGb9UOHDw==

{
  "cardNumber": "1002345674",
  "documentType": "BILHETE_DE_IDENTIDADE",
  "valid": true,
  "status": "VALID",
  "statusDescription": "The identity card is valid.",
  "holderMatches": true,
  "expiryDate": "2030-06-30",
  "issuer": "DNRN - Direcção Nacional dos Registos e Notariado",
  "checkedAt": "2026-12-04T13:41:08Z",
  "transactionId": "DNRN-6478E7DC7AF4"
}
```

The `x-road-*` headers come from the Security Servers: `x-road-id` is the message ID that `ss-mtc` and `ss-moj` log, and `x-road-request-hash` proves which signed request this response answers. `transactionId` is DNRN's own reference.

With the same card number and another person, for example `João Exemplo Soares`, born `1985-09-30`, the answer is:

```json
{
  "cardNumber": "1002345674",
  "documentType": "BILHETE_DE_IDENTIDADE",
  "valid": false,
  "status": "HOLDER_MISMATCH",
  "statusDescription": "The name or date of birth does not match the holder of this document.",
  "holderMatches": false,
  "expiryDate": null,
  "issuer": "DNRN - Direcção Nacional dos Registos e Notariado",
  "checkedAt": "2026-12-15T19:35:59Z",
  "transactionId": "DNRN-0B8FB3131723"
}
```

DNRN does not say which field is wrong and returns nothing else about the document. A request without the holder gets HTTP 400.

The DNRN app lists all test data, with the holders and the expected answers, at <http://localhost:8200>.

### Passport

```bash
scripts/send-request.sh -i -H 'X-Road-Client: TEST/GOV/4321/DNTT' \
  -H 'Content-Type: application/json' \
  -d '{"passportNumber": "P1000017", "holder": {"fullName": "Maria Exemplo da Costa", "dateOfBirth": "1990-04-12"}}' \
  'http://ss-mtc:8080/r1/TEST/GOV/1234/DNRN/Passport/v2/passports/validity'
```

Until DNRN grants `Passport` to DNTT ([Configuration Guide, 6.3](configuration-guide.md#63-see-access-control-per-service)), `ss-moj` refuses the request and the DNRN app never sees it:

```http
HTTP/1.1 500 Server Error
X-Road-Error: server.serverproxy.access_denied
Content-Type: application/json

{
  "type": "server.serverproxy.access_denied",
  "message": "Request is not allowed: SERVICE:TEST/GOV/1234/DNRN/Passport",
  "detail": "e14e3265-e183-47b3-85a4-02ee3627e2c4"
}
```

After access is granted, the answer has `status`, `valid`, `passportType` and `expiryDate`. The other test passports and their holders are on the **Test data** page of the DNRN app.

### Criminal record certificate

```bash
scripts/send-request.sh -i -H 'X-Road-Client: TEST/GOV/4321/DNTT' \
  -H 'Content-Type: application/json' \
  -d '{"certificateNumber": "RC-2026-000412", "holder": {"fullName": "Maria Exemplo da Costa", "dateOfBirth": "1990-04-12"}}' \
  'http://ss-mtc:8080/r1/TEST/GOV/1234/DNRN/CriminalRecord/v2/criminal-record-certificates/verification'
```

Refused with `access_denied` until `CriminalRecord` is granted, like the passport. After that, the answer has `status`, `valid`, `validUntil` and `content` (what the certificate states). With a wrong person, `content` is empty: nobody can look up another person's record with a number alone.

## 3. Errors from X-Road

X-Road reports its own errors with HTTP 500, the `X-Road-Error` header and a JSON body. The DNRN app is not involved in any of these.

| Request | `X-Road-Error` |
| --- | --- |
| A service DNTT has no access right to | `server.serverproxy.access_denied` |
| A service DNRN does not have, e.g. `.../DNRN/DriverLicense/...` | `server.serverproxy.unknown_service` |
| No `X-Road-Client` header | `server.clientproxy.invalid_client_identifier` |

For example, without the client header:

```bash
scripts/send-request.sh \
  -H 'Content-Type: application/json' \
  -d '{"cardNumber": "1002345674", "holder": {"fullName": "Maria Exemplo da Costa", "dateOfBirth": "1990-04-12"}}' \
  'http://ss-mtc:8080/r1/TEST/GOV/1234/DNRN/IdentityCard/v2/identity-cards/validity'
```

```json
{
  "type": "server.clientproxy.invalid_client_identifier",
  "message": "The client identifier is missing",
  "detail": "c46fb2f8-5ae9-46f9-9884-cea433bbd35a"
}
```

## 4. Through the DNTT App

The DNTT app sends the same X-Road requests for its users and keeps the results. Its own API (not X-Road) is at <http://localhost:8100/api>:

```bash
curl -X POST http://localhost:8100/api/v1/document-checks/ \
  -H 'Content-Type: application/json' \
  -d '{"documentType": "IDENTITY_CARD", "documentNumber": "1002345674", "fullName": "Maria Exemplo da Costa", "dateOfBirth": "1990-04-12"}'
```

`documentType` is `IDENTITY_CARD`, `PASSPORT` or `CRIMINAL_RECORD`. The response contains the outcome, the X-Road request and response headers, and DNRN's answer.
