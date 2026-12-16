# X-Road 7 Interoperability Demo

This project demonstrates **interoperability** between government institutions: they exchange data securely over **X-Road**, without building a connection between each pair of systems.

Everything runs on one computer with Docker Compose. All data is fictional. This is a demonstration, not an official system or publication of any institution.

## The Two Scenarios

| Scenario | Who asks | Who answers |
| --- | --- | --- |
| **Driver's license.** Is this document valid, and does it belong to the applicant? | DNTT | DNRN |
| **[Company transport license](docs/transport-license.md).** Can this company get a license? | DNTT | SERVE, the Tax Authority and DNRN |

- **DNTT**: Direcção Nacional dos Transportes Terrestres, Ministry of Transport and Communications (MTC).
- **DNRN**: Direcção Nacional dos Registos e Notariado, Ministry of Justice (MOJ).
- **SERVE** (business registration) and the **Tax Authority** (Ministry of Finance) are simulations. They are not connected to the real systems.

Each institution answers only the question. DNRN never sends the holder's personal data, and the Tax Authority never says how much a company owes. DNTT sends the person's full name and date of birth with a document number, because a number alone would also confirm somebody else's document.

## How It Works

No system calls another institution directly:

```text
DNTT app ──HTTP──> ss-mtc ══encrypted and signed══> ss-moj ──HTTP──> DNRN app
                                                           ├──HTTP──> SERVE app
                                                           └──HTTP──> Tax Authority app
```

1. DNTT sends its request to its own Security Server, `ss-mtc`.
2. `ss-mtc` signs the message and sends it encrypted to `ss-moj`, the Security Server of the providers.
3. `ss-moj` verifies the signature, checks whether DNTT may call this service, and passes the request to the provider's app.

Both Security Servers log every message. The Central Server keeps the list of members, and a test CA certifies them.

SERVE and the Tax Authority share `ss-moj` with DNRN only to keep the demonstration small. For how this grows in a real deployment, see [Production Requirements](docs/production-requirements.md).

## Prerequisites

- **Computer:** 4 vCPUs, 16 GB of RAM and 30 GB of free disk space
- **Operating system:** Linux, macOS, or Windows with WSL 2. The scripts in `scripts/` need bash
- **Software:** Git, Docker and a recent Docker Compose (2.17 or later)
- **Network:** an Internet connection, to download the images

## Getting Started

**The first time**

1. Get the code. Give the folder a name, because the name of the repository starts with a hyphen:

   ```bash
   git clone https://github.com/gokugohan/-x-road-lab.git x-road-lab
   cd x-road-lab
   ```

2. Start the containers:

   ```bash
   docker compose up -d
   ```

3. Configure X-Road with the [Configuration Guide](docs/configuration-guide.md). The driver's license scenario works after this step.
4. Add SERVE and the Tax Authority with the [Company Transport License](docs/transport-license.md) guide.

A new environment has no X-Road members, certificates or services. The apps start, but they cannot reach each other until you finish steps 3 and 4.

**Every other time**

```bash
scripts/start-demo.sh
```

The script starts the containers, waits for the servers (about 6 minutes), empties the OCSP caches if a Security Server reports that it has no authentication certificate, which is usual after a restart, and checks that DNTT can call DNRN.

> [!WARNING]
> The Central Server and Certificate Authority (CA) images are intended for testing only. Do not use them in production.

## Where to Open Everything

| Page | Address | Login |
| --- | --- | --- |
| **Portal**: overview, API specification, live demo, certificates, documents | <http://localhost:8300> | – |
| **DNTT app**: validate a document, company transport license, history | <http://localhost:8100> | – |
| **DNRN app**: live requests, API specification, test data | <http://localhost:8200> | – |
| **SERVE app**: API specification, requests, test data | <http://localhost:8400> | – |
| **Tax Authority app**: API specification, requests, test data | <http://localhost:8500> | – |
| Central Server | <https://localhost:4000> | `xrd` / `secret` |
| Security Server `ss-moj` | <https://localhost:1000> | `xrd` / `secret` |
| Security Server `ss-mtc` | <https://localhost:2000> | `xrd` / `secret` |
| Test CA | <http://localhost:8888/testca/> | – |

> [!WARNING]
> Do not open several X-Road servers in the same browser at the same time, because their sessions conflict. Use separate browsers or private windows instead.

## Running the Demonstration

