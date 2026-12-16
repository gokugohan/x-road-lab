'use strict';
// "On the wire": the real bytes of one message, captured beside each Security
// Server (checks/wire.py). Readable inside each ministry, encrypted between
// them. The search runs here, over every captured byte.

window.Wire = (() => {
  const { esc } = window.Exchange;
  const ROWS = 18, PER_ROW = 8;
  const num = (n) => n.toLocaleString('en-US');
  const bytesOf = (part) => Uint8Array.from(atob(part.data), (c) => c.charCodeAt(0));

  function contains(bytes, text) {
    const t = new TextEncoder().encode(text);
    outer: for (let i = 0; i <= bytes.length - t.length; i++) {
      for (let j = 0; j < t.length; j++) if (bytes[i + j] !== t[j]) continue outer;
      return true;
    }
    return false;
  }

  // Where the first encrypted record starts: after the connection setup.
  function encryptedStart(part) {
    let at = 0;
    for (const [type, size] of part.records) { if (type === 'application data') return at; at += 5 + size; }
    return 0;
  }

  function hexDump(bytes, from) {
    const lines = [];
    for (let at = from; at < bytes.length && lines.length < ROWS; at += PER_ROW) {
      const row = [...bytes.slice(at, at + PER_ROW)];
      const hex = row.map((b) => b.toString(16).padStart(2, '0')).join(' ').padEnd(PER_ROW * 3 - 1);
      lines.push(`${hex}  <span class="hx">${esc(row.map((b) => (b > 32 && b < 127 ? String.fromCharCode(b) : '·')).join(''))}</span>`);
    }
    return lines.join('\n');
  }

  function readable(bytes, terms) {
    let html = esc(new TextDecoder().decode(bytes).replace(/\r\n/g, '\n').trim());
    terms.forEach(([, v]) => { html = html.split(esc(v)).join(`<mark>${esc(v)}</mark>`); });
    return html;
  }

  // w: { mtc, moj } or { error }; side: 'request' or 'response'; terms: the
  // values to look for, [[label, value]].
  function html(w, side, provider, terms) {
    if (w.error) return `<p class="muted" style="margin:0">${esc(w.error)}</p>`;
    const { mtc, moj } = w;
    const a = bytesOf(mtc.plain[side]), c = bytesOf(moj.plain[side]);
    const enc = mtc.secure[side], far = moj.secure && moj.secure[side], b = bytesOf(enc);
    const start = encryptedStart(enc), tls = mtc.secure.tls;
    const arrow = (l, r) => (side === 'request' ? `${l} → ${r}` : `${r} → ${l}`);
    const hops = [arrow('DNTT', 'ss-mtc'), arrow('ss-mtc', 'ss-moj'), arrow('ss-moj', provider)];
    const col = (i, where, secret, code, note) => `<div class="wire-col${secret ? ' secret' : ''}">
      <div class="wire-head"><div><strong>${esc(hops[i])}</strong><div class="muted small">${esc(where)}</div></div><span class="pill ${secret ? 'ok' : 'warn'}">${secret ? 'Encrypted' : 'Readable'}</span></div>
      <pre class="code">${code}</pre><p class="muted small">${esc(note)}</p></div>`;
    const cell = (yes) => `<td><span class="pill ${yes ? 'warn' : 'ok'}">${yes ? 'Found' : 'Not found'}</span></td>`;
    const same = far && far.sha256 === enc.sha256;
    return `<div class="wire-grid">
      ${col(0, 'inside MTC', false, readable(a, terms), `${num(mtc.plain[side].bytes)} bytes, plain HTTP on the local network`)}
      ${col(1, 'between the ministries', true, hexDump(b, start), `First ${Math.min(ROWS * PER_ROW, b.length - start)} of ${num(b.length - start)} encrypted bytes.${tls ? ` ${tls.version} · ${tls.cipher}` : ''}`)}
      ${col(2, "inside the provider's network", false, readable(c, terms), `${num(moj.plain[side].bytes)} bytes, plain HTTP on the local network`)}
    </div>
    <table class="wire-search"><thead><tr><th>Search in every captured byte</th>${hops.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>
      ${terms.map(([label, v]) => `<tr><td>${esc(label)} <code>${esc(v)}</code></td>${[a, b, c].map((x) => cell(contains(x, v))).join('')}</tr>`).join('')}
    </tbody></table>
    <p class="small wire-proof">${same
      ? `<strong>Same bytes at both ends.</strong> ss-mtc and ss-moj both captured ${num(enc.bytes)} bytes with the SHA-256 <code>${enc.sha256.slice(0, 24)}…</code>`
      : esc(far ? 'The captures at the two ends differ: another message used the connection at the same time. Check the application again.' : 'The other end of the connection was not captured. Check the application again.')}</p>`;
  }

  return { html };
})();
