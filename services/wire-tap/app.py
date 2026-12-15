"""Shows what travels on the network for one X-Road exchange. Demo only.

Two copies run, one beside each Security Server (sharing its network, see
compose.yaml). Each listens to two kinds of traffic of its own server:

  port 8080   plain HTTP between an information system and the Security Server
              (DNTT -> ss-mtc) or between the Security Server and the
              information system (ss-moj -> DNRN)
  port 5500   the encrypted connection between the two Security Servers

  GET /exchange/{X-Road message ID}                       at ss-mtc
  GET /exchange/{id}?conn=ip:port&from=...&to=...         at ss-moj, same connection

It only listens: it holds no keys, so it cannot decrypt anything, and it
changes nothing. The last packets are kept in memory, never on disk. Never run
it beside a real Security Server: port 8080 carries readable personal data.

Python standard library only.
"""
import base64
import collections
import hashlib
import json
import os
import re
import socket
import struct
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

PLAIN, SECURE = 8080, 5500
KEEP_SECONDS = 600
KEEP_BYTES = 8 * 1024 * 1024
MAX_SHOWN = 256 * 1024     # per direction of one exchange
MESSAGE_ID = re.compile(r"[A-Za-z0-9._:-]{8,100}")
TLS_VERSIONS = {0x0304: "TLS 1.3", 0x0303: "TLS 1.2"}
CIPHERS = {0x1301: "TLS_AES_128_GCM_SHA256", 0x1302: "TLS_AES_256_GCM_SHA384", 0x1303: "TLS_CHACHA20_POLY1305_SHA256",
           0xC02F: "ECDHE_RSA_AES_128_GCM_SHA256", 0xC030: "ECDHE_RSA_AES_256_GCM_SHA384",
           0xC02B: "ECDHE_ECDSA_AES_128_GCM_SHA256", 0xC02C: "ECDHE_ECDSA_AES_256_GCM_SHA384"}

# One TCP segment with data. client: "ip:port" of the side that opened the
# connection; up: True from client to server.
Segment = collections.namedtuple("Segment", "time client port up seq data")


def parse_frame(frame, when):
    """Ethernet frame -> Segment, or None when it is not traffic to show."""
    if len(frame) < 54 or frame[12:14] != b"\x08\x00" or frame[23] != 6:
        return None
    ip = 14
    header = (frame[ip] & 15) * 4
    total = struct.unpack_from("!H", frame, ip + 2)[0] or len(frame) - ip  # 0: large segment offload
    tcp = ip + header
    if len(frame) < tcp + 20:
        return None
    src, dst, seq = struct.unpack_from("!HHI", frame, tcp)
    data = frame[tcp + (frame[tcp + 12] >> 4) * 4: ip + total]
    if not data:
        return None
    for port in (PLAIN, SECURE):
        if dst == port or src == port:
            up = dst == port
            address, number = (frame[ip + 12: ip + 16], src) if up else (frame[ip + 16: ip + 20], dst)
            return Segment(when, f"{socket.inet_ntoa(address)}:{number}", port, up, seq, bytes(data))
    return None


class Store:
    """The last segments, oldest first."""

    def __init__(self):
        self.lock = threading.Lock()
        self.segments = collections.deque()
        self.size = 0
        self.tls = collections.OrderedDict()  # client -> {version, cipher}

    def add(self, seg):
        with self.lock:
            self.segments.append(seg)
            self.size += len(seg.data)
            while self.segments and (self.size > KEEP_BYTES or seg.time - self.segments[0].time > KEEP_SECONDS):
                self.size -= len(self.segments.popleft().data)
            # The server's hello names the TLS version and cipher. It is sent
            # once, when a connection opens, so it is remembered here.
            if seg.port == SECURE and not seg.up:
                found = server_hello(seg.data)
                if found:
                    self.tls[seg.client] = found
                    while len(self.tls) > 200:
                        self.tls.popitem(last=False)

    def select(self, port):
        with self.lock:
            return [s for s in self.segments if s.port == port]


def server_hello(data):
    if len(data) < 46 or data[0] != 22 or data[5] != 2:
        return None
    try:
        version = struct.unpack_from("!H", data, 9)[0]
        at = 43 + 1 + data[43]
        cipher = struct.unpack_from("!H", data, at)[0]
        at += 3
        end = at + 2 + struct.unpack_from("!H", data, at)[0]
        at += 2
        while at + 4 <= end:
            kind, size = struct.unpack_from("!HH", data, at)
            if kind == 43:  # supported_versions: how TLS 1.3 says its version
                version = struct.unpack_from("!H", data, at + 4)[0]
            at += 4 + size
    except (struct.error, IndexError):
        return None
    return {"version": TLS_VERSIONS.get(version, hex(version)), "cipher": CIPHERS.get(cipher, hex(cipher))}