- **Driver's license:** open the DNTT app and the DNRN app side by side, press a test data button and then **Validate**. DNTT shows the message travel through the Security Servers while DNRN receives it, checks it and answers.
- **Company transport license:** in the DNTT app, open **Company transport license**, press a test data button and then **Check application**. The three questions travel to the three institutions, and DNTT shows one decision. It is **Ready to license** only when all three confirm.
- **On the wire:** this panel shows the real bytes of a message: readable inside each ministry, encrypted between the two Security Servers. It is on the company transport license page and in the portal's [Live demo](http://localhost:8300/#demo).

The animations are slowed down so people can follow them. The times shown are the ones the servers recorded.

## Containers

All containers are attached to the network `xroad-mtc-network`.

| Container | What it is | Source |
| --- | --- | --- |
| `central-service` | Central Server 7.8.3. Its name inside the network is `cs` | NIIS image |
| `ca` | Test CA with OCSP, time-stamping and ACME | NIIS image |
| `ss-moj` | Security Server 7.8.3 of the providers and the management services | NIIS image |
| `ss-mtc` | Security Server 7.8.3 of the consumer, DNTT | NIIS image |
| `dntt-app` | DNTT app (Django REST framework) | [`services/dntt-app`](services/dntt-app/README.md) |
| `dnrn-app` | DNRN app (Node.js) | [`services/dnrn-app`](services/dnrn-app/README.md) |
| `serve-app`, `tax-app` | SERVE and Tax Authority simulations (Node.js), one image | [`services/registry-app`](services/registry-app/README.md) |
| `portal` | Portal (nginx) | `portal/` |
| `cert-monitor` | Data for the **Certificates** page of the portal | [`services/cert-monitor`](services/cert-monitor/README.md) |
| `wire-mtc`, `wire-moj` | Listeners for **On the wire**. For this demonstration only, never beside a real Security Server | [`services/wire-tap`](services/wire-tap/README.md) |

![Central Server, trust services, the two Security Servers, the DNTT and DNRN apps and the portal](docs/workshop-environment.svg)

The diagram shows the driver's license scenario, without the SERVE and Tax Authority apps. Its source is [`docs/workshop-environment.drawio`](docs/workshop-environment.drawio).

To follow the logs of one container, for example `ss-moj`:

```bash
docker logs -f ss-moj
```

## Members and Services

The X-Road instance is `TEST`. Its member classes are `GOV` (Government) and `COM` (Companies).

| Member | Identifier | Subsystem | Security Server |
| --- | --- | --- | --- |
| Ministry of Justice | `TEST:GOV:1234` | `MANAGEMENT` (management services), `DNRN` | `ss-moj` (owner) |
| Ministry of Transport and Communications | `TEST:GOV:4321` | `DNTT` | `ss-mtc` (owner) |
| SERVE (simulation) | `TEST:GOV:3001` | `SERVE` | `ss-moj` |
| Ministry of Finance (simulation) | `TEST:GOV:3002` | `TaxAuthority` | `ss-moj` |

All services are REST, described with OpenAPI 3. `ss-moj` reads the description from the app.

| Service | OpenAPI description | DNTT has access |
| --- | --- | --- |
| `DNRN/IdentityCard` | `http://dnrn-app:8080/openapi/identity-card.yaml` | Yes |
| `DNRN/Passport` | `http://dnrn-app:8080/openapi/passport.yaml` | No |
| `DNRN/CriminalRecord` | `http://dnrn-app:8080/openapi/criminal-record.yaml` | No |
| `SERVE/business-registration` | `http://serve-app:8080/openapi/business-registration.yaml` | Yes |
| `TaxAuthority/tax-clearance` | `http://tax-app:8080/openapi/tax-clearance.yaml` | Yes |

DNTT has no access to `Passport` and `CriminalRecord` on purpose: validating a passport shows how X-Road refuses a request (`access_denied`).

## Adding Your Own Service

1. Build the API with the rules on the portal's [API specification](http://localhost:8300/#specification) page. It has an OpenAPI 3 template to start from. The [Service Development Guidelines](docs/service-development-guidelines.md) add SOAP services, consumer systems and testing.
2. Add your app to [`compose.yaml`](compose.yaml) on the same network, like `serve-app`. The Security Servers reach it by its container name.
3. On `ss-moj`, publish the service from its OpenAPI description and give the consumer access. The [Company Transport License](docs/transport-license.md) guide shows every step for a new institution.

