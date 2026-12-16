# Service Development Guidelines for X-Road

These guidelines help an organization build REST and SOAP services, and client systems, that work in an X-Road ecosystem. They follow the X-Road message protocols and use the DNTT and DNRN apps of this workshop as examples. Agree on them across organizations, so every provider publishes services the same way and every consumer can call them without special cases.

The rules every REST API must follow are on the portal page **API specification** (<http://localhost:8300/#specification>). Where this document gives background, that page decides.

For the protocols themselves, see the [X-Road documentation](https://docs.x-road.global/): the *Message Protocol for REST* and the *Message Protocol v4.0* (SOAP).

## 1. Principles

- **An information system talks only to its own Security Server.** A consumer never calls the provider's system directly. DNTT calls `ss-mtc`; only `ss-moj` calls the DNRN app.
- **X-Road identifies the caller.** The provider authorizes requests by the X-Road client ID and the access rights on its Security Server, not by passwords or API keys shared between organizations.
- **One service, one purpose.** Grant access per service. DNRN offers `IdentityCard`, `Passport` and `CriminalRecord` as separate services, so DNTT can be allowed one and refused another.
- **Return only what the client needs.** DNRN answers whether a document is valid and until when; it does not send the holder's personal data.
- **Describe every service in a machine-readable form:** OpenAPI 3 for REST, WSDL for SOAP. The description is the contract between the two organizations.
- **Stay stateless.** Each request carries everything the service needs. Do not rely on cookies or server sessions.

## 2. Identifiers and Naming

Every system in X-Road is a **subsystem** of a registered member, and every service belongs to a subsystem:

| Identifier | Format | Example |
| --- | --- | --- |
| Member | `INSTANCE/CLASS/CODE` | `TEST/GOV/1234` (MOJ) |
| Subsystem (client or provider) | `INSTANCE/CLASS/CODE/SUBSYSTEM` | `TEST/GOV/4321/DNTT` |
| Service | `INSTANCE/CLASS/CODE/SUBSYSTEM/SERVICE` | `TEST/GOV/1234/DNRN/Passport` |

Naming rules to agree on:

- **Subsystem codes** name the system, not the server: `DNRN`, not `ss-moj` or `app01`.
- **Service codes** are short nouns in lowercase with hyphens: `land-titles`. The DNRN services of this demonstration are older than this rule and keep `IdentityCard`, `Passport` and `CriminalRecord`.
- **Never hard-code the instance or member code** in a client. They differ between test and production (`TEST` here). Read them from configuration, as the DNTT app does with `XROAD_PROVIDER`.

## 3. REST Services

### 3.1 How a call looks

The consumer sends an ordinary HTTP request to its own Security Server. The service ID goes in the URL and the client ID in a header:

```http
POST http://ss-mtc:8080/r1/TEST/GOV/1234/DNRN/Passport/v2/passports/validity
X-Road-Client: TEST/GOV/4321/DNTT
Content-Type: application/json
Accept: application/json

{"passportNumber": "P1000017",
 "holder": {"fullName": "Maria Exemplo da Costa", "dateOfBirth": "1990-04-12"}}
```

- `/r1/` is the version of the X-Road REST protocol.
- Everything after the service code is the provider's own path, passed through unchanged.

The provider's system receives the request from its Security Server with the path after the service code and these headers added:

| Header | Meaning |
| --- | --- |
| `X-Road-Client` | Who is calling, e.g. `TEST/GOV/4321/DNTT` |
| `X-Road-Service` | The service called |
| `X-Road-Id` | Unique message ID, the same in both Security Servers' logs |
| `X-Road-Request-Hash` | Hash of the signed request (also in the response) |
| `X-Road-UserId` | The end user, if the client sent it |
| `X-Road-Issue` | A case or issue number, if the client sent it |

Other headers pass through unchanged; the workshop's `X-DNTT-Sent-At` header shows this.

### 3.2 Design rules

- **Version in the path:** `/v2/passports/validity`. Raise the version for incompatible changes and keep the old one until all clients have moved. Retire it at once if it is unsafe: version 1 of the DNRN services accepted a number without the person, so it was removed.
- **Resources and methods:** nouns in the path, HTTP methods for the action (`GET` reads, `POST` creates). `GET` must not change data. Use `POST` also for a check that needs personal data in the body.
- **JSON in UTF-8** with `Content-Type: application/json`. Field names in camelCase (`expiryDate`, `transactionId`).
- **Dates in ISO 8601** (`2031-05-20`, `2026-12-04T10:15:00Z`). Codes in UPPER_SNAKE_CASE (`VALID`, `EXPIRED`, `REVOKED`).
- **Errors** use HTTP status codes and Problem Details (RFC 9457, `application/problem+json`):

  ```json
  { "type": "urn:dnrn:problem:invalid-request", "title": "Invalid request", "status": 400,
    "detail": "holder.dateOfBirth is required (YYYY-MM-DD)", "instance": "5ea48ae9-15c1-465a-be15-9b6ef2c7ef4a" }
  ```

  `instance` is the X-Road message ID. X-Road's own errors have the header `X-Road-Error`, for example `server.serverproxy.access_denied`, so clients can tell the two apart.
- **Business answers are not errors.** "The passport is expired" is a `200` with `"status": "EXPIRED"`. Use 4xx and 5xx only when the request itself failed.
- **Check the person, not only the number.** "Document P1000017 is valid" says nothing about who presented it. Ask for the holder's full name and date of birth as well, and answer whether they match. Compare names without case, accents and extra spaces.
- **Say nothing more to a wrong person.** Answer that the details do not match, not which one, and leave out every other field of the document. Otherwise the service can be used to look up or guess somebody's data.
- **Do not put personal data in the path or query string.** Paths end up in logs, including the monitoring records of both Security Servers. Use a `POST` body, as the DNRN services do, and mask names and dates of birth in your own logs.
- **Keep responses small.** X-Road signs and logs every message, so large responses cost time and storage. Page long lists.

### 3.3 Description

- Write an **OpenAPI 3** description for each service, like DNRN's [`openapi/passport.yaml`](../services/dnrn-app/openapi/passport.yaml).
- Register the service on the Security Server **from the OpenAPI description**, not as a bare REST URL. The Security Server then knows each endpoint (method and path), so access can be granted per endpoint, and clients can fetch the description through X-Road:

  ```http
  GET http://ss-mtc:8080/r1/TEST/GOV/1234/DNRN/getOpenAPI?serviceCode=Passport
  X-Road-Client: TEST/GOV/4321/DNTT
  ```

- Give each operation an `operationId` and describe every response code, including the errors.

## 4. SOAP Services

### 4.1 How a call looks

The consumer posts a SOAP 1.1 envelope to its own Security Server. The X-Road header elements name the client, the service and the message. The example is a SOAP version of the passport check; the DNRN app itself offers only REST:

```xml
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/"
                  xmlns:xrd="http://x-road.eu/xsd/xroad.xsd"
                  xmlns:id="http://x-road.eu/xsd/identifiers">
  <soapenv:Header>
    <xrd:client id:objectType="SUBSYSTEM">
      <id:xRoadInstance>TEST</id:xRoadInstance><id:memberClass>GOV</id:memberClass>
      <id:memberCode>4321</id:memberCode><id:subsystemCode>DNTT</id:subsystemCode>
    </xrd:client>
    <xrd:service id:objectType="SERVICE">
      <id:xRoadInstance>TEST</id:xRoadInstance><id:memberClass>GOV</id:memberClass>
      <id:memberCode>1234</id:memberCode><id:subsystemCode>DNRN</id:subsystemCode>
      <id:serviceCode>getPassportValidity</id:serviceCode><id:serviceVersion>v2</id:serviceVersion>
    </xrd:service>
    <xrd:id>4f1c2a9e-6d0b-4c2e-9a77-1e5b8f0c3d21</xrd:id>
    <xrd:userId>officer-17</xrd:userId>
    <xrd:protocolVersion>4.0</xrd:protocolVersion>
  </soapenv:Header>
  <soapenv:Body>
    <prod:getPassportValidity xmlns:prod="http://dnrn.test/producer">
      <prod:passportNumber>P1000017</prod:passportNumber>
      <prod:fullName>Maria Exemplo da Costa</prod:fullName>
      <prod:dateOfBirth>1990-04-12</prod:dateOfBirth>
    </prod:getPassportValidity>
  </soapenv:Body>
</soapenv:Envelope>
```

The workshop's [`requests/getRandom.xml`](../requests/getRandom.xml) is a working example against `TestService`.

### 4.2 Design rules

- **Document/literal wrapped style:** the body holds one element named after the operation, and the response one element named after the operation plus `Response`.
- **Copy the X-Road header into the response.** The provider returns the same `client`, `service`, `id`, `userId` and `protocolVersion` elements it received. The Security Server checks this.
- **`protocolVersion` is `4.0`.** A new, unique `xrd:id` for every request (a UUID).
- **Service code** is the operation name (`getPassportValidity`); **service version** goes in `serviceVersion` (`v2`) and in the WSDL.
- **Content type** `text/xml; charset=UTF-8`. Use attachments (multipart, SOAP with Attachments or MTOM) for binary data, not base64 in the body, when files are large.
- **Errors** as a SOAP Fault with a stable `faultcode` and a readable `faultstring`. As in REST, "document expired" is a normal response, not a fault.

### 4.3 Description

- Publish a **WSDL 1.1** for each service with the X-Road header elements declared, the `xrd:version` element on each operation, and the schema of every message.
- Register the service on the Security Server from the WSDL URL. Clients can then fetch it with the metaservice `getWsdl`, and list services with `listMethods` and `allowedMethods`.

## 5. Choosing REST or SOAP

| | REST | SOAP |
| --- | --- | --- |
| New services | Preferred | When the partner requires it |
| Description | OpenAPI 3 | WSDL 1.1 |
| Access rights | Per service, or per endpoint with OpenAPI | Per service (operation) |
| X-Road data in | HTTP headers (`X-Road-Client`, ...) | SOAP header elements |
| Typical clients | Web and mobile back ends, scripts | Existing enterprise systems |

X-Road does not convert between the two: a REST client calls REST services and a SOAP client calls SOAP services. Offer both only if you have clients of both kinds.

## 6. Security and Logging

- **Network:** only the organization's own Security Server can reach the service; block every other address. The DNRN app is reachable only on the Docker network, by `ss-moj`.
- **Between system and Security Server:** use HTTPS with certificates in production and register the system's certificate on the Security Server (connection type HTTPS). The workshop uses HTTP for simplicity.
- **Authorize by X-Road identity:** check `X-Road-Client` (or `xrd:client`) when the service treats clients differently. The Security Server already refused clients without access rights.
- **Pass the end user:** clients send `X-Road-UserId` (`xrd:userId`), so the provider can log who asked, not just which system.
- **Log the message ID:** both sides log `X-Road-Id` (`xrd:id`) with their own transaction ID. An audit can then match a request in the DNTT logs, both Security Servers' message logs and the DNRN logs. DNRN returns its `transactionId` for the same purpose.
- **Do not log secrets or full personal data** in application logs; the Security Server's message log already keeps the signed messages as proof.

## 7. Client Systems

What a consumer such as DNTT needs:

- **Configuration, not code,** for its own Security Server URL, its client ID and the provider's service IDs. They change between environments.
- **The provider's description** (OpenAPI or WSDL), fetched through X-Road with `getOpenAPI` or `getWsdl`, or received from the provider. Generate client code from it where possible.
- **Timeouts** on every call, and a clear message to the user when the exchange fails.
- **Separate handling of X-Road errors and service errors.** REST clients read the `X-Road-Error` header; SOAP clients get a SOAP Fault whose code starts with `Server.` or `Client.`. The REST codes seen in this workshop:

  | Error | Where it comes from | What to do |
  | --- | --- | --- |
  | `server.serverproxy.access_denied` | Provider's Security Server: no access right | Ask the provider to grant the service |
  | `server.serverproxy.unknown_service` | The provider has no such service, or it is disabled | Check the service code and ask the provider |
  | `unknown_host` and other `X-Road-Error` codes | The global configuration or the Security Servers | Check the identifiers and the Security Server status |
  | Network errors to the own Security Server | Own side | Check the Security Server and the network |
  | `4xx`/`5xx` without `X-Road-Error` | The provider's service | Read the error code in the body |

- **No retries for requests that change data** unless the service is idempotent (for example, it accepts a client-chosen request ID).

## 8. Compatibility Checklist

Before a service goes into production, check:

- [ ] The provider system is a registered subsystem, e.g. `TEST:GOV:1234:DNRN`.
- [ ] Service codes follow the naming rules, and the version is in the path (REST) or `serviceVersion` (SOAP).
- [ ] The service has an OpenAPI 3 or WSDL description, registered on the Security Server from that description.
- [ ] Only the organization's Security Server can reach the service.
- [ ] Access rights are granted per service to named client subsystems only.
- [ ] Requests and responses are UTF-8, dates ISO 8601, codes documented.
- [ ] Errors have a stable code; business outcomes are normal responses.
- [ ] The response contains only the data the client needs.
- [ ] SOAP: the X-Road header is returned in the response.
- [ ] Both sides log the X-Road message ID and the user ID.
- [ ] The service was tested through X-Road (below), not only directly.

## 9. Testing a New Service in This Workshop

1. Add the system to [`compose.yaml`](../compose.yaml) on `xroad-mtc-network`, like `dnrn-app`.
2. On `ss-moj`, add the service to a provider subsystem from its OpenAPI or WSDL URL, enable it and grant access to `TEST:GOV:4321:DNTT` (see the [Configuration Guide](configuration-guide.md), sections 4 and 5.2).
3. List what the client may call:

   ```bash
   scripts/send-request.sh -H 'X-Road-Client: TEST/GOV/4321/DNTT' -H 'Accept: application/json' \
     http://ss-mtc:8080/r1/TEST/GOV/1234/DNRN/allowedMethods
   ```

4. Call the service through `ss-mtc` and check that the response has an `x-road-id` header.
5. Call a service the client has no access right to and check that `ss-moj` refuses it with `server.serverproxy.access_denied`. The DNTT app's Passport check does this until access is granted.
