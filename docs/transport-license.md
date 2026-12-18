# Company Transport License

A company asks DNTT for a license to transport goods or passengers. Before deciding, DNTT asks three institutions over X-Road:

| Institution | X-Road service | Question |
| --- | --- | --- |
| SERVE | `TEST/GOV/3001/SERVE/business-registration` | Is the company active, and may this person represent it? |
| Tax Authority | `TEST/GOV/3002/TaxAuthority/tax-clearance` | Does the company have tax debts? |
| DNRN | `TEST/GOV/1234/DNRN/IdentityCard` | Is the representative's identity card valid? |

> [!NOTE]
> SERVE and the Tax Authority are simulations with fictional data, not connected to the real systems. The member codes, the TIN format and the list of checks are examples to confirm with the institutions.

Both new members are hosted on `ss-moj`, to keep the demonstration small. In production, each institution has its own Security Server or an agreement with a host.

## 1. Start the Apps

```bash
docker compose up -d --build serve-app tax-app dntt-app
```

SERVE and the Tax Authority have no page of their own: their answers show in the DNTT app. Their OpenAPI descriptions are [`business-registration.yaml`](../services/registry-app/openapi/business-registration.yaml) and [`tax-clearance.yaml`](../services/registry-app/openapi/tax-clearance.yaml).

### Check the Management Services

`ss-moj` registers clients through the subsystem `MANAGEMENT`. On <https://localhost:1000>, go to **Clients** and check that `MANAGEMENT` is in the list and REGISTERED. If it is missing, registering a new client fails: first do [2.6](configuration-guide.md#26-add-the-management-subsystem) and [2.7](configuration-guide.md#27-configure-the-management-services) of the Configuration Guide.

## 2. Add the Members on the Central Server

On <https://localhost:4000>, go to **Members** and press **Add member** for each:

| Member name | Member class | Member code |
| --- | --- | --- |
| `SERVE` | `GOV` | `3001` |
| `Ministry of Finance` | `GOV` | `3002` |

Do not add the subsystems here. The Central Server creates them in the next step.

Wait about two minutes, until `ss-moj` has downloaded the new global configuration.

## 3. Add the Two Clients on `ss-moj`

On <https://localhost:1000>, go to **Clients** and press **Add client**. Do this once for each institution. The wizard has these pages:

| Page | SERVE | Tax Authority |
| --- | --- | --- |
| Client details: member class and code | `GOV`, `3001` | `GOV`, `3002` |
| Client details: subsystem code | `SERVE` | `TaxAuthority` |
| Token | `softToken-0` | `softToken-0` |
| Sign key: label | `sign-serve` | `sign-tax` |
| CSR details: certification service and format | Test CA, PEM | Test CA, PEM |
| Generate CSR: Subject Alternative Name | `ss-moj` | `ss-moj` |

On the **Generate CSR** page, leave the ACME option unticked: in this environment ACME works only for the owners of the two Security Servers. Save the CSR file, then press **Submit**.

The new clients are in the state SAVED. They cannot be registered before they have a signing certificate.

## 4. Sign the Certificates and Register the Clients

1. Open <http://localhost:8888/testca/>, choose the CSR file, set **Type** to **Sign** (not the default, Autodetect) and press **Sign**. Save the certificate.
2. On `ss-moj`, go to **Keys and Certificates** and import the certificate file.
3. Check that the certificate is active.
4. Go to **Clients**, press **Register** next to the client and confirm with **Yes**.

Do this for both institutions, then wait until both clients are REGISTERED. The Central Server approves the requests automatically.

## 5. Publish the Services

On `ss-moj`, open each client, go to **Services**, press **Add REST** and select **OpenAPI 3 Description**:

| Client | URL | Service code |
| --- | --- | --- |
| `SERVE` | `http://serve-app:8080/openapi/business-registration.yaml` | `business-registration` |
| `TaxAuthority` | `http://tax-app:8080/openapi/tax-clearance.yaml` | `tax-clearance` |

Enable each service with its toggle.

## 6. Give DNTT Access

For each of the two clients, go to **Service clients**, press **Add subject**, select `TEST:GOV:4321:DNTT`, press **Next**, select the service and press **Add selected**.

DNTT already has access to `IdentityCard`.

## 7. Run the Scenario

Open <http://localhost:8100/transport-license>, press a test data button and then **Check application**.

| TIN | Representative | Result |
| --- | --- | --- |
| `1000011` | Maria Exemplo da Costa | Ready to license |
| `1000029` | João Exemplo Soares | Stopped: Tax Authority (tax debts) |
| `1000037` | Maria Exemplo da Costa | Stopped: SERVE (company suspended) |
| `1000011` | João Exemplo Soares | Stopped: SERVE (not the representative) |
| `1000045` | Ana Exemplo Pereira | Stopped: DNRN (identity card expired) |
| `1000052` | Maria Exemplo da Costa | Stopped: SERVE and Tax Authority (unknown company) |

DNTT never says **Ready to license** unless all three institutions answered yes. The page shows the three questions travel through `ss-mtc` and `ss-moj` to each institution and back. The animation is slowed down and shows the three questions together; DNTT sends them one after another, and the times are the ones the servers recorded. **On the wire** shows the real bytes of each message: readable inside each ministry, encrypted between `ss-mtc` and `ss-moj`. They are kept for 10 minutes. Under **Steps of the exchange**, choose an institution and click a step to see its message. The DNTT **Security Server log** (<http://localhost:8100/security-server-log>) lists the three messages with the same message IDs.

## Troubleshooting

| DNTT shows | What to do |
| --- | --- |
| This service is not published on X-Road yet | Check steps 2 to 5. New members need about two minutes to reach both Security Servers |
| DNTT has no access right to this service yet | Do step 6 |
| An error about a missing or invalid certificate | Check step 4: the signing certificate must be active, with OCSP status Good |
