'use strict';
// One message through X-Road: its nine steps, where a failed one stopped, and
// the data at each step. Shared by the Validate page (validate.js) and the
// company transport license (license.js).
//
// A provider p is { key, name, app, signer, processTitle, answerLead, person }:
// key is its hop in the trace, signer the member whose key signs the answer,
// person true when it receives personal data.

window.Exchange = (() => {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = (n, w = 2) => String(n).padStart(w, '0');
  const clock = (ms) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`; };
  const json = (v) => JSON.stringify(v, null, 2);

  // Timeline of the animation in ms. The DNRN live view (dnrn-app,
  // public/assets/app.js) uses the same numbers, so the packet reaches DNRN
  // on both screens at the same moment: 4.6 s after DNTT sends the request.
  // The real exchange takes about 150 ms; the times shown are the real ones.
  const TIMING = { move: 1000, hold: 800, dnrnWork: 1600 };

  // Each step: where the packet is, and which records time it.
  const stepsFor = (p) => [
    { key: 'send', title: 'DNTT sends the request', where: 'DNTT app → ss-mtc · plain HTTP inside MTC', move: [0, 1],
      from: (h) => h.dntt.requestOutTs, to: (h) => h['ss-mtc'].requestInTs, src: 'DNTT, ss-mtc' },
    { key: 'sign', title: 'ss-mtc signs the message', where: 'Security Server of MTC', at: 1, signed: true,
      from: (h) => h['ss-mtc'].requestInTs, to: (h) => h['ss-mtc'].requestOutTs, src: 'ss-mtc' },
    { key: 'transport', title: 'Secure exchange between Security Servers', where: 'ss-mtc → ss-moj · mutual TLS', move: [1, 2], signed: true,
      from: (h) => h['ss-mtc'].requestOutTs, to: (h) => h['ss-moj'].requestInTs, src: 'ss-mtc, ss-moj' },
    { key: 'verify', title: 'ss-moj verifies the signature and access rights', where: 'Security Server of MOJ', at: 2, signed: true,
      from: (h) => h['ss-moj'].requestInTs, to: (h) => h['ss-moj'].requestOutTs, src: 'ss-moj' },
    { key: 'forward', title: `ss-moj calls the ${p.app}`, where: `ss-moj → ${p.app} · plain HTTP`, move: [2, 3],
      from: (h) => h['ss-moj'].requestOutTs, to: (h) => h[p.key].receivedTs, src: `ss-moj, ${p.name}` },
    { key: 'process', title: p.processTitle, where: `${p.app} · register rules`, at: 3, hold: TIMING.dnrnWork,
      from: (h) => h[p.key].receivedTs, to: (h) => h[p.key].receivedTs + Math.round(h[p.key].durationMs || 0), src: p.name },
    { key: 'answer', title: `${p.name} answers ss-moj`, where: `${p.app} → ss-moj`, move: [3, 2], response: true,
      from: (h) => h[p.key].receivedTs + Math.round(h[p.key].durationMs || 0), to: (h) => h['ss-moj'].responseInTs, src: `${p.name}, ss-moj` },
    { key: 'return', title: 'ss-moj signs the response and returns it', where: 'ss-moj → ss-mtc · mutual TLS', move: [2, 1], response: true, signed: true,
      from: (h) => h['ss-moj'].responseInTs, to: (h) => h['ss-mtc'].responseInTs, src: 'ss-moj, ss-mtc' },
    { key: 'deliver', title: 'DNTT receives the answer', where: 'ss-mtc → DNTT app', move: [1, 0], response: true,
      from: (h) => h['ss-mtc'].responseInTs, to: (h) => h.dntt.responseInTs, src: 'ss-mtc, DNTT' },
  ];
  const duration = (s) => s.hold || (s.move ? TIMING.move : TIMING.hold);


  // Index of the step where a failed exchange stopped.
  // X-Road error codes start with server.clientproxy (raised by ss-mtc) or
  // server.serverproxy (raised by ss-moj).
  function failStep(d) {
    if (d.outcome === 'NETWORK_ERROR') return 0; // ss-mtc not reachable
    const t = (d.xroad.errorType || '').toLowerCase().replace(/[^a-z]/g, '');
    if (t.includes('clientproxy')) return 1; // refused by ss-mtc
    if (/networkerror|servicefailed|unknownhost|ioerror|timeout/.test(t)) return 4; // ss-moj could not reach the provider
    return 3; // refused by ss-moj (access rights, unknown or disabled service)
  }
  const isFailed = (d) => d.outcome === 'NETWORK_ERROR' || d.outcome === 'XROAD_ERROR';


  // ---------- Step details: the message at each point ----------
  const TAG = {
    dntt: '<span class="tag live">sent by DNTT</span>',
    got: '<span class="tag live">received by DNTT</span>',
    mtc: '<span class="tag rec">ss-mtc record</span>',
    moj: '<span class="tag rec">ss-moj record</span>',
    schema: '<span class="tag">schematic</span>',
  };
  const block = (label, tag, text) => `<div class="msg-label"><span>${esc(label)}</span>${tag}</div><pre class="code">${esc(text)}</pre>`;
  const para = (html) => `<p class="lead-sm">${html}</p>`;

  function pending(t, hop, name) {
    if (t && t.errors && t.errors[hop]) return `<p class="muted small">Could not read the record of ${esc(name)}: ${esc(t.errors[hop])}</p>`;
    if (t && t.complete) return `<p class="muted small">${esc(name)} wrote no record for this message.</p>`;
    return `<p class="muted small">Waiting for ${esc(name)} to write its record… (a few seconds after the exchange)</p>`;
  }

  function requestText(d) {
    const u = new URL(d.xroad.requestUrl);
    const body = d.xroad.requestBody; // checks made before the holder was sent have none
    return [`${body ? 'POST' : 'GET'} ${u.pathname} HTTP/1.1`, `Host: ${u.host}`]
      .concat(Object.entries(d.xroad.requestHeaders || {}).map(([k, v]) => `${k}: ${v}`)).join('\n')
      + (body ? '\n\n' + json(body) : '');
  }

  function responseText(d) {
    const lines = [`HTTP/1.1 ${d.xroad.httpStatus ?? '–'}`]
      .concat(Object.entries(d.xroad.responseHeaders || {}).map(([k, v]) => `${k}: ${v}`));
    return lines.join('\n') + '\n\n' + (d.response ? json(d.response) : '');
  }

  // cur: { d: check, t: trace, last, failed, reached }, p: the provider.
  function stepHtml(cur, i, p) {
    const s = stepsFor(p)[i];
    const { d, t, last, failed } = cur;
    const recorded = `<span class="tag rec">${esc(p.name)} record</span>`;
    const h = (t && t.hops) || {};
    const id = d.xroad.messageId || '–';
    let html = `<h3>${i + 1}. ${esc(s.title)}</h3><div class="where">${esc(s.where)}</div>`;

    if (failed && i === last) {
      html += para(`<strong class="bad-text">The exchange stopped here.</strong> ${esc(d.xroad.hint || d.xroad.errorMessage || '')}`);
      return html + block('X-Road error returned to DNTT', TAG.got, responseText(d));
    }
    if (failed && i > last) return html + para('<span class="muted">Not reached: the exchange stopped at step ' + (last + 1) + '.</span>');
    if (cur.reached != null && i > cur.reached) return html + para('<span class="muted">Not reached yet.</span>');

    switch (s.key) {
      case 'send':
        html += para(`DNTT calls <strong>its own</strong> Security Server with plain HTTP. It names the service and itself; it needs no certificate and does not know where ${esc(p.name)} is.`);
        html += block('HTTP request DNTT → ss-mtc', TAG.dntt, requestText(d));
        break;
      case 'sign':
        html += para(`ss-mtc gives the request the message ID <code>${esc(id)}</code>, finds ss-moj in the global configuration, signs the message with the key of MTC and logs it.`);
        html += h['ss-mtc'] && h['ss-mtc'].record
          ? block('Operational record of ss-mtc (Client)', TAG.mtc, json(h['ss-mtc'].record)) : pending(t, 'ss-mtc', 'ss-mtc');
        break;
      case 'transport': {
        const r = (h['ss-mtc'] && h['ss-mtc'].record) || {};
        html += para('Only the Security Servers talk across organizations, over TLS where both sides show their authentication certificate.');
        html += block('Server-to-server connection', TAG.schema, [
          'TLS · mutual authentication',
          `  client  ss-mtc  ${r.clientSecurityServerAddress || ''}  owner TEST:GOV:4321`,
          `  server  ss-moj  ${r.serviceSecurityServerAddress || ''}  owner TEST:GOV:1234`,
          `X-Road message ${id}`,
          `  client   ${d.xroad.client}`,
          `  service  ${d.xroad.service}`,
          `  size     ${r.requestSize != null ? r.requestSize + ' bytes' : '–'}`,
          '  signed by TEST:GOV:4321',
        ].join('\n'));
        break;
      }
      case 'verify':
        html += para(`ss-moj checks the signature of MTC and whether <code>${esc(d.xroad.client)}</code> may call <code>${esc(d.xroad.service.split('/').pop())}</code>, before ${esc(p.name)} is contacted.`);
        html += h['ss-moj'] && h['ss-moj'].record
          ? block('Operational record of ss-moj (Producer)', TAG.moj, json(h['ss-moj'].record)) : pending(t, 'ss-moj', 'ss-moj');
        break;
      case 'forward':
        html += para(`ss-moj calls the ${esc(p.app)} on the internal network and adds the X-Road headers, so ${esc(p.name)} knows who is asking.`);
        html += h[p.key] && h[p.key].headers
          ? block(`HTTP request received by ${p.name}`, recorded, [`${h[p.key].method} ${h[p.key].path} HTTP/${h[p.key].httpVersion || '1.1'}`]
            .concat(Object.entries(h[p.key].headers).map(([k, v]) => `${k}: ${v}`)).join('\n')
            + (h[p.key].requestBody ? '\n\n' + json(h[p.key].requestBody) : ''))
            + (h[p.key].requestBody && p.person ? para(`<span class="muted">${esc(p.name)} received the full name and date of birth. Its log masks them.</span>`) : '')
          : pending(t, p.key, p.name);
        break;
      case 'process':
        html += para(`${esc(p.name)} applies the rules of its register, one after another.`);
        html += h[p.key] && h[p.key].steps
          ? `<div class="msg-label"><span>Rules applied by ${esc(p.name)}</span>${recorded}</div><ul class="rules static">${h[p.key].steps.map((r) =>
            `<li><span class="${r.ok ? 'ok' : 'no'}">${r.ok ? '✓' : '✗'}</span><span>${esc(r.rule)}${r.detail ? ` <span class="muted small">${esc(r.detail)}</span>` : ''}</span></li>`).join('')}</ul>`
          : pending(t, p.key, p.name);
        break;
      case 'answer':
        html += para(esc(p.answerLead));
        html += block(`JSON response from ${p.name}`, h[p.key] && h[p.key].response ? recorded : TAG.got, json((h[p.key] && h[p.key].response) || d.response));
        break;
      case 'return':
        html += para(`ss-moj signs the response with the key of ${esc(p.signer)}, binds it to the request with the request hash and logs it.`);
        html += block('Binding headers', TAG.got, `X-Road-Id: ${id}\nX-Road-Request-Hash: ${d.xroad.requestHash || '–'}`);
        break;
      case 'deliver':
        html += para(`ss-mtc checks the signature of ${esc(p.signer)}, logs and timestamps the exchange, and gives DNTT a plain HTTP response. The whole exchange took <strong>${d.xroad.durationMs} ms</strong>.`);
        html += block('HTTP response ss-mtc → DNTT', TAG.got, responseText(d));
        break;
    }
    return html;
  }

  const listHtml = (steps) => steps.map((s, i) => `
    <li data-step="${i}" tabindex="0"><span class="n">${i + 1}</span>
      <div><div class="t">${esc(s.title)}</div><div class="w">${esc(s.where)}</div></div>
      <div class="ts">–</div></li>`).join('');

  // Fills the times of the step list from the records of the servers.
  function fillTimes(items, steps, hops) {
    steps.forEach((s, i) => {
      let from, to;
      try { from = s.from(hops); to = s.to(hops); } catch { return; }
      if (from == null || to == null || Number.isNaN(from) || Number.isNaN(to)) return;
      items[i].querySelector('.ts').innerHTML =
        `${clock(from)}<small>${Math.max(0, to - from)} ms · <span class="src">${esc(s.src)}</span></small>`;
    });
  }

  const DNRN = {
    name: 'DNRN', app: 'DNRN app', signer: 'MOJ', person: true, processTitle: 'DNRN checks the document',
    answerLead: 'DNRN answers with only what DNTT needs: whether the document is valid and belongs to this person. It never sends a name, address or photo, and for a wrong person it does not say what is different.',
  };

  return { esc, clock, stepsFor, duration, failStep, isFailed, stepHtml, listHtml, fillTimes, DNRN };
})();
