# Production Requirements for an X-Road Ecosystem

This document describes what a real X-Road ecosystem needs, starting from the DNTT and DNRN pilot of this workshop and growing to more ministries and institutions: the components, the hardware to buy or provision, how to size it, the network, and how new institutions join.

> **Official figures and estimates.** NIIS publishes *minimum* hardware and the default settings of X-Road, quoted here with links to the [sources](#11-sources). NIIS publishes **no production sizing**: no recommended CPU or memory for production, no throughput figures and no message log disk estimates. The production sizes, tiers and formulas in this document are planning estimates, marked *(estimate)*. Confirm them with a load test before buying hardware.

Figures are for X-Road 7 (7.8 at the time of writing).

## 1. From the Workshop to Production

| In the workshop | In production |
| --- | --- |
| `cs`: one Central Server container | A Central Server cluster run by the X-Road operator, with a replicated database |
| `ca`: test CA, OCSP responder and timestamping in one container | Trust services from an accredited provider: a certification authority, OCSP responders and timestamping authorities, with keys in hardware security modules (HSMs) |
| Management services on `ss-moj` | A Security Server of the operator, used only for the management services |
| `ss-mtc`, `ss-moj` | Security Servers in each ministry's own data center, two per ministry where services are critical |
| `dntt-app`, `dnrn-app` | The ministries' information systems, on their internal networks |
| Instance `TEST`, one machine, plain HTTP inside | Separate instances for test and production, separate networks, HTTPS between information systems and Security Servers |
| Test certificates, no backups, no monitoring | Accredited certificates, backups, monitoring, archived message logs |

## 2. Production Architecture

![Production architecture: X-Road operator with a Central Server cluster, trust service provider, and ministries with their Security Servers](production-architecture.svg)

The source of the diagram is [`production-architecture.drawio`](production-architecture.drawio).

Three kinds of organizations take part:

- **The X-Road operator** (governing authority) runs the Central Server, registers members, approves trust services and publishes the global configuration. It also runs the management services.
- **Trust service providers** issue the Security Servers' certificates and run OCSP and timestamping.
- **Members** (ministries and institutions) each run one or more Security Servers in front of their own information systems. A Security Server talks to other Security Servers directly. The Central Server is not on the message path: if it is down, messages still flow until the global configuration expires.

## 3. Components and Requirements

### 3.1 Central Server

| | Requirement |
| --- | --- |
| Operating system | Ubuntu 22.04 LTS or 24.04 LTS, x86-64 ([IG-CS 2.1](https://docs.x-road.global/Manuals/ig-cs_x-road_6_central_server_installation_guide.html)) |
| Official minimum | 64-bit dual-core CPU, 2 GB RAM, 3 GB free disk, 100 Mbps network ([IG-CS 2.2, 2.3](https://docs.x-road.global/Manuals/ig-cs_x-road_6_central_server_installation_guide.html)) |
| Production *(estimate)* | 2 vCPU, 8 GB RAM, 100 GB disk per node |
| Database | PostgreSQL. A local database is "not recommended for production since there is a single point of failure"; NIIS recommends a clustered Central Server with a remote database cluster ([IG-CS Annex C](https://docs.x-road.global/Manuals/ig-cs_x-road_6_central_server_installation_guide.html)) |
| High availability | Two or more nodes sharing one database. Each node has its own signing keys and address, published in the configuration anchor. If a node fails, Security Servers download the configuration from another node ([IG-CSHA](https://docs.x-road.global/Manuals/ig-csha_x-road_6_ha_installation_guide.html)) |
| Time | All nodes need correct time synchronization (NTP) and the same X-Road version ([IG-CSHA 2](https://docs.x-road.global/Manuals/ig-csha_x-road_6_ha_installation_guide.html)) |
| Keys | Signing keys of the global configuration in an HSM (PKCS#11), not in software tokens |

The Central Server's load does not depend on the number of messages, only on the number of Security Servers downloading the global configuration. A two-node cluster serves a national ecosystem.

The database standby is read-only and does not fail over automatically; NIIS leaves automatic failover to tools such as Patroni, repmgr or pg_auto_failover ([IG-CSHA Appendix A](https://docs.x-road.global/Manuals/ig-csha_x-road_6_ha_installation_guide.html)). If every node or the database fails, Security Servers keep working until the global configuration expires, but no new Security Servers can be added.

### 3.2 Management Security Server

The operator's own Security Server, with the subsystem `MANAGEMENT` that receives registration requests from all Security Servers. In the workshop, `ss-moj` plays this role. In production it is a separate Security Server of the operator, sized like a small Security Server (section 3.3), two of them for availability.

### 3.3 Security Servers

| | Requirement |
| --- | --- |
| Operating system | Ubuntu 22.04 or 24.04 LTS, or Red Hat Enterprise Linux 8 or 9, x86-64 ([IG-SS 2.1](https://docs.x-road.global/Manuals/ig-ss_x-road_v6_security_server_installation_guide.html)) |
| Official minimum | 64-bit dual-core CPU with AES instructions, 4 GB RAM (with the monitoring add-ons), 3 GB free disk, 100 Mbps network ([IG-SS 2.2, 2.3](https://docs.x-road.global/Manuals/ig-ss_x-road_v6_security_server_installation_guide.html)) |
| Production *(estimate)* | By traffic, see the tiers in section 4.3: from 2 vCPU and 8 GB RAM upward |
| Disk | Driven by the message log, see section 4 |
| Database | Local PostgreSQL by default; a remote database is supported ([IG-SS Annex C](https://docs.x-road.global/Manuals/ig-ss_x-road_v6_security_server_installation_guide.html)). Large servers put the message log on a separate database server |
| Keys | Software token by default. An HSM via PKCS#11 is supported (`xroad-addon-hwtokens`) and recommended where the law requires keys in hardware ([IG-SS 2.10](https://docs.x-road.global/Manuals/ig-ss_x-road_v6_security_server_installation_guide.html)) |

**Availability.** There are two ways to keep a service available:

1. **Several independent Security Servers for one member.** When a provider has more than one Security Server offering the same service, X-Road spreads requests between them and redirects requests when one is offline ([UG-SS 1.1](https://docs.x-road.global/Manuals/ug-ss_x-road_6_security_server_user_guide.html)). This is the simplest option and the one this document recommends.
2. **A load-balanced cluster** of one primary and one or more secondary nodes behind an external load balancer ([IG-XLB](https://docs.x-road.global/Manuals/LoadBalancing/ig-xlb_x-road_external_load_balancer_installation_guide.html)). NIIS states its goal is "load balancing, not fault tolerance": messages being processed by a failed node are lost, configuration changes are possible only on the primary, and each node keeps its own message log. Use it when one server cannot carry the load.

**Message log defaults** ([UG-SS 11](https://docs.x-road.global/Manuals/ug-ss_x-road_6_security_server_user_guide.html)): records are kept in the database for 30 days (`keep-records-for`), archived every 6 hours into files of up to 32 MB in `/var/lib/xroad/`, and cleaned every 12 hours. Archives stay on the server unless an `archive-transfer-command` moves them away; in production, always transfer them to archive storage. Logging can be full, metadata only, or off; archives can be encrypted with GnuPG. Operational monitoring data is kept for 7 days.

### 3.4 Trust Services

X-Road needs four trust services. Use an existing accredited provider if the country has one; otherwise the operator or a national PKI must run them.

| Service | What it does | X-Road requirements |
| --- | --- | --- |
| Certification authority (CA) | Issues each Security Server's authentication certificate and each member's signing certificate | Approved by the operator on the Central Server. RSA keys by default; EC keys are supported since X-Road 7.6 ([IG-SS 3.7](https://docs.x-road.global/Manuals/ig-ss_x-road_v6_security_server_installation_guide.html)). ACME for automatic renewal is optional ([UG-SS 24](https://docs.x-road.global/Manuals/ug-ss_x-road_6_security_server_user_guide.html)) |
| OCSP responder | Confirms that certificates are not revoked | Security Servers query it over HTTP and need a "good" status to exchange messages. Must be available all the time |
| Timestamping authority (TSA) | Timestamps the message log, which makes it legal proof | Approved on the Central Server; Security Servers try the TSAs in order and fall back to the next ([UG-SS 10.3](https://docs.x-road.global/Manuals/ug-ss_x-road_6_security_server_user_guide.html)) |
| Time source | Correct time for all servers | NTP; timestamping needs a reliable source (GNSS receiver or national time service) |

If the country runs its own trust services, the hardware in section 5.2 is needed, and the CA must follow a certificate policy and practice statement (CP/CPS) audited against a recognized standard. These are general PKI practices, not X-Road requirements.

### 3.5 Certificates and Trust: Who Needs What

The CA issues certificates to the **Security Servers**, not to the Central Server. The Central Server signs the global configuration with its own keys and publishes which CA, OCSP responders and TSAs every Security Server must trust.

| Who | Holds | Comes from | Used for |
| --- | --- | --- | --- |
| Each Security Server | One **authentication certificate** | The CA | Identifies the Security Server: mutual TLS between Security Servers (ports 5500, 5577); registered with the Central Server |
| Each member on a Security Server | One **signing certificate** | The CA | Signs every message of that member, which makes the message log legal proof. A Security Server that hosts several members needs one per member, not one per subsystem |
| Central Server | **Global configuration signing keys** | Generated on the Central Server (in production, in an HSM) | Signs the global configuration; the public part is in the configuration anchor |
| Central Server | The **CA, OCSP and TSA certificates** | Uploaded by the operator | Approves the trust services for the whole instance |
| Every server | **TLS certificate** of the admin UI (port 4000) and, on a Security Server, of the internal interface (port 8443) | Self-signed by default | Use certificates from a trusted CA for these in production; self-signed TLS certificates "are not recommended for production use" ([IG-CS 2.7.1](https://docs.x-road.global/Manuals/ig-cs_x-road_6_central_server_installation_guide.html)) |

The **configuration anchor** is not a certificate and does not replace one. It is a file from the Central Server with the Central Server's addresses and the public key of the global configuration signature. A new Security Server needs it once, at installation, to trust the Central Server and download the global configuration.

The order of trust when a new Security Server joins:

1. The operator approves the CA, OCSP responders and TSAs on the Central Server; the global configuration publishes them.
2. The Security Server is installed with the **anchor**, trusts the Central Server and downloads the global configuration.
3. It generates its keys and gets an **authentication certificate** and a **signing certificate** from the approved **CA**: with ACME automatically, or by sending a certificate signing request (CSR) to the CA and importing the certificate it returns.
4. It registers the authentication certificate with the Central Server; the operator approves the registration.
5. It can now exchange messages: each message is signed with the signing certificate, sent over mutual TLS with the authentication certificate, and the certificates' status is checked with **OCSP**. Without a "good" OCSP status, a Security Server cannot exchange messages.

Certificates expire, so renewal is part of operations: with ACME the Security Server renews them automatically (14 days before expiry by default, [UG-SS 24](https://docs.x-road.global/Manuals/ug-ss_x-road_6_security_server_user_guide.html)); without ACME, the administrator repeats step 3 in time and monitoring alerts before expiry.

In this workshop, steps 1.3, 1.4 and 1.7 of the [Configuration Guide](configuration-guide.md) are step 1 and the Central Server keys; 2.1 and 3.1 are step 2; 2.4 and 3.4 (ACME) are step 3; 2.5 and 3.5 are step 4.

### 3.6 Supporting Systems

- **Monitoring:** health and metrics of every server, alerts for certificate expiry, OCSP status, global configuration age and disk space. X-Road offers environmental and operational monitoring data through its monitoring services.
- **Log collection:** service logs and audit logs (`/var/log/xroad/audit.log`) in central, tamper-evident storage.
- **Backups:** X-Road makes daily configuration backups and removes those older than 30 days ([UG-SS 13.3](https://docs.x-road.global/Manuals/ug-ss_x-road_6_security_server_user_guide.html)); copy them off the server, together with database backups.
- **Archive storage:** for message log archives, for as long as the law requires (often 5 to 10 years).

## 4. Capacity Sizing

Size each Security Server from its own traffic: both the consumer's and the provider's Security Server log every exchange. The sizing calculator in the portal (<http://localhost:8000/#materials>, **Production planning**) applies these formulas; its code is [`portal/html/assets/sizing.js`](../portal/html/assets/sizing.js).

### 4.1 Traffic

```text
exchanges per day = (transactions per day × X-Road calls per transaction
                     + new institutions × exchanges per institution per day)
                    × (1 + yearly growth) ^ years
busiest-hour rate = exchanges per day × share of the busiest hour ÷ 3600
design peak       = busiest-hour rate × 3            (bursts; estimate)
```

### 4.2 Disk

| Item | Formula *(estimate)* |
| --- | --- |
| Logged per exchange (full logging) | request + response + 10 KB of signatures, timestamps and metadata |
| Logged per exchange (metadata only) | 4 KB |
| Message log database | per day × days kept (default 30) × 1.5 for indexes and free space |
| Operational monitoring database | 1.5 KB × exchanges per day × 7 days × 1.5 |
| Local archive buffer | 7 days of archives (compressed to 35 %) until transferred |
| Archive storage per year | per day × 365 × 0.35, outside the Security Server |
| Server disk | 40 GB for OS, software and logs + the items above + 30 % free space, at least 100 GB |

### 4.3 Server Tiers *(estimate)*

| Tier | Design peak | CPU and memory | Setup |
| --- | --- | --- | --- |
| Small | under 10 exchanges per second | 2 vCPU, 8 GB RAM | One server carries the load; run two for availability |
| Medium | 10 to 50 per second | 4 vCPU, 16 GB RAM | Two Security Servers |
| Large | 50 to 200 per second | 8 vCPU, 32 GB RAM | Separate message log database server; load-balanced cluster |
| Very large | over 200 per second | 8+ vCPU and 32+ GB RAM per node | Cluster of several nodes, database cluster; size by load test |

### 4.4 Worked Example *(assumed numbers)*

Assumptions: DNTT handles 500 driver's license applications a day and checks 3 documents for each, so 1,500 exchanges a day. 20 % of the day's traffic falls in the busiest hour. Requests and responses are 2 KB each, logging is full, records stay 30 days in the database and archives are kept 7 years.

| Phase | Exchanges per day | Design peak | Tier | Disk per Security Server | Archive per year | Archive for 7 years |
| --- | --- | --- | --- | --- | --- | --- |
| Pilot: DNTT and DNRN | 1,500 | 0.25 per second | Small | 100 GB | 2.6 GB | 18 GB |
| Year 3: five more institutions with 5,000 exchanges a day each, 10 % growth a year | 35,300 | 5.9 per second | Small | 100 GB | 60 GB | 420 GB |
| National scale: 40 institutions with 20,000 exchanges a day each, 15 % growth for 5 years | 1.6 million | 269 per second | Very large | 1.4 TB | 2.7 TB | 19 TB |

The example shows the usual pattern: **CPU and memory are rarely the limit; message log storage is.** A ministry that is the main provider for many others (DNRN, as the civil registry, would be) carries far more traffic than a consumer, so size its Security Servers first.

## 5. Hardware Bill of Materials

What has to be bought or provisioned for the ecosystem to work. Virtual machines are fine for all servers; HSMs and firewalls are physical appliances or certified cloud HSM services. Sizes are *(estimates)* unless marked as the official minimum.

### 5.1 X-Road Operator

| Item | Quantity | Size | Purpose |
| --- | --- | --- | --- |
| Central Server node | 2 (two sites if possible) | 2 vCPU, 8 GB RAM, 100 GB | Global configuration, registration, management UI |
| Database server for the Central Server | 2 (primary and standby) | 2 vCPU, 8 GB RAM, 100 GB | PostgreSQL with streaming replication |
| Management Security Server | 2 | Small tier | Management services (registration requests) |
| Network HSM | 2 (one per site) | PKCS#11, FIPS 140-2/3 level 3 | Global configuration signing keys, operator Security Server keys |
| Monitoring and log server | 1 to 2 | 4 vCPU, 16 GB RAM, 500 GB | Metrics, alerts, central logs of the whole ecosystem |
| Time servers (NTP) | 2 | Appliance or small VM with a GNSS source | Time for all servers |
| Firewall | 1 pair per site | | Protects the Central Server and the management servers |
| Backup storage | 1 | Sized for configuration and database backups | Off-server copies |
| Test environment | 4 to 6 VMs | 2 vCPU, 4 to 8 GB RAM each | Test instance: Central Server, test CA, 2 to 3 Security Servers, as in this workshop |

### 5.2 Trust Services (only if run in the country)

Not needed when certificates, OCSP and timestamping are bought from an existing accredited provider.

| Item | Quantity | Size | Purpose |
| --- | --- | --- | --- |
| Offline root CA | 1, plus a cold spare | Air-gapped computer with a USB or PCIe HSM | Signs the issuing CA certificates; switched on a few times a year |
| Issuing CA server | 2 (active and standby) | 4 vCPU, 8 GB RAM, 200 GB | Issues authentication and signing certificates (optionally via ACME) |
| OCSP responder | 2, behind a load balancer | 2 vCPU, 4 GB RAM | Certificate status; queried by every Security Server |
| Timestamping authority | 2 | 2 vCPU, 4 GB RAM | Timestamps for the message logs |
| HSM for CA, OCSP and TSA keys | 2 network HSMs, plus the root CA HSM | FIPS 140-2/3 level 3 or Common Criteria certified | Keeps the private keys |
| Secure room and safe | 1 | | For the root CA and HSM backups |

### 5.3 Each Member Organization

| Item | Quantity | Size | Purpose |
| --- | --- | --- | --- |
| Security Server | 1 for consumers with non-critical use; 2 for providers and critical services | Tier from section 4.3 (Small for most ministries) | Exchanges messages for the organization's subsystems |
| HSM | Optional, 1 to 2 | PKCS#11 | Security Server keys, if the law requires hardware keys |
| Firewall | 1 pair (existing ones can be used) | | Lets only Security Servers reach each other; keeps ports 4000, 8080 and 8443 internal |
| Archive storage | 1 | Section 4.2, archive for the retention period | Message log archives |
| Load balancer | Only for a cluster | TCP with TLS passthrough and HTTP health checks | Spreads load over cluster nodes ([IG-XLB](https://docs.x-road.global/Manuals/LoadBalancing/ig-xlb_x-road_external_load_balancer_installation_guide.html)) |

### 5.4 Totals for the Example Phases *(estimate)*

| Phase | Operator | Trust services (if run locally) | Members | Security Servers in total |
| --- | --- | --- | --- | --- |
| Pilot: MTC and MOJ | 2 Central Server nodes, 2 database servers, 2 management Security Servers, 2 HSMs, monitoring | 7 servers and 3 HSMs | MTC: 1 Security Server; MOJ: 2 | 5 (incl. 2 management) |
| Year 3: 7 institutions | Same | Same | 2 Security Servers for providers, 1 for consumers: about 11 | about 13 |
| National scale: 40+ institutions | Same, monitoring grown | Same, OCSP scaled out if needed | About 63, several of them Large or clustered | about 65 |

Rule used here and in the calculator: MTC 1 and MOJ 2 Security Servers; new institutions are counted as half providers (2 Security Servers) and half consumers (1). Institutions hosted on another Security Server (section 8.1) need none.

The central part stays the same size as the ecosystem grows; growth is in the members' Security Servers and the archive storage.

## 6. Network and Firewall

From [IG-SS 2.2](https://docs.x-road.global/Manuals/ig-ss_x-road_v6_security_server_installation_guide.html) and [IG-CS 2.2](https://docs.x-road.global/Manuals/ig-cs_x-road_6_central_server_installation_guide.html):

| From | To | Port (TCP) | Purpose |
| --- | --- | --- | --- |
| Security Server | Other Security Servers | 5500, 5577 | Message exchange, OCSP responses between Security Servers |
| Security Server | Central Server | 80, 443 | Global configuration download |
| Security Server | Central Server | 4001 | Registration (authentication certificate) |
| Security Server | Management Security Server | 5500, 5577 | Management requests |
| Management Security Server | Central Server | 4002 | Management services |
| Security Server | OCSP responders and TSAs | 80, 443 (usually) | Certificate status, timestamps |
| ACME server | Security Server | 80 | ACME challenges (only if ACME is used) |
| Information systems (internal) | Own Security Server | 8080, 8443 | Consumer requests. Never open to the internet |
| Own Security Server | Provider information systems (internal) | 80, 443 or other | Service calls |
| Administrators (internal) | Security Server, Central Server | 4000 | Admin UI and REST API. "Must not be accessible from the internet" |

Use HTTPS (port 8443, connection type HTTPS) between information systems and Security Servers in production, and register the information systems' certificates on the Security Server.

## 7. Environments

Run at least two separate X-Road instances, each with its own Central Server, trust services and instance code:

- **Test** (for example `TL-TEST`): for developers and acceptance tests; test CA allowed; small VMs, as in this workshop.
- **Production** (for example `TL`): accredited certificates only; the full setup of section 5.

Members connect a test Security Server to the test instance and a production Security Server to the production instance. Services are tested in the test instance before they are published in production.

## 8. Expansion to More Ministries and Institutions

The ecosystem is built to grow: each new institution adds its own Security Server and subsystems; nothing changes on the existing members.

### 8.1 Ways for an institution to connect

| Model | When to use it | Hardware for the institution |
| --- | --- | --- |
| Own Security Server | Ministries and large institutions; providers of important services | 1 to 2 Security Servers (section 5.3) |
| Subsystem on its ministry's Security Server | A directorate or agency under a ministry, like DNTT under MTC | None: the ministry's Security Server hosts its subsystem |
| Hosted Security Server | Small institutions without a data center; the operator or a trusted ministry runs the Security Server for them | None; the host sizes for all hosted members |

A Security Server can serve several subsystems of its owner and of other members, so not every institution needs its own server.

### 8.2 Onboarding steps

1. **Agreement:** the institution signs the operator's terms of membership and data exchange agreements with the providers it will use.
2. **Member registration:** the operator registers the institution as a member with a member class (`GOV` for government; `COM` and `NGO` can be added for companies and organizations) and a stable member code, for example its official registration number.
3. **Security Server:** the institution installs a Security Server (or uses a hosted one), gets certificates from an approved CA and registers it with the Central Server.
4. **Subsystems:** one subsystem per information system, for example `DNTT`, `DNRN`.
5. **Services:** providers publish services by following the [Service Development Guidelines](service-development-guidelines.md) and grant access per service.
6. **Test, then production:** everything is tested in the test instance first.

### 8.3 Planning for growth

- **Size the providers first.** Base registries (civil registry, tax, business register) are called by everyone. Use the calculator with all their future consumers.
- **Plan archive storage for the retention period**, not only the first year.
- **The central part scales well:** a two-node Central Server cluster serves the whole country. Add operator staff, monitoring capacity and a service catalog as members join.
- **Keep naming rules** for member codes, subsystems and services from the start; they cannot be changed easily later.
- **Cross-border exchange:** X-Road instances can be federated, so later exchange with other countries' X-Road ecosystems does not need a new architecture.

## 9. Roles and Responsibilities

| Role | Responsible for |
| --- | --- |
| X-Road operator | Central Server, management services, member registration, approving trust services, global configuration, monitoring of the ecosystem, test instance, support for members |
| Trust service provider | Certificates, OCSP, timestamping, their availability and audit |
| Member's Security Server administrator | Installing and updating the Security Server, certificates, backups, archive transfer, access rights, firewall |
| Member's service developers | Building services and clients to the [Service Development Guidelines](service-development-guidelines.md) |
| Data owner (for example DNRN) | Deciding which consumers get access to which service, and on what legal basis |

## 10. Go-Live Checklist

- [ ] Separate test and production instances, each with its own instance code.
- [ ] Central Server: two nodes, replicated database, signing keys in an HSM, time synchronized.
- [ ] Trust services: accredited CA, OCSP and TSA approved on the Central Server, each available twice.
- [ ] Security Servers sized with the calculator for the planned traffic, two for providers of critical services.
- [ ] Message log archives transferred off the servers and kept for the legal retention period.
- [ ] Firewall rules as in section 6; ports 4000, 8080 and 8443 not reachable from outside.
- [ ] HTTPS between information systems and Security Servers.
- [ ] Monitoring and alerts for certificates, OCSP, global configuration, disk space and services.
- [ ] Backups of configuration and databases, with a tested restore.
- [ ] Load test of the busiest provider at the design peak.
- [ ] Onboarding process, agreements and naming rules for new members written down.

## 11. Sources

NIIS X-Road 7 documentation, as read on 2026-12-04:

- IG-SS, Security Server Installation Guide for Ubuntu: <https://docs.x-road.global/Manuals/ig-ss_x-road_v6_security_server_installation_guide.html>
- IG-CS, Central Server Installation Guide: <https://docs.x-road.global/Manuals/ig-cs_x-road_6_central_server_installation_guide.html>
- IG-CSHA, Central Server High Availability Installation Guide: <https://docs.x-road.global/Manuals/ig-csha_x-road_6_ha_installation_guide.html>
- IG-XLB, Security Server External Load Balancer Installation Guide: <https://docs.x-road.global/Manuals/LoadBalancing/ig-xlb_x-road_external_load_balancer_installation_guide.html>
- UG-SS, Security Server User Guide: <https://docs.x-road.global/Manuals/ug-ss_x-road_6_security_server_user_guide.html>

Production sizes, tiers, formulas and the hardware quantities are planning estimates of this workshop, not NIIS figures.