To add a service to the DNRN app itself, see [Adding a Service](services/dnrn-app/README.md#adding-a-service).

## Configuration

Use these values when you configure the servers:

| Setting | Value |
| --- | --- |
| Central Server address | `cs` |
| Software token PIN (`XROAD_TOKEN_PIN`) | `123456xrd!` |
| OCSP responder URL | `http://ca:8888` |
| TSA URL | `http://ca:8899` |
| Security Server DNS names for authentication certificates | `ss-moj`, `ss-mtc` |

### Configuration Files

`config/<server>/` contains the files copied to `/etc/xroad/conf.d` in each container:

| File | Servers | Configures |
| --- | --- | --- |
| `local.ini` | Central Server (`config/cs`) | Automatic approval of authentication certificate registration, client registration and owner change requests. |
| `local.ini` | `ss-moj`, `ss-mtc` | ACME challenge port and automatic activation of authentication and ACME signing certificates. |
| `mail.yml` | `ss-moj`, `ss-mtc` | Mail server and member contacts for notifications and ACME. |
| `acme.yml` | `ss-moj`, `ss-mtc` | ACME external account binding (EAB) credentials. |

> [!NOTE]
> `mail.yml` and `acme.yml` contain credentials. The values in this repository are test values only.

[`config/copy-config.sh`](config/copy-config.sh) is the container entrypoint. On the first startup of a fresh configuration volume it copies the files and creates the marker file `/etc/xroad/conf.d/.workshop-config-copied`, then runs the image's own entrypoint. On later startups it skips the copy.

The files are copied only once because X-Road writes to them itself: a Security Server stores its generated ACME `account-keystore-password` in `acme.yml`, and the Central Server adds API tokens to `local.ini`.

To apply changes made to the files in the repository, do one of the following:

* Start from scratch with `docker compose down -v`. This removes all volumes, see [Volumes and Resetting](#volumes-and-resetting).
* Delete the marker file and restart the container, for example for `ss-moj`:

  ```bash
  docker exec ss-moj rm /etc/xroad/conf.d/.workshop-config-copied
  ```

  ```bash
  docker compose restart ss-moj
  ```

> [!WARNING]
> On a Security Server, recopying replaces `acme.yml` with the repository copy, whose keystore password is empty. The password generated by the Security Server is lost.

### CA Certificates

The `ca` container generates its certificates on the first start of the `ca-data` volume. A new volume means a new CA with new keys, even though the certificate names stay the same.

Copy the CA, OCSP responder and TSA certificates to `certs/` (git-ignored):

```bash
scripts/export-ca-certs.sh
```

Upload them to the Central Server:

* `certs/ca.pem` as the CA certificate, with `certs/ocsp.pem` as the OCSP responder certificate.
* `certs/tsa.pem` as the TSA certificate.

Run the script again whenever the `ca-data` volume is recreated.

### OCSP Cache

To empty the OCSP response cache of a Security Server and make it fetch new OCSP responses, give the server name (`ss-moj` or `ss-mtc`) to [`scripts/clear-ocsp-cache.sh`](scripts/clear-ocsp-cache.sh):

```bash
scripts/clear-ocsp-cache.sh ss-moj
```

The script follows the NIIS Knowledge Base article [How to Empty the OCSP Cache on the Security Server](https://nordic-institute.atlassian.net/wiki/spaces/XRDKB/pages/4916758/How+to+Empty+the+OCSP+Cache+on+the+Security+Server), adapted to the Sidecar container, where the services run under supervisord:

1. Stops `xroad-signer`.
2. Moves the cached responses from `/var/cache/xroad` to `/tmp/ocsp-cache-<timestamp>` in the container.
3. Starts `xroad-signer`. The software token stays logged in over the restart.
4. Waits up to two minutes until new OCSP responses are in the cache.

## Testing the Environment

The consumer ports of the Security Servers are:

| Security Server | HTTP (in network / from host) | HTTPS (in network / from host) |
| --- | --- | --- |
| `ss-moj` | `8080` / `1080` | `8443` / `1443` |
| `ss-mtc` | `8080` / `2080` | `8443` / `2443` |

The connection type of the client subsystem decides which port to use. `DNTT` uses HTTP, so send its requests to `http://ss-mtc:8080` inside `xroad-mtc-network` or `http://localhost:2080` from the host.

### Sending Requests

[`scripts/send-request.sh`](scripts/send-request.sh) runs curl (`curlimages/curl:8.11.1`) in a container attached to `xroad-mtc-network`, so the servers can be reached by their container names. All arguments are passed to curl as-is. The script hides curl's progress meter by default; add `--progress-meter` to show it.

JSON and XML responses are pretty-printed by [`scripts/format-response.py`](scripts/format-response.py), which runs in a `python:3.13.1-alpine` container, so Python doesn't need to be installed on the host: the script only needs bash and Docker. Response headers printed with `-i` and other content types, such as YAML, are shown unchanged. To print the response exactly as received, pass `--raw` as the first argument:

```bash
scripts/send-request.sh --raw -H 'X-Road-Client: TEST/GOV/4321/DNTT' \
  -H 'Content-Type: application/json' \
  -d '{"cardNumber": "1002345674", "holder": {"fullName": "Maria Exemplo da Costa", "dateOfBirth": "1990-04-12"}}' \
  'http://ss-mtc:8080/r1/TEST/GOV/1234/DNRN/IdentityCard/v2/identity-cards/validity'
```

The first request downloads the curl and Python images, so it takes longer than the following ones.

Validate an identity card as DNTT:

```bash
scripts/send-request.sh -i -H 'X-Road-Client: TEST/GOV/4321/DNTT' \
  -H 'Content-Type: application/json' \
  -d '{"cardNumber": "1002345674", "holder": {"fullName": "Maria Exemplo da Costa", "dateOfBirth": "1990-04-12"}}' \
  'http://ss-mtc:8080/r1/TEST/GOV/1234/DNRN/IdentityCard/v2/identity-cards/validity'
```

Ask SERVE about a company. SERVE requires the header `X-Road-UserId`, the officer who asks:

```bash
scripts/send-request.sh -i -H 'X-Road-Client: TEST/GOV/4321/DNTT' \
  -H 'X-Road-UserId: TL-officer-17' \
  -H 'Content-Type: application/json' \
  -d '{"tin": "1000011", "representative": {"fullName": "Maria Exemplo da Costa", "dateOfBirth": "1990-04-12"}}' \
  'http://ss-mtc:8080/r1/TEST/GOV/3001/SERVE/business-registration/v1/business-registrations/verification'
```

Ask for a passport. `ss-moj` refuses it with `access_denied` until DNTT has access to `Passport`:

```bash
scripts/send-request.sh -i -H 'X-Road-Client: TEST/GOV/4321/DNTT' \
  -H 'Content-Type: application/json' \
  -d '{"passportNumber": "P1000017", "holder": {"fullName": "Maria Exemplo da Costa", "dateOfBirth": "1990-04-12"}}' \
  'http://ss-mtc:8080/r1/TEST/GOV/1234/DNRN/Passport/v2/passports/validity'
```

From the host, without the script, send the identity card request to port `2080`:

```bash
curl -H 'X-Road-Client: TEST/GOV/4321/DNTT' \
  -H 'Content-Type: application/json' \
  -d '{"cardNumber": "1002345674", "holder": {"fullName": "Maria Exemplo da Costa", "dateOfBirth": "1990-04-12"}}' \
  'http://localhost:2080/r1/TEST/GOV/1234/DNRN/IdentityCard/v2/identity-cards/validity'
```

The current directory is mounted as the working directory, so `-d @file.xml` works for files under it but not for paths such as `../file.xml`.

More requests, with their responses, are in [Example Requests](docs/example-requests.md): the metaservices, the three documents and the X-Road errors.

`requests/` contains SOAP example requests for the optional example information system `is` (see the [appendix of the Configuration Guide](docs/configuration-guide.md#appendix-example-information-system-optional)), from `TestClient` to `TestService`:

* `getRandom.xml`: calls `getRandom`.
* `helloService.xml`: calls `helloService`.
* `listMethods.xml`: calls the X-Road metaservice `listMethods`, which lists the services of `TestService`.

## Volumes and Resetting

The servers, the CA and the DNTT app store their state in named volumes (for example `cs-conf-data`, `ca-data`, `ss-moj-db-data`), defined in [`compose.yaml`](compose.yaml). You can recreate the containers without losing it.

To remove the containers and all volumes, including the CA, its keys and all X-Road configuration:

```bash
docker compose down -v
```

## Credits

The environment is based on the NIIS project [x-road-7-workshop](https://github.com/nordic-institute/x-road-7-workshop) and the article [How to Set Up a Local Test Environment Using Docker Compose](https://nordic-institute.atlassian.net/wiki/spaces/XRDKB/pages/281739671/How+to+Set+Up+a+Local+Test+Environment+Using+Docker+Compose).

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE).
