# Wire Tap (Demo Only)

Shows the audience of the live demo what really travels on the network. Two copies run, `wire-mtc` beside `ss-mtc` and `wire-moj` beside `ss-moj`. The portal shows their captures in **Live demo → On the wire** (<http://localhost:8300/#demo>), and the DNTT app on its [company transport license](http://localhost:8100/transport-license) page.

| Place | Port | What it captures |
| --- | --- | --- |
| DNTT → `ss-mtc` | 8080 | The readable request and answer (plain HTTP inside the ministry) |
| `ss-mtc` → `ss-moj` | 5500 | The same message encrypted with TLS, seen at both ends |
| `ss-moj` → DNRN | 8080 | The readable request and answer again |

The portal searches every captured byte for the document number, the name and the date of birth, and compares the SHA-256 of the encrypted bytes at the two ends.

> **Never run this beside a real Security Server.** It sees the readable messages on port 8080, with personal data. It is safe here because all data is fictional and the API can be reached only from the Docker network and, through the portal, from this computer.

## How It Works

- Each copy shares the network of its Security Server (`network_mode: service:...`) and has one capability, `NET_RAW`. It only listens, on ports 8080 and 5500.
- It holds no keys and cannot decrypt the TLS traffic.
- Captured packets stay in memory for 10 minutes (8 MB at most) and are never written to disk.
- `ss-mtc` finds an exchange by its X-Road message ID in the readable part, then takes the encrypted connection used in the same moment. `ss-moj` is asked for the same connection.

## What to Say in a Presentation

- The encrypted bytes cannot be turned back into text on screen: the keys exist only inside the two Security Servers, for one connection.
- The Security Servers themselves do see the readable message. X-Road protects the way between the institutions. Inside each ministry, use HTTPS in production.
- The encrypted message is much larger than the request, because X-Road adds its signature and the certificate status.
- Encryption and signature are different things: encryption hides the message on the way, the signature proves later who sent it and that nobody changed it.
- When a connection opens, the two servers exchange their certificates. Those are public and can be recognized in the first bytes; the panel starts at the first encrypted record.

## API

`GET /exchange/{X-Road message ID}`, on port 9100 of each Security Server's network. The portal forwards it at `/demo/wire/mtc/` and `/demo/wire/moj/`.

## Development

```bash
docker compose build wire-mtc
docker run --rm --network none xroad-workshop/wire-tap:1.0 python -m unittest
```
