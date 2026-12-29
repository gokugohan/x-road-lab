# X-Road 7 Interoperability Demo

This project demonstrates **interoperability** between government institutions: they exchange data securely over **X-Road**, without building a connection between each pair of systems.

Everything runs on one computer with Docker Compose. All data is fictional. This is a demonstration, not an official system or publication of any institution.

![The portal home page at http://localhost:8300, showing all eight components online and the X-Road path from DNTT to DNRN ready](docs/portal-overview.png)

**What can it solve?** See the [Use Cases](#use-cases) and the [Proposed Future Services](#proposed-future-services).

**Want to run it?** Go to [Getting Started](#getting-started).

## Contents

**Part 1: The Demonstration**

1. [Use Cases](#use-cases)
   - [Proposed Future Services](#proposed-future-services)
2. [The Two Scenarios](#the-two-scenarios)
3. [How It Works](#how-it-works)
4. [Prerequisites](#prerequisites)
5. [Getting Started](#getting-started)
   - [1. Get the Code](#1-get-the-code)
   - [2. Start the Containers](#2-start-the-containers)
   - [3. Check That It Runs](#3-check-that-it-runs)
   - [4. Configure X-Road](#4-configure-x-road)
   - [5. Run It](#5-run-it)
   - [Stop and Start Again](#stop-and-start-again)
   - [If Something Goes Wrong](#if-something-goes-wrong)
6. [Where to Open Everything](#where-to-open-everything)
7. [Running the Demonstration](#running-the-demonstration)

**Part 2: Environment Reference**

8. [Containers](#containers)
9. [Members and Services](#members-and-services)
10. [Adding Your Own Service](#adding-your-own-service)
11. [Configuration](#configuration)
    - [Configuration Files](#configuration-files)
    - [CA Certificates](#ca-certificates)
    - [OCSP Cache](#ocsp-cache)
    - [Certificate Renewal](#certificate-renewal)
12. [Testing the Environment](#testing-the-environment)
    - [Sending Requests](#sending-requests)
13. [Volumes and Resetting](#volumes-and-resetting)

**Part 3: Integration and Production**

14. [API Integration Specification](#api-integration-specification)
    - [Integration Model](#integration-model)
    - [Request Format](#request-format)
    - [X-Road Headers](#x-road-headers)
    - [Provider Requirements](#provider-requirements)
    - [Consumer Requirements](#consumer-requirements)
    - [Errors](#errors)
    - [Connecting to the Security Server](#connecting-to-the-security-server)
    - [Integration Steps](#integration-steps)
15. [Production System Requirements](#production-system-requirements)
    - [Architecture](#architecture)
    - [Message Logs and Archives](#message-logs-and-archives)
    - [Servers](#servers)
    - [Central Server](#central-server)
    - [Time Services](#time-services)
    - [Certificates and Keys](#certificates-and-keys)
    - [Tolerance to Outages](#tolerance-to-outages)
    - [Network](#network)
    - [Readiness Checklist](#readiness-checklist)
    - [References](#references)

**About This Project**

16. [Credits](#credits)
17. [License](#license)

## Use Cases

**The problem:** citizens go from one institution to another with copies of the same papers, to prove facts that the government already knows.

**The idea:** institutions ask each other directly, and the citizen gives the information once.

| Use case | What it shows | Status |
| --- | --- | --- |
| **[Checking Documents at the Source](docs/use-case.md)** | DNTT asks DNRN whether an identity card is valid and belongs to the applicant | Runs in this demonstration |
| **[A Driver's License With Fewer Papers](docs/use-case-drivers-license.md)** | From the application and the driving tests to a police check at the roadside | Proposal |

### Proposed Future Services

These services are proposals to discuss with the institutions, not official plans. The order considers how many people need the service, how simple the question is, and how sensitive the data is.

| Service | Who answers | Who asks | Why | Order |
| --- | --- | --- | --- | --- |
| **Identity check** | DNRN | All institutions that serve citizens | Almost every service starts with it. This demonstration already shows it | First |
| **Driver's license status** | DNTT | Police | The QR code shows that a license is authentic. This shows whether it is valid today | First |
| **Tax status of a company** | Tax Authority | Procurement and licensing institutions | Replaces a paper certificate. An early success in Kyrgyzstan was a similar exchange | First |
| **Criminal record confirmation** | Criminal record register | Institutions allowed by law | One of the most requested papers: 16,717 requests at Balkaun Úniku from May 2024 to August 2026 | Next |
| **Birth registration** | Civil registry | Schools, health and identity services | Parents do not bring the same certificate to every institution | Next |
| **Business registration** | SERVE | Ministries, municipalities and banks | A company proves its registration once, not in every application | Next |
| **Death registration** | Civil registry | Social security and electoral services | Payments and lists stay correct, and the family does not have to inform every office | Next |
| **Medical fitness** | Health service | DNTT | Replaces a paper certificate, and shares only "fit" or "not fit" | Later |
| **Eligibility for social support** | Civil registry and social security | Institutions that pay support | Families do not prove the same facts again, and duplicate payments are easier to find | Later |
| **School and university certificates** | Education institutions | Employers and scholarship programs | False certificates are easier to detect | Later |

Each service needs a legal basis, a digital register with correct data, and an agreement between the institutions. Sources: [Balkaun Úniku figures](https://tatoli.tl/2026/10/09/balkaun-uniku-halo-ona-atendimentu-81-368-iha-territoriu-tomak/) (Tatoli) and [The Tunduk Story](https://x-road.global/xroad-case-studies-library/2026/5/4/the-tunduk-story-how-kyrgyzstan-built-a-digital-nation-on-an-open-source-backbone) (Kyrgyzstan).

[Back to contents](#contents)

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

SERVE and the Tax Authority share `ss-moj` with DNRN only to keep the demonstration small.

## Prerequisites

- **Computer:** 4 vCPUs, 16 GB of RAM and 30 GB of free disk space. The X-Road images are built for x86-64 (Intel or AMD); ARM computers, such as Apple silicon Macs, have to emulate it, which is slower and not tested here
- **Operating system:** Linux, macOS, or Windows with WSL 2. The scripts in `scripts/` need bash
- **Software:** Git, Docker and a recent Docker Compose (2.17 or later)
- **Network:** an Internet connection, to download the images

## Getting Started

Follow these steps to run the lab on your own computer. The first time, you also configure X-Road by hand, which is part of the demonstration. Check the [Prerequisites](#prerequisites) first.

### 1. Get the Code

**With Git** (recommended):

```bash
git clone https://github.com/gokugohan/x-road-lab.git
cd x-road-lab
```

**Without Git:** on the GitHub page, press **Code → Download ZIP**, extract the file, and open a terminal in the folder `x-road-lab-main`.

> [!TIP]
> **On Windows**, use the Ubuntu (WSL 2) terminal for every command in this guide. In Docker Desktop, turn on **Settings → Resources → WSL integration** for Ubuntu. Keep the project in the Linux file system, for example in `~/x-road-lab`, not under `/mnt/c`.

### 2. Start the Containers

```bash
docker compose up -d
```

The first start downloads several gigabytes of images and builds the apps, so it can take a long time. After that, the X-Road servers need about 5 minutes to start.

### 3. Check That It Runs

```bash
docker compose ps
```

All 12 containers must be running. Then open:

- The portal: <http://localhost:8300>. It shows the status of each component.
- The Central Server: <https://localhost:4000>. The browser warns about the certificate because it is self-signed. This is expected here.

If the Central Server does not open yet, wait a few minutes and try again.

### 4. Configure X-Road

A new environment has no members, certificates or services. The apps start, but they cannot reach each other until you finish this step:

1. Export the certificates of the test CA:

   ```bash
   scripts/export-ca-certs.sh
   ```

2. Follow the [Configuration Guide](docs/configuration-guide.md), from [1. Central Server](docs/configuration-guide.md#1-central-server). The driver's license scenario works after this.
3. Optional: add SERVE and the Tax Authority with the [Company Transport License](docs/transport-license.md) guide.

You do this only once. Docker keeps the configuration in volumes.

### 5. Run It

Check that everything works:

```bash
scripts/start-demo.sh
```

When it reports `READY`, continue with [Running the Demonstration](#running-the-demonstration).

### Stop and Start Again

Stop the lab without losing the configuration:

```bash
docker compose stop
```

Start it again with `scripts/start-demo.sh`. The script starts the containers, waits for the servers, empties the OCSP caches if a Security Server reports that it has no authentication certificate, which is usual after a restart, and checks that DNTT can call DNRN.

Certificates last 30 days and renew only while the lab is running. If it was stopped for longer, see [Certificate Renewal](#certificate-renewal).

> [!CAUTION]
> `docker compose down -v` deletes the whole configuration. Use it only to start again from the beginning.

### If Something Goes Wrong

| Problem | Solution |
| --- | --- |
| `port is already allocated` | Another program uses one of the ports 1000, 1080, 1443, 2000, 2080, 2443, 4000, 8100, 8200, 8300 or 8888. Stop it, or change the first port number in [`compose.yaml`](compose.yaml) |
| `$'do\r'` or `\r` in the log of an X-Road server | Windows line endings. Clone the repository again: the current version prevents this |
| `Permission denied` when you run a script | `chmod +x scripts/*.sh` |
| A server keeps restarting or is very slow | Give Docker more memory, and look at the log: `docker logs <container>` |
| `Security server has no authentication certificate` | Run `scripts/clear-ocsp-cache.sh ss-mtc` and `scripts/clear-ocsp-cache.sh ss-moj`, then try again |
| An error when one system calls another | See [Troubleshooting](docs/configuration-guide.md#65-troubleshooting) in the Configuration Guide |

> [!WARNING]
> The Central Server and Certificate Authority (CA) images are intended for testing only. Do not use them in production.

[Back to contents](#contents)

## Where to Open Everything

| Page | Address | Login |
| --- | --- | --- |
| **Portal**: overview, API specification, live demo, certificates, documents | <http://localhost:8300> | – |
| **DNTT app**: company transport license, Security Server log (`ss-mtc`), API | <http://localhost:8100> | – |
| **DNRN app**: live requests, API specification, test data, Security Server log (`ss-moj`) | <http://localhost:8200> | – |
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

### Certificate Renewal

The authentication certificates of the Security Servers and the signing certificates of their owners are valid for 30 days. The Security Servers renew them automatically with ACME, but only while the environment is running. Signing certificates that were requested with a CSR file are not renewed automatically.

**Before they expire**

1. Start the environment with `scripts/start-demo.sh` and leave it running. The renewal job runs every hour by default and renews a certificate when it is due.
2. Check the new dates on the [Certificates](http://localhost:8300/#certificates) page of the portal. On each Security Server, **Keys and Certificates** shows the planned renewal date.

**After they expire**

Message exchange stops, but the members, services and access rights are kept. Do not rely on automatic renewal for a certificate that has already expired. `scripts/start-demo.sh` starts the containers but ends with an error until the certificates are replaced. On each Security Server:

1. Add a **Signing** key for the owner member, order its certificate, and check that its OCSP status is good. Do this first: registering an authentication certificate needs a valid signing certificate.
2. Add an **Authentication** key and order its certificate.
3. Register the new authentication certificate, and activate it if it is not activated automatically.

When both servers are done, run `scripts/start-demo.sh` again. When it reports `READY`, disable the expired certificates.

The order pages are described in the [Configuration Guide](docs/configuration-guide.md#24-order-the-certificates-with-acme).

> [!WARNING]
> Do not delete the volumes to solve an expired certificate. This erases the whole X-Road configuration.

[Back to contents](#contents)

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

[Back to contents](#contents)

## Volumes and Resetting

The servers, the CA and the DNTT app store their state in named volumes (for example `cs-conf-data`, `ca-data`, `ss-moj-db-data`), defined in [`compose.yaml`](compose.yaml). You can recreate the containers without losing it.

To remove the containers and all volumes, including the CA, its keys and all X-Road configuration:

```bash
docker compose down -v
```

## API Integration Specification

This section specifies how an information system connects to a Security Server, as a **provider** that publishes an API or as a **consumer** that calls one. It covers REST. For SOAP, see the [Service Development Guidelines](docs/service-development-guidelines.md#4-soap-services).

**MUST** marks a requirement and **SHOULD** a strong recommendation. Some come from the [X-Road Message Protocol for REST](https://docs.x-road.global/Protocols/pr-rest_x-road_message_protocol_for_rest.html); the others are common rules between institutions. The portal's [API specification](http://localhost:8300/#specification) page has the complete numbered rules. If the two differ, that page decides.

### Integration Model

```text
Consumer system ──HTTPS──> Consumer's          ══mutual TLS══>  Provider's       ──HTTPS──> Provider API
                           Security Server        signed        Security Server
```

- An information system MUST communicate only with its own Security Server, never directly with another institution.
- The provider's Security Server MUST be the only system that can reach the API.
- X-Road identifies the calling institution. Institutions MUST NOT exchange passwords or API keys.
- X-Road transports messages. It does not convert formats, combine services or convert between REST and SOAP.

### Request Format

```text
{method} /r1/{instance}/{memberClass}/{memberCode}/{subsystem}/{serviceCode}/{path}?{query}
X-Road-Client: {instance}/{memberClass}/{memberCode}/{subsystem}
```

The URL names the provider's service; the header names the consumer. `r1` is the version of the X-Road protocol, not of the API. Percent-encode each part of an identifier separately and keep the `/` between them.

Example, with fictional identifiers:

```http
POST /r1/EXAMPLE/GOV/2000/LandRegistry/land-titles/v1/land-titles/ownership HTTP/1.1
Host: security-server.internal.example:8443
X-Road-Client: EXAMPLE/GOV/1000/Licensing
X-Road-Id: 5ea48ae9-15c1-465a-be15-9b6ef2c7ef4a
X-Road-UserId: TL-officer-17
Content-Type: application/json; charset=utf-8
Accept: application/json

{"titleNumber": "LT-000123", "ownerName": "Maria Exemplo da Costa"}
```

The provider's API receives `POST /v1/land-titles/ownership`, added to the service URL registered on its Security Server.

### X-Road Headers

| Header | Set by | Use | Requirement |
| --- | --- | --- | --- |
| `X-Road-Client` | Consumer | The subsystem that makes the request | MUST |
| `X-Road-Id` | Consumer, or its Security Server if missing | Unique message ID, preferably a UUID. Both sides log it | SHOULD |
| `X-Road-UserId` | Consumer | The user behind the request, starting with the ISO country code | MUST for personal data |
| `X-Road-Issue` | Consumer | The case or application behind the request | SHOULD |
| `X-Road-Service` | Security Server | The service that was called | Do not set |
| `X-Road-Request-Id` | Security Server | Unique ID of the request | Do not set |
| `X-Road-Request-Hash` | Provider's Security Server | Binds the response to the request | Do not set |
| `X-Road-Error` | Security Server | Present only when the error comes from X-Road | Do not set |

`Content-Type`, `Accept` and headers defined by the application pass through unchanged. `Host`, `User-Agent`, `Server` and connection headers such as `Keep-Alive` do not, so an API MUST NOT depend on them.

### Provider Requirements

| Area | Requirement |
| --- | --- |
| Service | One purpose and one service code for each service, in lowercase with hyphens, so that access is granted one by one |
| Path | MUST start with the major version, such as `/v1`, and use plural nouns in lowercase with hyphens |
| Methods | `GET` reads and MUST NOT change data, `POST` creates or checks, `PUT` replaces, `DELETE` removes |
| Format | JSON in UTF-8, field names in camelCase, codes in uppercase |
| Dates | ISO 8601, with times in UTC: `2026-12-16T10:15:00Z` |
| Personal data | SHOULD be sent in a `POST` body, not in the path or query string, because URLs are logged. Return only what the consumer needs |
| Validation | Check the type, length, format and allowed values of every field |
| Versions | An incompatible change MUST have a new major version. Keep the old one for 6 months after the notice |
| Description | One OpenAPI file for each service, version 3.0.x or exactly 3.1.0, with every operation, field, error and an example that uses test data |
| Logging | Time, message ID, client, user, service and status code. MUST NOT log personal data |

Start from the [OpenAPI template](portal/html/assets/openapi-template.yaml), which follows these rules.

### Consumer Requirements

- Keep the Security Server address, the client identifier and the service identifiers in configuration. They differ between test and production.
- Call the Security Server from a back-end system, never from a browser. It does not support cross-origin requests (CORS).
- Set a timeout on every call, and show the user a clear message when the exchange fails.
- Do not repeat a request that changes data, unless the provider documents that this is safe.
- Do not follow HTTP redirects automatically. X-Road returns them unchanged.
- Log the `X-Road-Id` of every exchange.

### Errors

The header `X-Road-Error` shows where an error comes from. The HTTP status code alone does not.

| `X-Road-Error` | Source | Body |
| --- | --- | --- |
| Absent | The provider's API | Problem Details ([RFC 9457](https://www.rfc-editor.org/rfc/rfc9457.html)), `application/problem+json` |
| Present | A Security Server | X-Road's `type`, `message` and `detail` |

An error from the API:

```json
{
  "type": "urn:land-registry:problem:invalid-request",
  "title": "Invalid request",
  "status": 400,
  "detail": "titleNumber is required",
  "instance": "5ea48ae9-15c1-465a-be15-9b6ef2c7ef4a"
}
```

`instance` is the X-Road message ID. Error texts MUST NOT contain personal data, stack traces or server names.

| Status code | Meaning |
| --- | --- |
| `200`, `201` | Success. A business answer such as "the document is expired" is also a `200` |
| `400` | The request is invalid |
| `403`, `404`, `409` | Not allowed, not found, conflict |
| `500`, `503` | The system failed or is unavailable |

An error from X-Road, such as `server.serverproxy.access_denied`, means that the request was refused or could not be delivered. For the common codes and what to do, see [Client Systems](docs/service-development-guidelines.md#7-client-systems).

### Connecting to the Security Server

| Connection | Requirement in production |
| --- | --- |
| Consumer to its Security Server | Port 8443 with connection type **HTTPS**. Register the TLS certificate of the information system on the Security Server |
| Provider's Security Server to the API | An HTTPS service URL with TLS certificate verification |
| Ports 8080 and 8443 | Reachable only from the institution's own information systems, never from the internet |

This environment uses HTTP on port 8080 for simplicity.

### Integration Steps

1. **Register** the information system as a subsystem of its institution.
2. **Provider:** on the Security Server, add the service from its **OpenAPI 3 Description** and check its URL and timeout. Enable it, and grant access only to named subsystems.
3. **Consumer:** set the connection type, register the TLS certificate and fetch the description of the service through X-Road:

   ```http
   GET /r1/EXAMPLE/GOV/2000/LandRegistry/getOpenAPI?serviceCode=land-titles HTTP/1.1
   X-Road-Client: EXAMPLE/GOV/1000/Licensing
   ```

4. **Test through X-Road:** one valid request, one with invalid data, and one from a subsystem without access.
5. **Repeat in production** only after the tests pass in the test environment.

Before production, complete the [Compatibility Checklist](docs/service-development-guidelines.md#8-compatibility-checklist).

[Back to contents](#contents)

## Production System Requirements

This environment is for demonstration only. This section describes what a production X-Road ecosystem requires.

> [!NOTE]
> The minimum values come from the X-Road manuals. NIIS, which develops X-Road, does not publish production sizes. The recommended values are planning estimates: confirm them with a load test.

### Architecture

X-Road is distributed. Messages travel directly between the Security Servers of the consumer and the provider. The Central Server distributes the list of members and trust services, and does not carry messages.

![X-Road ecosystem architecture: the X-Road operator, the trust service provider, and two members whose Security Servers exchange messages directly](docs/ecosystem-architecture.svg)

| Role | Runs |
| --- | --- |
| X-Road operator | Central Server, its database, management Security Servers, monitoring |
| Trust service provider | Certification authority (CA), OCSP responder, timestamping authority (TSA) |
| Member | Security Server and information systems |

Test and production MUST be separate X-Road instances, each with its own Central Server and trust services.

### Message Logs and Archives

Each Security Server stores its own message log and archive files. The consumer's and the provider's Security Server each keep their own record of every exchange. No central database holds the messages.

| Step | Where | What happens by default |
| --- | --- | --- |
| 1. Message log | The Security Server's own database | Every message is saved with its signature, then timestamped. Archived records are deleted after 30 days |
| 2. Archive files | The Security Server's own disk, in `/var/lib/xroad/` | Every 6 hours, timestamped records are saved as signed documents in ZIP files |
| 3. Backup storage | Separate storage of the same institution | Nothing. The institution must set up the copy, for example with `archive-transfer-command` |

In the diagram, **Backup storage** is step 3. It is not an X-Road component, and X-Road works without it. It is recommended because the archive files otherwise fill the disk of the Security Server and are lost if that server is lost.

The message log can contain personal data. Protect the archive files and their copies like the original data: encrypt them, limit access, and delete them when the legal retention period ends.

### Servers

| Component | Quantity | Official minimum | Recommended for each server (estimate) |
| --- | --- | --- | --- |
| Central Server | 2 | 2 CPU cores, 2 GB RAM, 3 GB free disk | 2 vCPU, 8 GB RAM, 100 GB disk |
| Central Server database (PostgreSQL) | 2 | – | 2 vCPU, 8 GB RAM, 100 GB disk |
| Management Security Server | 2 | 2 CPU cores, 4 GB RAM, 3 GB free disk | 2 vCPU, 8 GB RAM, 100 GB disk |
| Member Security Server | 1, or 2 for providers and critical services | 2 CPU cores, 4 GB RAM, 3 GB free disk | From 2 vCPU, 8 GB RAM, 100 GB disk |
| Issuing CA | 2 | – | 4 vCPU, 8 GB RAM, 200 GB disk |
| OCSP responder | 2 | – | 2 vCPU, 4 GB RAM |
| Timestamping authority | 2 | – | 2 vCPU, 4 GB RAM |
| Monitoring and logs | 1 | – | 4 vCPU, 16 GB RAM, 500 GB disk |

- **Operating system:** Ubuntu 22.04 or 24.04 LTS, x86-64. Security Servers also run on Red Hat Enterprise Linux 8 or 9.
- **Location:** place the two servers of each pair on different physical hosts, and at different sites if possible.
- **Disk:** the message log decides the size of a Security Server. Copy its archive files to separate storage, see [Message Logs and Archives](#message-logs-and-archives).
- **Trust services** are not needed if an accredited provider supplies them. The root CA stays offline.

### Central Server

- **Availability:** use two nodes with a replicated database. NIIS does not recommend a single server with a local database for production.
- **Database failover:** promoting the standby database is manual by default. Automate it or write a procedure, and test it.
- **Keys:** each node signs the global configuration with its own keys. Keep them in a hardware security module (HSM).
- **Version:** all nodes run the same X-Road version, with synchronized clocks.
- **Backup:** back up the configuration and the database every day, store the copies on another system, and test the restore.

### Time Services

A production environment needs two different services:

| Service | Purpose | Requirements |
| --- | --- | --- |
| **Time synchronization (NTP)** | Keeps the clocks of all servers correct | At least two internal time servers. Four or more independent sources are preferable ([RFC 8633](https://www.rfc-editor.org/rfc/rfc8633.html)), one of them a satellite receiver or a national time service. Monitor the clock difference |
| **Timestamping (TSA)** | Proves when a message was logged | Two servers that follow RFC 3161, with a certificate issued for timestamping (`id-kp-timeStamping`), approved on the Central Server |

NTP does not replace the TSA: it gives no proof. The TSA also needs a correct clock.

By default, Security Servers timestamp messages in batches. The load on the TSA therefore depends on the number of Security Servers, not on the number of messages.

### Certificates and Keys

- The CA MUST accept PKCS#10 requests, issue certificates that follow RFC 5280, and use RSA keys of at least 2048 bits with SHA-256 or stronger.
- The OCSP responder MUST follow RFC 6960 and be available at all times.
- Keep the CA, OCSP and TSA keys in an HSM. A member's keys can stay in the software token of its Security Server, protected by the token PIN, unless a law requires hardware.
- Monitor expiry dates. ACME renews certificates automatically; without it, renew them by hand in time.

### Tolerance to Outages

If a central service fails, message exchange continues only for a limited time. These are the X-Road defaults:

| Unavailable service | Exchange continues for about | Parameter |
| --- | --- | --- |
| Global configuration (Central Server) | 10 minutes | `confExpireIntervalSeconds` = 600 |
| OCSP responder | 1 hour | `ocspFreshnessSeconds` = 3600 |
| Timestamping authority | 4 hours | `acceptable-timestamp-failure-period` = 14400 |

Monitoring MUST raise an alert well before these limits.

### Network

![Network topology: two members with a Security Server in a DMZ, and two data centers with firewalls, core switches and separate zones for public services, internal servers, keys and operations](docs/network-topology.svg)

Recommended practice for the central services:

- **Two sites:** place one unit of every pair at each site, joined by fiber on two separate paths.
- **Internet:** give each site a main and a backup link.
- **Zones:** separate public services, databases, the CA, keys and operations. Traffic between zones passes a firewall.
- **Administration:** enter through a VPN with multi-factor authentication, and only through the jump host.
- **Test environment:** keep it in its own zone, with no route to production.
- **Members:** place the Security Server in a DMZ and the information system in the internal network.

The two sites, the zones and the HSMs are recommendations, not requirements of the X-Road software. A small pilot can start with fewer servers.

Block all traffic by default and allow only these TCP connections:

| From | To | Port | Purpose |
| --- | --- | --- | --- |
| Security Servers | Security Servers | 5500, 5577 | Messages and OCSP responses |
| Security Servers | Central Server | 80, 443 | Global configuration |
| Security Servers | Central Server | 4001 | Registration of authentication certificates |
| Management Security Servers | Central Server | 4002 | Management services |
| Security Servers | OCSP responder, TSA | 80, 443 | Certificate status and timestamps |
| CA | Security Servers | 80 | ACME challenge, only if ACME is used |
| Information systems | Their own Security Server | 8443 | Requests, internal network only |
| Administrators | Central Server, Security Servers | 4000 | Administration, internal network only |

Servers also need NTP (UDP 123) to the time servers. Ports 4000, 8080 and 8443 MUST NOT be reachable from the internet.

### Readiness Checklist

- [ ] Test and production are separate instances.
- [ ] The failure of one Central Server, database, OCSP and TSA server was tested.
- [ ] Restoring a backup was tested.
- [ ] All clocks are synchronized and monitored.
- [ ] Alerts cover certificates, OCSP, timestamping, global configuration and disk space.
- [ ] Archive files are copied from each Security Server to separate storage.
- [ ] A load test confirmed the server sizes.
- [ ] Default passwords, PINs and self-signed TLS certificates were replaced.
- [ ] Membership rules, responsibilities and incident contacts are agreed.

### References

- [Central Server Installation Guide](https://docs.x-road.global/Manuals/ig-cs_x-road_6_central_server_installation_guide.html) and [High Availability Installation Guide](https://docs.x-road.global/Manuals/ig-csha_x-road_6_ha_installation_guide.html)
- [Security Server Installation Guide](https://docs.x-road.global/Manuals/ig-ss_x-road_v6_security_server_installation_guide.html)
- [Security Server User Guide](https://docs.x-road.global/Manuals/ug-ss_x-road_6_security_server_user_guide.html), with the message log and its archives
- [System Parameters User Guide](https://docs.x-road.global/Manuals/ug-syspar_x-road_v6_system_parameters.html)
- [Security Architecture](https://docs.x-road.global/Architecture/arc-sec_x_road_security_architecture.html)
- [Technical Requirements for Trust Service Providers](https://nordic-institute.atlassian.net/wiki/spaces/XRDKB/pages/16252930/What+Are+the+Technical+Requirements+for+Trust+Service+Providers)
- [Data Exchange 101](https://docs.cdpi.dev/technical-notes/data-and-credentialing-infra/data-exchanges-system-to-system-data-sharing/data-exchange-101), from the Centre for Digital Public Infrastructure (CDPI)

[Back to contents](#contents)

## Credits

The environment is based on the NIIS project [x-road-7-workshop](https://github.com/nordic-institute/x-road-7-workshop) and the article [How to Set Up a Local Test Environment Using Docker Compose](https://nordic-institute.atlassian.net/wiki/spaces/XRDKB/pages/281739671/How+to+Set+Up+a+Local+Test+Environment+Using+Docker+Compose).

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE).
