# X-Road 7 Interoperability Demo: Document Validation between DNTT and DNRN

This project demonstrates **interoperability** between two government institutions: they exchange data securely over **X-Road**, without building a point-to-point integration between them.

**The scenario.** Before issuing or renewing a driver's license, DNTT (Direcção Nacional dos Transportes Terrestres, Ministry of Transport and Communications) asks DNRN (Direcção Nacional dos Registos e Notariado, Ministry of Justice) whether the applicant's identity card, passport and criminal record certificate are valid and belong to the applicant. DNTT sends the document number with the applicant's full name and date of birth, because a number alone would also confirm somebody else's document. DNRN answers with the status of the document only, never the holder's personal data.

**The data exchange.** Neither system calls the other directly. The DNTT app (service consumer) sends its request to its own Security Server, `ss-mtc`. The request goes to DNRN's Security Server, `ss-moj`, which passes it to the DNRN app (service provider). Every message is signed, encrypted in transit and logged on both sides, and DNRN decides which member may call which service.

**The X-Road ecosystem.** The environment is a complete small X-Road instance: a Central Server that keeps the list of members and their services, trust services (a test CA, OCSP and time-stamping) that certify each member, and one Security Server per institution. More ministries and institutions can join the same ecosystem later and use DNRN's services, or offer their own, in the same way. See [Production Requirements](docs/production-requirements.md) for how it grows.

Everything runs locally with Docker Compose. All data is fictional. This is a demonstration, not an official system or publication of any ministry.