def join(segments):
    """The bytes of one direction in order, without retransmissions."""
    if not segments:
        return b""
    base = segments[0].seq
    # Sequence numbers wrap at 2^32; compare them relative to the first one.
    offset = lambda s: (s.seq - base + 2 ** 31) % 2 ** 32 - 2 ** 31
    out, at = b"", None
    for s in sorted(segments, key=offset):
        start = offset(s)
        at = start if at is None else at
        if start + len(s.data) <= at:
            continue
        out += s.data[max(0, at - start):]
        at = start + len(s.data)
    return out


def exchanges(segments):
    """Splits the segments of one connection into request/response pairs."""
    current = []
    for s in segments:
        if s.up and any(not x.up for x in current):
            yield current
            current = []
        current.append(s)
    if current:
        yield current


def by_client(segments):
    groups = collections.OrderedDict()
    for s in segments:
        groups.setdefault(s.client, []).append(s)
    return groups


def sides(segments):
    return join([s for s in segments if s.up]), join([s for s in segments if not s.up])


def find_plain(store, message_id):
    """The plain HTTP exchange whose headers carry this X-Road message ID."""
    needle = re.compile(rb"(?im)^x-road-id:[ \t]*" + re.escape(message_id.encode()) + rb"[ \t]*\r?$")
    for segments in by_client(store.select(PLAIN)).values():
        for pair in exchanges(segments):
            request, response = sides(pair)
            if needle.search(request.split(b"\r\n\r\n")[0]) or needle.search(response.split(b"\r\n\r\n")[0]):
                return {"from": pair[0].time, "to": pair[-1].time, "request": request, "response": response}
    return None


def find_secure(store, start, end, conn=None):
    """The encrypted exchange between the two times. Without conn: the first
    connection on which application data was sent after start."""
    window = [s for s in store.select(SECURE) if start <= s.time <= end]
    for client, segments in by_client(window).items():
        if conn and client != conn:
            continue
        request, response = sides(segments)
        if request and response:
            return {"conn": client, "request": request, "response": response, "tls": store.tls.get(client)}
    return None


def records(data):
    """TLS record types and sizes, e.g. [["application data", 1432]]."""
    names = {20: "change cipher spec", 21: "alert", 22: "handshake", 23: "application data"}
    out, at = [], 0
    while at + 5 <= len(data) and data[at] in names and data[at + 1] == 3:
        size = struct.unpack_from("!H", data, at + 3)[0]
        out.append([names[data[at]], size])
        at += 5 + size
    return out


def describe(data, secure=False):
    out = {"bytes": len(data), "sha256": hashlib.sha256(data).hexdigest(),
           "data": base64.b64encode(data[:MAX_SHOWN]).decode(), "complete": len(data) <= MAX_SHOWN}
    if secure:
        out["records"] = records(data)
    return out


def exchange(store, message_id, conn=None, start=None, end=None):
    plain = find_plain(store, message_id)
    if not plain:
        return None
    secure = find_secure(store, plain["from"] if start is None else start, plain["to"] if end is None else end, conn)
    return {
        "server": os.environ.get("SERVER_NAME", ""), "messageId": message_id,
        "from": plain["from"], "to": plain["to"],
        "plain": {k: describe(plain[k]) for k in ("request", "response")},
        "secure": secure and {"conn": secure["conn"], "tls": secure["tls"],
                              **{k: describe(secure[k], True) for k in ("request", "response")}},
    }


def capture(store):
    sock = socket.socket(socket.AF_PACKET, socket.SOCK_RAW, socket.htons(3))  # every protocol, in and out
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, 4 * 1024 * 1024)
    sock.bind((os.environ.get("INTERFACE", "eth0"), 0))
    while True:
        frame = sock.recv(262144)
        seg = parse_frame(frame, time.time())
        if seg:
            store.add(seg)


STORE = Store()


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        url = urlsplit(self.path)
        if url.path == "/health":
            return self.reply(200, {"status": "UP"})
        match = re.fullmatch(r"/exchange/(.+)", url.path)
        if not match or not MESSAGE_ID.fullmatch(match.group(1)):
            return self.reply(404, {"error": "NOT_FOUND"})
        q = {k: v[0] for k, v in parse_qs(url.query).items()}
        try:
            start, end = (float(q[k]) if k in q else None for k in ("from", "to"))
        except ValueError:
            return self.reply(400, {"error": "INVALID_REQUEST"})
        found = exchange(STORE, match.group(1), q.get("conn"), start, end)
        if not found:
            return self.reply(404, {"error": "NOT_CAPTURED", "message": "No captured exchange with this message ID"})
        return self.reply(200, found)

    def reply(self, status, body):
        data = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *args):
        pass


def run_capture():
    try:
        capture(STORE)
    except Exception as exc:  # noqa: BLE001 - without the capture the service is useless: let Docker restart it
        print(f"capture stopped: {exc}", flush=True)
        os._exit(1)


if __name__ == "__main__":
    threading.Thread(target=run_capture, daemon=True).start()
    ThreadingHTTPServer(("", int(os.environ.get("PORT", "9100"))), Handler).serve_forever()
