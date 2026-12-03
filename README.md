# X-Road 7 Workshop Environment

A local X-Road 7 test environment for the workshop, run with Docker Compose. It contains a Central Server, a test CA, two Security Servers and an example information system that provides test SOAP services.

The setup follows the NIIS Knowledge Base article [How to Set Up a Local Test Environment Using Docker Compose](https://nordic-institute.atlassian.net/wiki/spaces/XRDKB/pages/281739671/How+to+Set+Up+a+Local+Test+Environment+Using+Docker+Compose) and adds pre-made configuration files, helper scripts and example requests.

## Prerequisites

Running the workshop environment requires a computer that meets the following minimum requirements:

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
5. `is`: example information system that provides the test SOAP services (`niis/example-adapter:latest`). `ss-moj` reaches it at `http://is:8080/example-adapter/Endpoint`; from the host it listens on port `3080`.
6. `dnrn`: DNRN identity card register (mock), the provider information system of the identity card validation scenario (`python:3.13.1-alpine`, source in `services/dnrn`). `ss-moj` reaches it at `http://dnrn:8080`.
7. `portal`: workshop portal (`nginx:1.27-alpine`) with the landing page, live server status and the documentation, at <http://localhost:8000>.

Configuration and data are stored in named volumes, so you can recreate the containers without losing their state. See [Volumes and Resetting](#volumes-and-resetting).

![Workshop environment: Central Server, trust services, Security Servers ss-moj and ss-mtc, the example information system and the external REST API](docs/workshop-environment.svg)

The diagram is drawn with the X-Road draw.io library. Its source is [`docs/workshop-environment.drawio`](docs/workshop-environment.drawio).

## Run the Containers

Start the environment from the repository root:

```bash
docker compose up -d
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

The workshop builds the following X-Road instance `TEST`. Member classes are `COM` (Companies) and `GOV` (Government).

| Member name | Member identifier | Subsystem | Subsystem role | Security Server |
| --- | --- | --- | --- | --- |
| Ministry of Justice | `TEST:GOV:1234` | – | Security Server owner | `ss-moj` |
| Ministry of Justice | `TEST:GOV:1234` | Management (`TEST:GOV:1234:MANAGEMENT`) | Management services provider | `ss-moj` |
| Ministry of Justice | `TEST:GOV:1234` | Test Service (`TEST:GOV:1234:TestService`) | Service provider | `ss-moj` |
| Ministry of Justice | `TEST:GOV:1234` | DNRN (`TEST:GOV:1234:DNRN`) | Provider of the `IdentityCard` service | `ss-moj` |
| Ministry of Transport and Communications | `TEST:GOV:4321` | – | Security Server owner | `ss-mtc` |
| Ministry of Transport and Communications | `TEST:GOV:4321` | Test Client (`TEST:GOV:4321:TestClient`) | Service consumer | `ss-mtc` |
| Ministry of Transport and Communications | `TEST:GOV:4321` | DNTT (`TEST:GOV:4321:DNTT`) | Consumer of `IdentityCard` | `ss-mtc` |

DNTT validates identity cards with DNRN over X-Road; see [6. Scenario: Identity Card Validation](docs/configuration-guide.md#6-scenario-identity-card-validation) and the live demo in the portal.

`TestService` provides the following services. `TestClient` has access rights to all of them.

| Service | Version | Type | Service URL |
| --- | --- | --- | --- |
| `getRandom` | `v1` | SOAP (WSDL) | `http://is:8080/example-adapter/Endpoint` |
| `helloService` | `v1` | SOAP (WSDL) | `http://is:8080/example-adapter/Endpoint` |
| `listPeople` | `v1` | SOAP (WSDL) | `http://is:8080/example-adapter/Endpoint` |
| `personDetails` | `v1` | SOAP (WSDL) | `http://is:8080/example-adapter/Endpoint` |
| `XRoadStatistics` | – | REST (OpenAPI 3) | `https://api.stats.x-road.global/v1` |

Add the SOAP services with the WSDL address `http://is:8080/example-adapter/Endpoint?wsdl`.

The connection type of `TestClient` is HTTP.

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
| Workshop portal and docs | <http://localhost:8000> | – |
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

The connection type of the client subsystem decides which port to use. `TestClient` uses HTTP, so send its requests to `http://ss-mtc:8080` inside `xroad-mtc-network` or `http://localhost:2080` from the host.

### Sending Requests

[`scripts/send-request.sh`](scripts/send-request.sh) runs curl (`curlimages/curl:8.11.1`) in a container attached to `xroad-mtc-network`, so the servers can be reached by their container names. All arguments are passed to curl as-is. The script hides curl's progress meter by default; add `--progress-meter` to show it.

JSON and XML responses are pretty-printed by [`scripts/format-response.py`](scripts/format-response.py), which runs in a `python:3.13.1-alpine` container, so Python doesn't need to be installed on the host: the script only needs bash and Docker. Response headers printed with `-i` and other content types, such as YAML, are shown unchanged. To print the response exactly as received, pass `--raw` as the first argument:

```bash
scripts/send-request.sh --raw -d @requests/getRandom.xml --header "Content-Type: text/xml" -X POST http://ss-mtc:8080
```

The first request downloads the curl and Python images, so it takes longer than the following ones.

The current directory is mounted as the working directory, so `-d @file.xml` works for files under it but not for paths such as `../file.xml`.

```bash
scripts/send-request.sh -d @requests/getRandom.xml --header "Content-Type: text/xml" -X POST http://ss-mtc:8080
```

`requests/` contains these example requests from `TestClient` to `TestService`:

* `getRandom.xml`: calls `getRandom`.
* `helloService.xml`: calls `helloService`.
* `listMethods.xml`: calls the X-Road metaservice `listMethods`, which lists the services of `TestService`.

## Adding Your Own Services

Add your own services to a provider subsystem on `ss-moj` and use `ss-mtc` as the consumer. Before calling a service, check the connection type of the client subsystem, because a wrong connection type causes an error.

To test your own information system, add it as a service in `docker compose` attached to `xroad-mtc-network`, like `is` in [`compose.yaml`](compose.yaml). Security Servers can then reach it by its container name.

## Volumes and Resetting

Each container stores its state in named volumes (for example `cs-conf-data`, `ca-data`, `ss-moj-db-data`), defined in [`compose.yaml`](compose.yaml).

To remove the containers and all volumes, including the CA and its keys:

```bash
docker compose down -v
```

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE).

## Portal login details

The portal shows the Security Server token PIN and UI login on its Environment tab.
They are read from `portal/html/admin/settings.json`, which is not in the repository:
copy `portal/html/admin/settings.example.json` to `settings.json` and fill in your values.
