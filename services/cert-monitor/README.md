# Certificate monitor

Read-only service behind the **Certificates** page of the portal (<http://localhost:8300/#certificates>). Every 30 seconds it combines:

| Source | Tells |
|---|---|
| CA records (`index.txt`, `newcerts/`) | Every certificate issued, and revocations |
| OCSP responder (`http://ca:8888`) | The status Security Servers get right now |
| Global configuration (`http://cs/internalconf?version=6`) | Registered authentication certificates, members and approved trust services |

API, base URL `http://localhost:8300/certificates`: `GET /api/v1/` (endpoint list), `GET /api/v1/certificates`.

## Rules

- **In use**: a registered authentication certificate, the newest sign certificate of a registered member, or an approved trust service. Certificates that are replaced or not in use never ask for action.
- **Long-lived certificates** follow the proposed times of the certificate SOP: *Plan renewal* at 90 days, *Renew now* at 60, *Expires soon* (red) at 30.
- **Short-lived certificates** (90 days or less, ACME) are renewed by the Security Server about 3 days before expiry: *Renewal due* at 3 days, *Renewal overdue* (red) at 2.
- Expired, revoked or unknown to OCSP while in use is always red.

## Limits

- The sign certificate in use is inferred (newest of the member); the Security Server's own key list is not read.
- The signature of the global configuration is not verified. It is downloaded inside the Docker network.
- Certificates the CA did not issue, such as the TLS certificates of the admin interfaces, are not covered.

Tests: `python -m unittest` (needs `cryptography`).
