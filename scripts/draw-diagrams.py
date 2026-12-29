"""Draws docs/ecosystem-architecture.svg and docs/network-topology.svg.
Run:  python3 scripts/draw-diagrams.py"""
import os
from html import escape

INK, INK2, MUTED, BORDER = "#1d2021", "#3d4245", "#5c6165", "#b9b3a7"
ACCENT, ACCENT_SOFT, MARK, MARK_SOFT = "#9b1c1f", "#fbf1ef", "#ffd34d", "#fff6d9"
FONT = "Segoe UI, Helvetica, Arial, sans-serif"


class Svg:
    def __init__(self, w, h, title, desc, icons=False):
        self.w, self.h, self.icons = w, h, icons
        self.out = [
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" font-family="{FONT}" role="img" aria-labelledby="t d">',
            f'<title id="t">{escape(title)}</title><desc id="d">{escape(desc)}</desc>',
            '<defs><marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">'
            f'<path d="M0,0 L10,5 L0,10 z" fill="{INK}"/></marker>'
            '<marker id="arr-r" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">'
            f'<path d="M0,0 L10,5 L0,10 z" fill="{ACCENT}"/></marker>'
            '<marker id="arr-b" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">'
            f'<path d="M0,0 L10,5 L0,10 z" fill="#24527d"/></marker></defs>',
            f'<rect width="{w}" height="{h}" fill="#ffffff"/>',
        ]

    def add(self, s):
        self.out.append(s)

    def text(self, x, y, s, size=12, weight=400, fill=INK, anchor="start", italic=False):
        st = ' font-style="italic"' if italic else ""
        self.add(f'<text x="{x}" y="{y}" font-size="{size}" font-weight="{weight}" fill="{fill}" text-anchor="{anchor}"{st}>{escape(s)}</text>')

    def lines(self, x, y, items, size=11, fill=INK2, gap=None, anchor="start", weight=400):
        gap = gap or size + 3
        for i, s in enumerate(items):
            self.text(x, y + i * gap, s, size, weight, fill, anchor)

    def rect(self, x, y, w, h, fill="#fff", stroke=INK, sw=1.2, rx=3, dash=None):
        d = f' stroke-dasharray="{dash}"' if dash else ""
        self.add(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"{d}/>')

    def line(self, pts, stroke=INK, sw=1.4, dash=None, arrow=None, start_arrow=False):
        d = f' stroke-dasharray="{dash}"' if dash else ""
        a = f' marker-end="url(#{arrow})"' if arrow else ""
        sa = f' marker-start="url(#{arrow})"' if (arrow and start_arrow) else ""
        p = " ".join(f"{x},{y}" for x, y in pts)
        self.add(f'<polyline points="{p}" fill="none" stroke="{stroke}" stroke-width="{sw}"{d}{a}{sa}/>')

    # ---- Device icons: (x, y) is the top-left corner, z the size of the square -------------------
    def icon(self, kind, x, y, z=56):
        a = self.add
        if kind == "server":
            a(f'<rect x="{x}" y="{y}" width="{z}" height="{z}" rx="{z*.08}" fill="#ffffff" stroke="{INK}" stroke-width="1.6"/>')
            for i in range(3):
                yy = y + z * (.12 + i * .28)
                a(f'<rect x="{x+z*.1}" y="{yy}" width="{z*.8}" height="{z*.2}" rx="2" fill="#ecebe6" stroke="{INK2}" stroke-width="1"/>')
                a(f'<rect x="{x+z*.18}" y="{yy+z*.08}" width="{z*.36}" height="{z*.04}" fill="{INK2}"/>')
                a(f'<circle cx="{x+z*.78}" cy="{yy+z*.1}" r="{z*.04}" fill="#2f8a3a"/>')
        elif kind == "firewall":
            a(f'<rect x="{x}" y="{y+z*.15}" width="{z}" height="{z*.7}" rx="3" fill="{ACCENT}"/>')
            for i in range(1, 4):
                yy = y + z * .15 + i * z * .175
                a(f'<line x1="{x}" y1="{yy}" x2="{x+z}" y2="{yy}" stroke="#ffffff" stroke-width="1.6"/>')
            for r in range(4):
                off = 0 if r % 2 == 0 else z * .17
                for c in range(3):
                    xx = x + off + z * (.33 * c + .17)
                    if x < xx < x + z:
                        yy = y + z * .15 + r * z * .175
                        a(f'<line x1="{xx}" y1="{yy}" x2="{xx}" y2="{yy+z*.175}" stroke="#ffffff" stroke-width="1.6"/>')
        elif kind == "switch":
            a(f'<rect x="{x}" y="{y+z*.22}" width="{z}" height="{z*.56}" rx="4" fill="#24527d"/>')
            m = y + z * .5
            a(f'<path d="M{x+z*.22},{m-z*.09} H{x+z*.78} M{x+z*.66},{m-z*.19} L{x+z*.78},{m-z*.09} L{x+z*.66},{m+z*.01}" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>')
            a(f'<path d="M{x+z*.78},{m+z*.11} H{x+z*.22} M{x+z*.34},{m+z*.01} L{x+z*.22},{m+z*.11} L{x+z*.34},{m+z*.21}" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>')
        elif kind == "hsm":
            a(f'<rect x="{x}" y="{y}" width="{z}" height="{z}" rx="{z*.08}" fill="{INK}"/>')
            a(f'<path d="M{x+z*.36},{y+z*.47} V{y+z*.36} a{z*.14},{z*.14} 0 0 1 {z*.28},0 V{y+z*.47}" fill="none" stroke="{MARK}" stroke-width="{z*.06}"/>')
            a(f'<rect x="{x+z*.28}" y="{y+z*.46}" width="{z*.44}" height="{z*.32}" rx="3" fill="{MARK}"/>')
            a(f'<circle cx="{x+z*.5}" cy="{y+z*.6}" r="{z*.045}" fill="{INK}"/>')
        elif kind == "clock":
            a(f'<rect x="{x}" y="{y}" width="{z}" height="{z}" rx="{z*.08}" fill="{MARK_SOFT}" stroke="#b38600" stroke-width="1.6"/>')
            a(f'<circle cx="{x+z*.5}" cy="{y+z*.55}" r="{z*.28}" fill="#fff" stroke="{INK}" stroke-width="1.8"/>')
            a(f'<path d="M{x+z*.5},{y+z*.38} V{y+z*.55} L{x+z*.62},{y+z*.63}" fill="none" stroke="{INK}" stroke-width="1.8" stroke-linecap="round"/>')
            a(f'<path d="M{x+z*.86},{y} V{y-z*.3} M{x+z*.74},{y-z*.42} L{x+z*.86},{y-z*.3} L{x+z*.98},{y-z*.42}" fill="none" stroke="#b38600" stroke-width="1.6"/>')
        elif kind == "storage":
            for i in range(3):
                yy = y + i * z * .32
                a(f'<rect x="{x}" y="{yy}" width="{z}" height="{z*.28}" rx="3" fill="#e6f2e6" stroke="#2f6b2f" stroke-width="1.4"/>')
                for k in range(4):
                    a(f'<rect x="{x+z*(.1+k*.17)}" y="{yy+z*.08}" width="{z*.12}" height="{z*.12}" rx="1" fill="#2f6b2f"/>')
        elif kind == "globe":
            r = z / 2; cx, cy = x + r, y + r
            a(f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="#24527d"/>')
            a(f'<ellipse cx="{cx}" cy="{cy}" rx="{r*.42}" ry="{r*.92}" fill="none" stroke="#fff" stroke-width="1.5"/>')
            a(f'<path d="M{cx-r*.92},{cy} H{cx+r*.92} M{cx-r*.75},{cy-r*.5} H{cx+r*.75} M{cx-r*.75},{cy+r*.5} H{cx+r*.75} M{cx},{cy-r*.92} V{cy+r*.92}" stroke="#fff" stroke-width="1.5"/>')
        elif kind == "building":
            a(f'<path d="M{x},{y+z*.32} L{x+z*.5},{y+z*.04} L{x+z},{y+z*.32} Z" fill="{INK}"/>')
            for i in range(4):
                a(f'<rect x="{x+z*(.12+i*.21)}" y="{y+z*.38}" width="{z*.12}" height="{z*.42}" fill="{INK}"/>')
            a(f'<rect x="{x}" y="{y+z*.84}" width="{z}" height="{z*.12}" fill="{INK}"/>')
        elif kind == "laptop":
            a(f'<rect x="{x+z*.12}" y="{y+z*.18}" width="{z*.76}" height="{z*.48}" rx="3" fill="#fff" stroke="{INK}" stroke-width="1.8"/>')
            a(f'<path d="M{x},{y+z*.74} H{x+z} L{x+z*.92},{y+z*.82} H{x+z*.08} Z" fill="{INK}"/>')
        elif kind == "safe":
            a(f'<rect x="{x}" y="{y}" width="{z}" height="{z}" rx="4" fill="#ecebe6" stroke="{INK}" stroke-width="1.8"/>')
            a(f'<circle cx="{x+z*.5}" cy="{y+z*.5}" r="{z*.2}" fill="#fff" stroke="{INK}" stroke-width="1.8"/>')
            a(f'<path d="M{x+z*.5},{y+z*.3} V{y+z*.42}" stroke="{INK}" stroke-width="1.8"/>')
        elif kind == "power":
            a(f'<rect x="{x}" y="{y+z*.15}" width="{z}" height="{z*.7}" rx="4" fill="{ACCENT_SOFT}" stroke="{ACCENT}" stroke-width="1.4"/>')
            a(f'<path d="M{x+z*.56},{y+z*.24} L{x+z*.38},{y+z*.53} H{x+z*.52} L{x+z*.44},{y+z*.76} L{x+z*.64},{y+z*.45} H{x+z*.5} Z" fill="{ACCENT}"/>')
        elif kind == "db":
            rx, ry = z * .4, z * .12
            cx = x + z / 2
            a(f'<path d="M{cx-rx},{y+z*.18} V{y+z*.82} A{rx},{ry} 0 0 0 {cx+rx},{y+z*.82} V{y+z*.18}" fill="#ffffff" stroke="{INK}" stroke-width="1.6"/>')
            a(f'<path d="M{cx-rx},{y+z*.4} A{rx},{ry} 0 0 0 {cx+rx},{y+z*.4} M{cx-rx},{y+z*.61} A{rx},{ry} 0 0 0 {cx+rx},{y+z*.61}" fill="none" stroke="{INK2}" stroke-width="1.2"/>')
            a(f'<ellipse cx="{cx}" cy="{y+z*.18}" rx="{rx}" ry="{ry}" fill="#ecebe6" stroke="{INK}" stroke-width="1.6"/>')
        elif kind == "cloud":
            a(f'<path d="M{x+z*.25},{y+z*.8} a{z*.2},{z*.2} 0 0 1 0,-{z*.4} a{z*.25},{z*.25} 0 0 1 {z*.45},-{z*.12} a{z*.2},{z*.2} 0 0 1 {z*.3},{z*.2} a{z*.16},{z*.16} 0 0 1 0,{z*.32} Z" fill="#e3ecf7" stroke="#24527d" stroke-width="1.6"/>')

    def save(self, path):
        self.add("</svg>")
        open(path, "w", encoding="utf-8").write("\n".join(self.out) + "\n")


BLUE, GREEN = "#24527d", "#2f6b2f"


def label(s, x, y, txt, fill=INK2, size=11.5, bg="#ffffff"):
    w = 6.4 * len(txt) + 12
    s.rect(x - w / 2, y - 13, w, 18, bg, "none", 0, 3)
    s.text(x, y, txt, size, 600, fill, "middle")


def node(s, kind, cx, y, name, sub=(), z=50, color=INK):
    s.icon(kind, cx - z / 2, y, z)
    s.text(cx, y + z + 17, name, 13, 700, color, "middle")
    s.lines(cx, y + z + 32, sub, 11.5, INK2, 14, "middle")


def panel(s, x, y, w, h, title, sub, fill, stroke, dash=None):
    s.rect(x, y, w, h, fill, stroke, 1.6, 10, dash)
    s.text(x + 20, y + 29, title, 17, 700, stroke)
    s.text(x + 20, y + 48, sub, 12.5, 400, MUTED)


def legend(s, y, items):
    x = 30
    for color, dash, txt in items:
        s.line([(x, y - 4), (x + 34, y - 4)], color, 2.4, dash)
        s.text(x + 42, y, txt, 12.5, 400, INK2)
        x += 76 + 6.6 * len(txt)


def architecture(path):
    s = Svg(1500, 850, "X-Road ecosystem architecture",
            "The X-Road operator runs two Central Servers with a replicated database, two management Security Servers and monitoring. "
            "The trust service provider runs the offline root CA, issuing CA, OCSP responders and timestamping. The consumer and the provider "
            "each run Security Servers that exchange messages directly, without passing through the Central Server.")
    s.text(30, 38, "X-Road ecosystem architecture", 24, 700)
    s.text(30, 62, "Messages travel directly between Security Servers. The central services distribute trust; they never carry messages.", 13.5, 400, MUTED)
    r = 170
    panel(s, 30, 86, 710, 250, "X-Road operator", "Registers members, approves trust services, publishes the global configuration", "#fdf6f5", ACCENT)
    node(s, "server", 120, r, "Central Server × 2", ["both active"])
    node(s, "db", 290, r, "Database × 2", ["primary, standby"])
    node(s, "server", 460, r, "Management", ["Security Server × 2"])
    node(s, "hsm", 580, r, "HSM", ["signing keys"])
    node(s, "server", 680, r, "Monitoring", ["logs, alerts"])
    s.line([(148, r + 25), (264, r + 25)], INK, 1.6)
    panel(s, 760, 86, 710, 250, "Trust service provider", "Issues and checks certificates, and timestamps the message logs", "#f4f8fb", BLUE)
    s.rect(782, r - 16, 116, 122, "none", MUTED, 1.2, 6, "4 3")
    node(s, "laptop", 840, r, "Root CA", ["offline"])
    node(s, "server", 975, r, "Issuing CA × 2", ["active, standby"])
    node(s, "server", 1115, r, "OCSP × 2", ["certificate status"])
    node(s, "server", 1255, r, "TSA × 2", ["timestamping"])
    node(s, "hsm", 1390, r, "HSM", ["CA, OCSP, TSA keys"])
    s.line([(898, r + 25), (948, r + 25)], INK, 1.6, "4 3", "arr")
    s.text(923, r + 16, "signs", 11.5, 600, INK2, "middle")

    ny = 410
    s.rect(30, ny, 1440, 56, "#eef3f8", BLUE, 1.2, 28)
    s.icon("cloud", 60, ny - 10, 74)
    s.text(750, ny + 34, "Internet or a private government network", 16, 700, BLUE, "middle")
    s.line([(385, 336), (385, ny)], ACCENT, 2, "7 4", "arr-r", True)
    label(s, 385, 378, "Global configuration 80, 443  ·  registration 4001", ACCENT)
    s.line([(1115, 336), (1115, ny)], ACCENT, 2, "7 4", "arr-r", True)
    label(s, 1115, 378, "Certificate status and timestamps 80, 443", ACCENT)

    my = 530
    for x, title, sub, flip in ((30, "Member A · service consumer", "Asks for data", False), (760, "Member B · service provider", "Answers, and decides who has access", True)):
        panel(s, x, my, 710, 250, title, sub, "#ffffff", INK)
        xs = [x + 110, x + 340, x + 590]
        if flip:
            xs = [x + 600, x + 370, x + 120]
        app, sec, arc = xs
        node(s, "server", app, my + 108, "Information system", ["never public"])
        node(s, "server", sec, my + 108, "Security Server", ["stores its message log", "and archive files"], color=ACCENT)
        node(s, "storage", arc, my + 108, "Backup storage", ["long-term copies of", "the archive files"])
        d = 1 if app < sec else -1
        s.line([(app + 30 * d, my + 133), (sec - 30 * d, my + 133)], GREEN, 2, None, "arr", True)
        label(s, (app + sec) / 2, my + 124, "HTTPS", GREEN)
        s.line([(sec + 30 * d, my + 133), (arc - 28 * d, my + 133)], INK, 1.5, "4 3", "arr")
        label(s, (sec + arc) / 2, my + 124, "copies archive files")
        s.line([(sec, ny + 56), (sec, my + 104)], ACCENT, 2, "7 4", "arr-r")
    a, b = 370, 1130
    s.line([(a + 14, my + 104), (a + 14, my + 76), (b - 14, my + 76), (b - 14, my + 104)], BLUE, 3, None, "arr-b", True)
    label(s, 750, my + 81, "X-Road messages 5500, 5577  ·  signed, encrypted, logged", BLUE, 12.5)
    legend(s, 822, [(BLUE, None, "Messages between members"), (ACCENT, "7 4", "Trust and configuration"),
                    (GREEN, None, "Inside an institution"), (INK, "4 3", "Signing, copying archive files")])
    s.save(path)


def topology(path):
    s = Svg(1600, 1290, "X-Road network topology, recommended practice",
            "Two member institutions with a Security Server in a DMZ and the information system in the internal network, connected over the internet "
            "to two data centers. Each site has a firewall, a core switch and separate zones for public services, internal servers, keys and operations. "
            "Every pair of servers has one unit at each site. The root CA is offline.")
    s.text(30, 38, "X-Road network topology: recommended practice", 24, 700)
    s.text(30, 62, "Two sites, one unit of every pair at each. Zones are separated by firewalls, and all traffic is blocked unless a rule allows it.", 13.5, 400, MUTED)

    for x, title, flip in ((30, "Member A · consumer", False), (830, "Member B · provider", True)):
        s.rect(x, 84, 740, 196, "#ffffff", INK, 1.6, 10)
        s.text(x + 20, 112, title, 17, 700)
        ix, dx = (x + 20, x + 250) if not flip else (x + 510, x + 280)
        s.rect(ix, 126, 210, 138, "#f4f8f4", GREEN, 1.2, 6)
        s.text(ix + 105, 145, "Internal network", 12, 700, GREEN, "middle")
        node(s, "server", ix + 105, 155, "Information system", ["never public"], 46)
        s.rect(dx, 126, 210, 138, "#fdf6f5", ACCENT, 1.2, 6)
        s.text(dx + 105, 145, "DMZ", 12, 700, ACCENT, "middle")
        node(s, "server", dx + 105, 155, "Security Server", ["1 or 2"], 46)
        fx = x + 610 if not flip else x + 130
        node(s, "firewall", fx, 155, "Firewall", ["also between the two zones"], 50, ACCENT)
        d = 1 if not flip else -1
        s.line([(ix + 105 + 28 * d, 178), (dx + 105 - 28 * d, 178)], GREEN, 2, None, "arr", True)
        label(s, (ix + dx) / 2 + 105, 170, "8443" if not flip else "HTTPS", GREEN)
        s.line([(dx + 105 + 28 * d, 178), (fx - 30 * d, 178)], ACCENT, 2)
        s.line([(fx, 246), (fx, 322)], ACCENT, 2, None, "arr-r", True)

    s.rect(30, 324, 1540, 54, "#eef3f8", BLUE, 1.2, 27)
    s.icon("cloud", 60, 313, 74)
    s.text(800, 357, "Internet or a private government network", 16, 700, BLUE, "middle")

    top, bottom = 430, 1230
    for x, name in ((30, "Site 1 · primary data center"), (900, "Site 2 · backup data center")):
        s.rect(x, top, 670, bottom - top, "#ffffff", INK, 2, 10)
        s.text(x + 20, top + 29, name, 17, 700)
    for fx, sx, side in ((365, 365, 1), (1235, 1235, 2)):
        s.line([(fx - 9, 378), (fx - 9, 474)], ACCENT, 2)
        s.line([(fx + 9, 378), (fx + 9, 474)], ACCENT, 2, "7 4")
        label(s, fx, 410, "main and backup link", ACCENT)
        s.icon("firewall", fx - 28, 466, 56)
        s.text(fx + (-44 if side == 1 else 44), 490, f"Firewall {side}", 13.5, 700, ACCENT, "end" if side == 1 else "start")
        s.text(fx + (-44 if side == 1 else 44), 506, "high-availability pair", 11.5, 400, INK2, "end" if side == 1 else "start")
        s.line([(fx, 514), (fx, 552)], INK, 2.4)
        s.icon("switch", fx - 28, 540, 56)
        s.text(fx + (-44 if side == 1 else 44), 566, f"Core switch {side}", 13.5, 700, INK, "end" if side == 1 else "start")
        s.text(fx + (-44 if side == 1 else 44), 582, "one VLAN per zone", 11.5, 400, INK2, "end" if side == 1 else "start")
    s.line([(395, 494), (1205, 494)], ACCENT, 1.8, "7 4")
    label(s, 800, 498, "failover link", ACCENT)
    s.line([(395, 568), (1205, 568)], BLUE, 3)
    label(s, 800, 572, "fiber, two paths", BLUE)

    zones = [
        (620, 128, "#fdf6f5", ACCENT, "Public services (DMZ)", ["Reachable from outside,", "only on X-Road, OCSP", "and TSA ports"],
         [("server", "Central Server", 1), ("server", "Management SS", 1), ("server", "OCSP", 1), ("server", "TSA", 1)]),
        (762, 128, "#f4f8f4", GREEN, "Internal servers", ["Never reachable from", "the internet. Database and", "CA in separate zones"],
         [("db", "Database", 1), ("server", "Issuing CA", 1)]),
        (904, 128, MARK_SOFT, "#8a6700", "Keys", ["Reached only by the", "servers that sign"],
         [("hsm", "Network HSM", 1)]),
        (1046, 128, "#f3f4f4", INK2, "Operations", ["Administrators enter by VPN", "with MFA, then through", "the jump host"], None),
    ]
    for y, h, fill, stroke, name, sub, items in zones:
        for x in (50, 920):
            if name == "Internal servers":  # the database and the CA are in separate zones
                s.rect(x + 34, y, 290, h, fill, stroke, 1.2, 6)
                s.rect(x + 340, y, 290, h, fill, stroke, 1.2, 6)
                s.line([(x + 8, y + h + 7), (x + 485, y + h + 7), (x + 485, y + h)], INK, 2.4)
            elif name == "Operations" and x == 920:  # the test environment is separate from production
                s.rect(x + 34, y, 392, h, fill, stroke, 1.2, 6)
                s.rect(x + 442, y, 188, h, "#ffffff", INK2, 1.4, 6, "5 4")
                s.line([(x + 8, y + h / 2), (x + 8, y + h + 5), (x + 536, y + h + 5), (x + 536, y + h)], INK, 2.4)
            else:
                s.rect(x + 34, y, 596, h, fill, stroke, 1.2, 6)
        s.text(800, y + 34, name, 14, 700, stroke, "middle")
        s.lines(800, y + 54, sub, 12, INK2, 16, "middle")
        for x, side in ((84, 1), (954, 2)):
            its = items or ([("laptop", "Jump host", 0), ("server", "Monitoring, logs", 0), ("clock", "Time server 1", 0)] if side == 1
                            else [("storage", "Backup storage", 0), ("clock", "Time server 2", 0), ("server", "Test environment", 0)])
            step = 596 / len(its)
            for i, (kind, nm, numbered) in enumerate(its):
                node(s, kind, x + step * (i + .5), y + 30, f"{nm} {side}" if numbered else nm, [], 50)
    for sx, bx in ((365, 58), (1235, 928)):
        s.line([(sx, 584), (sx, 602), (bx, 602), (bx, 1110)], INK, 2.4)
        for y, h, *_ in zones:
            s.line([(bx, y + h / 2), (bx + 26, y + h / 2)], INK, 2.4)
    s.icon("safe", 70, 1184, 34)
    s.text(116, 1198, "Root CA: offline, in a safe, with no network connection", 12.5, 700)
    s.text(116, 1215, "Switched on only to sign the certificate of the issuing CA", 12, 400, INK2)
    s.icon("safe", 940, 1184, 34)
    s.text(986, 1198, "Backup of the root CA key, in a second safe", 12.5, 700)
    s.text(986, 1215, "Test environment: separate zone, with its own Central Server and test CA", 12, 400, INK2)
    legend(s, 1266, [(ACCENT, None, "Outside connection"), (ACCENT, "7 4", "Backup or failover link"), (BLUE, None, "Link between sites"),
                     (GREEN, None, "Inside an institution"), (INK, None, "Zones (VLANs) behind the firewall")])
    s.save(path)


if __name__ == "__main__":
    docs = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "docs")
    architecture(os.path.join(docs, "ecosystem-architecture.svg"))
    topology(os.path.join(docs, "network-topology.svg"))