The setup follows the NIIS Knowledge Base article [How to Set Up a Local Test Environment Using Docker Compose](https://nordic-institute.atlassian.net/wiki/spaces/XRDKB/pages/281739671/How+to+Set+Up+a+Local+Test+Environment+Using+Docker+Compose) and adds pre-made configuration files, helper scripts and example requests.

## Prerequisites

Running the demonstration environment requires a computer that meets the following minimum requirements:

- **CPU:** 4 vCPUs
- **RAM:** 16 GB
- **Storage:** 30 GB of available disk space
- **Installed software:** Git, Docker, and Docker Compose
- **Network:** Internet connection of at least 100 Mbps
- **Operating system:** Linux or macOS is required to run the utility scripts in `scripts/`

## Overview

The environment consists of the following containers, all attached to the bridge network `xroad-mtc-network`:

1. `cs`: Central Server (`niis/xroad-central-server:noble-7.8.3`).
2. `ca`: test CA with an OCSP responder, a TSA and an ACME server (`ghcr.io/nordic-institute/xrddev-testca:latest`).
3. `ss-moj`: Security Server for the management services provider and the service provider (`niis/xroad-security-server-sidecar:7.8.3`).
4. `ss-mtc`: Security Server for the service consumer (`niis/xroad-security-server-sidecar:7.8.3`).
5. `dnrn-app`: DNRN app (Node.js, fictional data), the service provider information system on `ss-moj`. It offers the services `IdentityCard`, `Passport` and `CriminalRecord` (source in [`services/dnrn-app`](services/dnrn-app/README.md)). `ss-moj` reaches its API at `http://dnrn-app:8080`; its landing page, with a live view of the requests it receives, is at <http://localhost:8200>.
6. `dntt-app`: DNTT app (Django REST framework), the service consumer information system on `ss-mtc`. It validates identity cards, passports and criminal record certificates with DNRN through `ss-mtc` and shows each exchange live (source in [`services/dntt-app`](services/dntt-app/README.md)), at <http://localhost:8100>.
7. `serve-app` and `tax-app`: SERVE (business registration) and the Tax Authority, simulated with fictional data, for the [company transport license](docs/transport-license.md). One image, source in [`services/registry-app`](services/registry-app/README.md). Pages at <http://localhost:8400> and <http://localhost:8500>.
8. `portal`: demonstration portal (`nginx:1.27-alpine`) at <http://localhost:8300>: the landing page with links to both apps, a live demo where the browser plays the DNTT system for all three documents, live server status and the documentation.
9. `cert-monitor`: read-only data for the **Certificates** page of the portal (source in [`services/cert-monitor`](services/cert-monitor/README.md)).
10. `wire-mtc` and `wire-moj`: one listener beside each Security Server for **On the wire** in the live demo, which shows the encrypted bytes between the Security Servers next to the readable messages inside each ministry. For this demo only (source in [`services/wire-tap`](services/wire-tap/README.md)).

Configuration and data are stored in named volumes, so you can recreate the containers without losing their state. See [Volumes and Resetting](#volumes-and-resetting).

![Demonstration environment: Central Server, trust services, Security Servers ss-mtc and ss-moj, the DNTT and DNRN apps and the portal](docs/workshop-environment.svg)

The diagram is drawn with the X-Road draw.io library. Its source is [`docs/workshop-environment.drawio`](docs/workshop-environment.drawio).

## Run the Containers

Start the environment from the repository root:

```bash
docker compose up -d
```

After the environment is configured, start it with [`scripts/start-demo.sh`](scripts/start-demo.sh) instead. The script runs `docker compose up -d`, waits for the Central Server and both Security Servers, which can take about 6 minutes, and empties the OCSP caches if a Security Server reports that it has no authentication certificate, which is usual after a restart. It then checks the X-Road path and lists the services that DNTT may call:

```bash
scripts/start-demo.sh
```

Follow the logs of all containers:

```bash
docker compose logs -f
```

Follow the logs of a single container, for example `ss-moj`:

```bash
docker logs -f ss-moj
```

> [!WARNING]
> The Central Server and Certificate Authority (CA) images are intended for testing only. Do not use them in production.

When the containers are running, configure the environment with the [Configuration Guide](docs/configuration-guide.md).

## Members and Subsystems

The demonstration builds the following X-Road instance `TEST`. Member classes are `COM` (Companies) and `GOV` (Government).

| Member name | Member identifier | Subsystem | Subsystem role | Security Server |
| --- | --- | --- | --- | --- |
| Ministry of Justice | `TEST:GOV:1234` | – | Security Server owner | `ss-moj` |
| Ministry of Justice | `TEST:GOV:1234` | Management (`TEST:GOV:1234:MANAGEMENT`) | Management services provider | `ss-moj` |
| Ministry of Justice | `TEST:GOV:1234` | DNRN (`TEST:GOV:1234:DNRN`) | Provider of the `IdentityCard`, `Passport` and `CriminalRecord` services | `ss-moj` |
| Ministry of Transport and Communications | `TEST:GOV:4321` | – | Security Server owner | `ss-mtc` |
| Ministry of Transport and Communications | `TEST:GOV:4321` | DNTT (`TEST:GOV:4321:DNTT`) | Consumer of `IdentityCard` | `ss-mtc` |

`DNRN` provides the following REST services. `DNTT` has access to `IdentityCard` only.

| Service | Type | OpenAPI description | Service URL |
| --- | --- | --- | --- |
| `IdentityCard` | REST (OpenAPI 3) | `http://dnrn-app:8080/openapi/identity-card.yaml` | `http://dnrn-app:8080/api` |
| `Passport` | REST (OpenAPI 3) | `http://dnrn-app:8080/openapi/passport.yaml` | `http://dnrn-app:8080/api` |
| `CriminalRecord` | REST (OpenAPI 3) | `http://dnrn-app:8080/openapi/criminal-record.yaml` | `http://dnrn-app:8080/api` |

The connection type of `DNTT` is HTTP.

## The Two Applications

| Application | Address | Role | Pages |
| --- | --- | --- | --- |
| DNTT app | <http://localhost:8100> | Service consumer. An officer validates an identity card, passport or criminal record certificate; the app sends the request through `ss-mtc`. | **Validate** (live view of the exchange, payload of each step), **Company transport license** (asks SERVE, the Tax Authority and DNRN), **History**, **API** (endpoints and source code) |
| DNRN app | <http://localhost:8200> | Service provider. Answers through `ss-moj` from its register of fictional documents. | **Live** (requests as they are received, processed and returned, in step with the DNTT app), **API specification** (OpenAPI 3 documentation and file), **Test data** |

Open both side by side and validate a document in the DNTT app: the DNTT app shows the message travel through `ss-mtc` and `ss-moj`, with the times each server recorded, and the DNRN app shows the same request arrive, get checked and be answered. The **Live demo** of the portal (<http://localhost:8300/#demo>) plays the DNTT system in the browser and works the same way. Its panel **On the wire** shows the real bytes of the exchange: readable from DNTT to `ss-mtc` and from `ss-moj` to DNRN, encrypted between the two Security Servers.

The three screens follow one timeline, so the packet reaches DNRN on all of them at the same moment. The sender adds the header `X-DNTT-Sent-At` (the DNTT app, or nginx for the portal), which X-Road passes through unchanged, and the DNRN app uses it to know how long the request took to arrive.

Each app lists its endpoints at `GET /api/v1/`. See [6. Run the Scenario](docs/configuration-guide.md#6-run-the-scenario).

## Configuration

For step-by-step instructions, see the [Configuration Guide](docs/configuration-guide.md).

Use these values when following the X-Road configuration guides:

| Setting | Value |
| --- | --- |
| Central Server address | `cs` |
| Software token PIN (`XROAD_TOKEN_PIN`) | `123456xrd!` |
| OCSP responder URL | `http://ca:8888` |
| TSA URL | `http://ca:8899` |
| Security Server DNS names for authentication certificates | `ss-moj`, `ss-mtc` |

The user interfaces are available at:

| Component | Address | Credentials |
| --- | --- | --- |
| Demonstration portal and docs | <http://localhost:8300> | – |
| DNTT application (consumer) | <http://localhost:8100> | – |
| DNRN register landing page (provider) | <http://localhost:8200> | – |
| SERVE and Tax Authority (simulations, providers) | <http://localhost:8400>, <http://localhost:8500> | – |
| Central Server | <https://localhost:4000> | `xrd` / `secret` |
| Security Server `ss-moj` | <https://localhost:1000> | `xrd` / `secret` |
| Security Server `ss-mtc` | <https://localhost:2000> | `xrd` / `secret` |
| Test CA | <http://localhost:8888/testca/> | – |

> [!WARNING]
> Do not use several user interfaces in the same browser at the same time, because their sessions conflict. Use separate browsers or private windows instead.

### Configuration Files

`config/<server>/` contains the files copied to `/etc/xroad/conf.d` in each container:

| File | Servers | Configures |
| --- | --- | --- |
| `local.ini` | `cs` | Automatic approval of authentication certificate registration, client registration and owner change requests. |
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

## Adding Your Own Services

The **Certificates** page of the portal (<http://localhost:8300/#certificates>) lists every certificate the test CA has issued, which ones are in use, and which need action. The data comes from the `cert-monitor` service, see [services/cert-monitor](services/cert-monitor/README.md).

For a real deployment (hardware, sizing, network, high availability and how more ministries join), see [Production Requirements](docs/production-requirements.md).

For rules on designing REST and SOAP services and clients that work in an X-Road ecosystem (identifiers, versioning, errors, descriptions, logging, and a compatibility checklist), see the [Service Development Guidelines](docs/service-development-guidelines.md).

Add your own services to a provider subsystem on `ss-moj` and use `ss-mtc` as the consumer. Before calling a service, check the connection type of the client subsystem, because a wrong connection type causes an error.

To test your own information system, add it as a service in `docker compose` attached to `xroad-mtc-network`, like `dnrn-app` in [`compose.yaml`](compose.yaml). Security Servers can then reach it by its container name. To add a service to the DNRN app itself, see [Adding a Service](services/dnrn-app/README.md#adding-a-service).

## Volumes and Resetting

Each container stores its state in named volumes (for example `cs-conf-data`, `ca-data`, `ss-moj-db-data`), defined in [`compose.yaml`](compose.yaml).

To remove the containers and all volumes, including the CA and its keys:

```bash
docker compose down -v
```

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE).
