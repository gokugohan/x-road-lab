import base64
import socket
import struct
import unittest

import app

ID = "TEST-1234-abcd"


def frame(src, dst, seq, data, offload=False):
    (sip, sport), (dip, dport) = src, dst
    ip = struct.pack("!BBHHHBBH4s4s", 0x45, 0, 0 if offload else 40 + len(data), 0, 0, 64, 6, 0,
                     socket.inet_aton(sip), socket.inet_aton(dip))
    tcp = struct.pack("!HHIIBBHHH", sport, dport, seq % 2 ** 32, 0, 5 << 4, 24, 0, 0, 0)
    return b"\0" * 12 + b"\x08\x00" + ip + tcp + data


APP, MTC, MOJ = ("10.0.0.1", 40000), ("10.0.0.2", 8080), ("10.0.0.3", 5500)
OUT = ("10.0.0.2", 50000)
REQUEST = b'POST /r1/x HTTP/1.1\r\nX-Road-Client: A\r\n\r\n{"n":"P1000017"}'
RESPONSE = b"HTTP/1.1 200 OK\r\nX-Road-Id: " + ID.encode() + b"\r\n\r\n{}"
CIPHER_UP = b"\x17\x03\x03\x00\x04\x9f\x01\x02\x03"
CIPHER_DOWN = b"\x17\x03\x03\x00\x02\xaa\xbb"


class Tests(unittest.TestCase):
    def setUp(self):
        self.store = app.Store()
        self.now = 1000.0

    def add(self, *args, **kw):
        self.now += 0.01
        seg = app.parse_frame(frame(*args, **kw), self.now)
        if seg:
            self.store.add(seg)

    def one_exchange(self):
        self.add(APP, MTC, 1, REQUEST)
        self.add(OUT, MOJ, 2 ** 32 - 3, CIPHER_UP[:5])       # the sequence number wraps
        self.add(OUT, MOJ, 2, CIPHER_UP[5:], offload=True)
        self.add(OUT, MOJ, 2 ** 32 - 3, CIPHER_UP[:5])       # retransmission
        self.add(MOJ, OUT, 7, CIPHER_DOWN)
        self.add(MTC, APP, 1, RESPONSE)

    def test_finds_both_sides_of_an_exchange(self):
        self.add(APP, MTC, 1, b"GET /other HTTP/1.1\r\n\r\n")  # an earlier exchange on the same connection
        self.add(OUT, MOJ, 900, b"\x17\x03\x03\x00\x01\x00")
        self.add(MTC, APP, 1, b"HTTP/1.1 200 OK\r\nX-Road-Id: TEST-other-one\r\n\r\n")
        self.one_exchange()
        x = app.exchange(self.store, ID)
        data = lambda part, side: base64.b64decode(x[part][side]["data"])
        self.assertEqual(data("plain", "request"), REQUEST)
        self.assertEqual(data("plain", "response"), RESPONSE)
        self.assertEqual(data("secure", "request"), CIPHER_UP)
        self.assertEqual(data("secure", "response"), CIPHER_DOWN)
        self.assertEqual(x["secure"]["request"]["records"], [["application data", 4]])
        self.assertEqual(x["secure"]["conn"], "10.0.0.2:50000")
        self.assertIsNone(app.exchange(self.store, ID, conn="10.9.9.9:1")["secure"])

    def test_unknown_id_and_id_in_a_body(self):
        self.one_exchange()
        self.assertIsNone(app.exchange(self.store, "TEST-unknown"))
        self.add(APP, MTC, 500, b"POST / HTTP/1.1\r\n\r\nX-Road-Id: TEST-in-body-1\r\n")
        self.assertIsNone(app.exchange(self.store, "TEST-in-body-1"))

    def test_other_traffic_is_ignored(self):
        self.assertIsNone(app.parse_frame(frame(APP, ("10.0.0.2", 4000), 1, b"admin UI"), 1))
        self.assertIsNone(app.parse_frame(frame(APP, MTC, 1, b""), 1))
        self.assertIsNone(app.parse_frame(b"\0" * 80, 1))

    def test_old_packets_are_dropped(self):
        self.one_exchange()
        self.now += app.KEEP_SECONDS + 5
        self.add(APP, MTC, 900, b"x")
        self.assertEqual((len(self.store.segments), self.store.size), (1, 1))

    def test_server_hello(self):
        ext = struct.pack("!HHH", 43, 2, 0x0304)
        body = struct.pack("!H", 0x0303) + b"\0" * 32 + b"\0" + struct.pack("!HB", 0x1302, 0) + struct.pack("!H", len(ext)) + ext
        hello = b"\x16\x03\x03" + struct.pack("!H", len(body) + 4) + b"\x02" + struct.pack("!I", len(body))[1:] + body
        self.assertEqual(app.server_hello(hello), {"version": "TLS 1.3", "cipher": "TLS_AES_256_GCM_SHA384"})
        self.assertIsNone(app.server_hello(CIPHER_DOWN * 20))


if __name__ == "__main__":
    unittest.main()
