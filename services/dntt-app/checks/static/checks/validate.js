'use strict';
// Live view of one document check, without reloading the page.
//
// 1. POST /api/v1/document-checks/ sends the real request through X-Road.
// 2. The packet travels the nine steps of the exchange on a fixed timeline
//    (TIMING below), started the moment the request is sent.
// 3. GET /api/v1/document-checks/{id}/trace/ returns what ss-mtc, ss-moj and
//    DNRN recorded about the same message (matched on its X-Road message ID).
//    Their timestamps fill the step list; click a step to see its message.

(() => {
  const $ = (s) => document.querySelector(s);
  const form = $('#validate-form');
  if (!form) return;
  const DOCS = JSON.parse($('#documents').textContent);
  const input = $('#document_number');
  const nameInput = $('#full_name');
  const birthInput = $('#birth_date');
  const btn = $('#validate-btn');
  const packet = $('#packet');
  const caption = $('#caption');
  const resultEl = $('#result');
  const stepsEl = $('#steps');
  const detailEl = $('#step-detail');
  const traceStatus = $('#trace-status');
  const errorEl = $('#number-error');
  const nodeEl = (key) => document.querySelector(`[data-node="${key}"]`);
  const NODES = ['dntt', 'ss-mtc', 'ss-moj', 'dnrn'];
  const POS = [0, 33.333, 66.667, 100];
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wait = (ms) => new Promise((r) => setTimeout(r, reduced ? 80 : ms));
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
  const STEPS = [
    { key: 'send', title: 'DNTT sends the request', where: 'DNTT app → ss-mtc · plain HTTP inside MTC', move: [0, 1],
      from: (h) => h.dntt.requestOutTs, to: (h) => h['ss-mtc'].requestInTs, src: 'DNTT, ss-mtc' },
    { key: 'sign', title: 'ss-mtc signs the message', where: 'Security Server of MTC', at: 1, signed: true,
      from: (h) => h['ss-mtc'].requestInTs, to: (h) => h['ss-mtc'].requestOutTs, src: 'ss-mtc' },
    { key: 'transport', title: 'Secure exchange between Security Servers', where: 'ss-mtc → ss-moj · mutual TLS', move: [1, 2], signed: true,
      from: (h) => h['ss-mtc'].requestOutTs, to: (h) => h['ss-moj'].requestInTs, src: 'ss-mtc, ss-moj' },
    { key: 'verify', title: 'ss-moj verifies the signature and access rights', where: 'Security Server of MOJ', at: 2, signed: true,
      from: (h) => h['ss-moj'].requestInTs, to: (h) => h['ss-moj'].requestOutTs, src: 'ss-moj' },
    { key: 'forward', title: 'ss-moj calls the DNRN app', where: 'ss-moj → DNRN app · plain HTTP inside MOJ', move: [2, 3],
      from: (h) => h['ss-moj'].requestOutTs, to: (h) => h.dnrn.receivedTs, src: 'ss-moj, DNRN' },
    { key: 'process', title: 'DNRN checks the document', where: 'DNRN app · register rules', at: 3, hold: TIMING.dnrnWork,
      from: (h) => h.dnrn.receivedTs, to: (h) => h.dnrn.receivedTs + Math.round(h.dnrn.durationMs || 0), src: 'DNRN' },
    { key: 'answer', title: 'DNRN answers ss-moj', where: 'DNRN app → ss-moj', move: [3, 2], response: true,
      from: (h) => h.dnrn.receivedTs + Math.round(h.dnrn.durationMs || 0), to: (h) => h['ss-moj'].responseInTs, src: 'DNRN, ss-moj' },
    { key: 'return', title: 'ss-moj signs the response and returns it', where: 'ss-moj → ss-mtc · mutual TLS', move: [2, 1], response: true, signed: true,
      from: (h) => h['ss-moj'].responseInTs, to: (h) => h['ss-mtc'].responseInTs, src: 'ss-moj, ss-mtc' },
    { key: 'deliver', title: 'DNTT receives the answer', where: 'ss-mtc → DNTT app', move: [1, 0], response: true,
      from: (h) => h['ss-mtc'].responseInTs, to: (h) => h.dntt.responseInTs, src: 'ss-mtc, DNTT' },
  ];
  const duration = (s) => s.hold || (s.move ? TIMING.move : TIMING.hold);

  stepsEl.innerHTML = STEPS.map((s, i) => `
    <li data-step="${i}" tabindex="0"><span class="n">${i + 1}</span>
      <div><div class="t">${esc(s.title)}</div><div class="w">${esc(s.where)}</div></div>
      <div class="ts">–</div></li>`).join('');
  const stepItems = [...stepsEl.children];

  // State of the check on screen.
  let run = 0;
  let cur = null;        // { d: check, t: trace, last, failed, reached }
  let shown = -1;        // step shown in the detail panel
  let pinned = false;    // true once the user clicked a step

  // ---------- Document type ----------
  function docType() { return form.querySelector('input[name="document_type"]:checked').value; }

  function setType(type) {
    const d = DOCS[type];
    form.querySelectorAll('.seg label').forEach((l) => l.classList.toggle('on', l.querySelector('input').value === type));
    $('#number-label').textContent = d.number_label;
    $('#number-help').textContent = d.help;
    $('#service-id').textContent = d.service;
    input.placeholder = d.placeholder;
    form.querySelectorAll('[data-number]').forEach((c) => { c.hidden = c.dataset.type !== type; });
    errorEl.hidden = true;
  }

  form.addEventListener('change', (e) => {
    if (e.target.name === 'document_type') { setType(e.target.value); input.value = ''; input.focus(); } // same applicant, next document
  });
  form.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-number]');
    if (chip) {
      input.value = chip.dataset.number;
      nameInput.value = chip.dataset.name;
      birthInput.value = chip.dataset.birth;
      errorEl.hidden = true;
      btn.focus();
    }
  });

  // ---------- Animation ----------
  function reset() {
    NODES.forEach((k) => { const n = nodeEl(k); n.classList.remove('active', 'failed'); n.querySelector('.stamp').textContent = ''; });
    stepItems.forEach((li) => { li.className = ''; li.querySelector('.ts').textContent = '–'; });
    packet.className = 'packet';
    packet.style.opacity = '0';
    traceStatus.textContent = 'Click a step to see its message.';
    shown = -1;
    pinned = false;
  }

  function setCaption(i, state, text) {
    caption.className = 'caption' + (state ? ' ' + state : '');
    caption.innerHTML = `<span class="num">${i + 1}</span>${text || esc(`Step ${i + 1} of ${STEPS.length} · ${STEPS[i].title}`)}`;
  }

  function placePacket(s, failed) {
    packet.className = 'packet' + (s.response ? ' response' : '') + (s.signed ? ' signed' : '') + (failed ? ' failed' : '');
    if (s.move) {
      packet.style.transition = 'none';
      packet.style.left = POS[s.move[0]] + '%';
      packet.style.opacity = '1';
      void packet.offsetWidth; // restart the transition
      packet.style.transition = '';
      packet.style.left = POS[s.move[1]] + '%';
    } else {
      packet.style.left = POS[s.at] + '%';
      packet.style.opacity = '1';
    }
  }

  function activeNode(s) { return s.move ? s.move[1] : s.at; }

  // Index of the step where a failed exchange stopped.
  // X-Road error codes start with server.clientproxy (raised by ss-mtc) or
  // server.serverproxy (raised by ss-moj).
  function failStep(d) {
    if (d.outcome === 'NETWORK_ERROR') return 0; // ss-mtc not reachable
    const t = (d.xroad.errorType || '').toLowerCase().replace(/[^a-z]/g, '');
    if (t.includes('clientproxy')) return 1; // refused by ss-mtc
    if (/networkerror|servicefailed|unknownhost|ioerror|timeout/.test(t)) return 4; // ss-moj could not reach DNRN
    return 3; // refused by ss-moj (access rights, unknown or disabled service)
  }
  const isFailed = (d) => d.outcome === 'NETWORK_ERROR' || d.outcome === 'XROAD_ERROR';

  function markStep(i, state) {
    stepItems.forEach((li, j) => li.classList.toggle('current', state === 'current' && j === i));
    if (state !== 'current') { stepItems[i].classList.remove('current'); stepItems[i].classList.add(state); }
  }

  function playStep(i, failedHere) {
    const s = STEPS[i];
    markStep(i, 'current');
    NODES.forEach((k, j) => nodeEl(k).classList.toggle('active', j === activeNode(s)));
    placePacket(s, failedHere);
    setCaption(i);
    if (!pinned) showStep(i, true);
  }

  // Step 1 starts as soon as the request is sent; the answer (about 150 ms)
  // is back long before the packet reaches ss-mtc on screen.
  async function animate(answer, mine) {
    playStep(0, false);
    const [d] = await Promise.all([answer, wait(duration(STEPS[0]))]);
    if (mine !== run || !d) return;
    const failed = isFailed(d);
    const last = failed ? failStep(d) : STEPS.length - 1;
    cur = Object.assign(cur || { t: null }, { d, last, failed });
    stepItems[0].classList.remove('current');
    stepItems[0].classList.add(failed && last === 0 ? 'error' : 'done');
    for (let i = 1; i <= last && mine === run; i++) {
      playStep(i, failed && i === last);
      cur.reached = i;
      await wait(duration(STEPS[i]));
      markStep(i, failed && i === last ? 'error' : 'done');
    }
    if (mine !== run) return;
    finish(d, last, failed);
  }

  function finish(d, last, failed) {
    NODES.forEach((k) => nodeEl(k).classList.remove('active'));
    packet.style.opacity = '0';
    if (failed) {
      // A failed move stops at the sender: it could not deliver the message.
      const s = STEPS[last];
      nodeEl(NODES[s.move ? s.move[0] : s.at]).classList.add('failed');
      setCaption(last, 'error', esc(`Stopped at step ${last + 1} · ${d.xroad.errorType || d.outcomeLabel}`));
    } else {
      setCaption(STEPS.length - 1, 'done', esc(`All ${STEPS.length} steps completed · the real exchange took ${d.xroad.durationMs} ms`));
    }
    cur.reached = last;
    showResult(d);
    if (!pinned) showStep(last, true);
  }

  function showResult(d) {
    const tone = d.outcome === 'VALID' ? 'ok' : (['EXPIRED', 'NOT_FOUND'].includes(d.outcome) ? 'warn' : 'bad');
    const title = isFailed(d) ? 'Request failed' : d.outcome === 'HOLDER_MISMATCH' ? "Not this person's document" : `${d.documentLabel} is ${d.valid ? 'valid' : 'not valid'}`;
    const rows = [
      ['Number', `<span class="mono">${esc(d.documentNumber)}</span>`],
      d.fullName && ['Applicant', esc(d.fullName)],
      d.fullName && ['Date of birth', esc(d.dateOfBirth)],
      ['Status', `<span class="pill ${tone}">${esc(d.outcomeLabel)}</span>`],
      d.expiryDate && ['Valid until', esc(d.expiryDate)],
      d.outcome === 'HOLDER_MISMATCH' && ['Detail', 'The name or date of birth does not match the holder in the register.'],
      d.reason && ['Reason', esc(d.reason)],
      d.xroad.errorType && ['Error', `<span class="mono">${esc(d.xroad.errorType)}</span>`],
      d.xroad.messageId && ['Message ID', `<span class="mono">${esc(d.xroad.messageId)}</span>`],
    ].filter(Boolean);
    resultEl.innerHTML = `<div class="result ${tone}"><h3>${esc(title)}</h3>${d.xroad.hint ? `<p>${esc(d.xroad.hint)}</p>` : ''}</div>
      <dl class="kv">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join('')}</dl>`;
  }

  // ---------- Step details: the message at each point ----------
  const TAG = {
    dntt: '<span class="tag live">sent by DNTT</span>',
    got: '<span class="tag live">received by DNTT</span>',
    mtc: '<span class="tag rec">ss-mtc record</span>',
    moj: '<span class="tag rec">ss-moj record</span>',
    dnrn: '<span class="tag rec">DNRN record</span>',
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
    return lines.join('\n') + '\n\n' + (d.dnrnResponse ? json(d.dnrnResponse) : '');
  }

  function renderStep(i) {
    const s = STEPS[i];
    const { d, t, last, failed } = cur;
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
        html += para('DNTT calls <strong>its own</strong> Security Server with plain HTTP. It names the service and itself; it needs no certificate and does not know where DNRN is.');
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
        html += para(`ss-moj checks the signature of MTC and whether <code>${esc(d.xroad.client)}</code> may call <code>${esc(d.xroad.service.split('/').pop())}</code>, before DNRN is contacted.`);
        html += h['ss-moj'] && h['ss-moj'].record
          ? block('Operational record of ss-moj (Producer)', TAG.moj, json(h['ss-moj'].record)) : pending(t, 'ss-moj', 'ss-moj');
        break;
      case 'forward':
        html += para('ss-moj calls the DNRN app on the internal network and adds the X-Road headers, so DNRN knows who is asking.');
        html += h.dnrn && h.dnrn.headers
          ? block('HTTP request received by DNRN', TAG.dnrn, [`${h.dnrn.method} ${h.dnrn.path} HTTP/${h.dnrn.httpVersion || '1.1'}`]
            .concat(Object.entries(h.dnrn.headers).map(([k, v]) => `${k}: ${v}`)).join('\n')
            + (h.dnrn.requestBody ? '\n\n' + json(h.dnrn.requestBody) : ''))
            + (h.dnrn.requestBody ? para('<span class="muted">DNRN received the full name and date of birth. Its log masks them.</span>') : '')
          : pending(t, 'dnrn', 'DNRN');
        break;
      case 'process':
        html += para('DNRN applies the rules of its register, one after another.');
        html += h.dnrn && h.dnrn.steps
          ? `<div class="msg-label"><span>Rules applied by DNRN</span>${TAG.dnrn}</div><ul class="rules static">${h.dnrn.steps.map((r) =>
            `<li><span class="${r.ok ? 'ok' : 'no'}">${r.ok ? '✓' : '✗'}</span><span>${esc(r.rule)}${r.detail ? ` <span class="muted small">${esc(r.detail)}</span>` : ''}</span></li>`).join('')}</ul>`
          : pending(t, 'dnrn', 'DNRN');
        break;
      case 'answer':
        html += para('DNRN answers with only what DNTT needs: whether the document is valid and belongs to this person. It never sends a name, address or photo, and for a wrong person it does not say what is different.');
        html += block('JSON response from DNRN', h.dnrn && h.dnrn.response ? TAG.dnrn : TAG.got, json((h.dnrn && h.dnrn.response) || d.dnrnResponse));
        break;
      case 'return':
        html += para('ss-moj signs the response with the key of MOJ, binds it to the request with the request hash and logs it.');
        html += block('Binding headers', TAG.got, `X-Road-Id: ${id}\nX-Road-Request-Hash: ${d.xroad.requestHash || '–'}`);
        break;
      case 'deliver':
        html += para(`ss-mtc checks the signature of MOJ, logs and timestamps the exchange, and gives DNTT a plain HTTP response. The whole exchange took <strong>${d.xroad.durationMs} ms</strong>.`);
        html += block('HTTP response ss-mtc → DNTT', TAG.got, responseText(d));
        break;
    }
    return html;
  }

  function showStep(i, auto) {
    if (!cur || !cur.d) return;
    shown = i;
    stepItems.forEach((li, j) => li.classList.toggle('selected', j === i && !auto));
    detailEl.innerHTML = renderStep(i);
  }

  stepsEl.addEventListener('click', (e) => {
    const li = e.target.closest('li[data-step]');
    if (!li || !cur || !cur.d) return;
    pinned = true;
    showStep(Number(li.dataset.step), false);
  });
  stepsEl.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('li[data-step]')) { e.preventDefault(); e.target.click(); }
  });

  // ---------- Records of the servers ----------
  function showTrace(t) {
    const h = t.hops;
    if (h.dntt.found) nodeEl('dntt').querySelector('.stamp').textContent = 'sent ' + clock(h.dntt.requestOutTs);
    if (h['ss-mtc'].found && h['ss-mtc'].requestInTs) nodeEl('ss-mtc').querySelector('.stamp').textContent = '✓ ' + clock(h['ss-mtc'].requestInTs);
    if (h['ss-moj'].found) nodeEl('ss-moj').querySelector('.stamp').textContent = '✓ ' + clock(h['ss-moj'].requestInTs);
    if (h.dnrn.found) nodeEl('dnrn').querySelector('.stamp').textContent = '✓ ' + clock(h.dnrn.receivedTs);
    STEPS.forEach((s, i) => {
      let from, to;
      try { from = s.from(h); to = s.to(h); } catch { return; }
      if (from == null || to == null || Number.isNaN(from) || Number.isNaN(to)) return;
      stepItems[i].querySelector('.ts').innerHTML =
        `${clock(from)}<small>${Math.max(0, to - from)} ms · <span class="src">${esc(s.src)}</span></small>`;
    });
    if (cur) { cur.t = t; if (shown >= 0) showStep(shown, !pinned); }
  }

  async function pollTrace(d, mine) {
    if (!d.xroad.messageId) {
      traceStatus.textContent = 'No X-Road message ID, so there are no server records. Click a step to see its message.';
      return;
    }
    traceStatus.textContent = 'Reading the records of ss-mtc, ss-moj and DNRN…';
    for (let attempt = 0; attempt < 12 && mine === run; attempt++) {
      if (attempt) await new Promise((r) => setTimeout(r, 1500));
      try {
        const t = await (await fetch(`/api/v1/document-checks/${d.id}/trace/`, { cache: 'no-store' })).json();
        if (mine !== run) return;
        showTrace(t);
        const found = Object.entries(t.hops).filter(([, v]) => v.found).map(([k]) => k);
        if (t.complete) { traceStatus.textContent = `Recorded by ${found.join(', ')} · same message ID · click a step to see its message`; return; }
        traceStatus.textContent = `Waiting for the servers to write their records… (${found.length} of 4)`;
      } catch {
        traceStatus.textContent = 'Could not read the server records.';
      }
    }
  }

  // ---------- Validate ----------
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const type = docType();
    const number = input.value.replace(/\s+/g, '').toUpperCase();
    input.value = number;
    if (!new RegExp(DOCS[type].pattern).test(number)) {
      errorEl.textContent = `This is not a ${DOCS[type].number_label.toLowerCase()}.`;
      errorEl.hidden = false;
      return;
    }
    const fullName = nameInput.value.trim().replace(/\s+/g, ' ');
    if (!fullName || !birthInput.value) {
      errorEl.textContent = "Enter the applicant's full name and date of birth, as printed on the document.";
      errorEl.hidden = false;
      (fullName ? birthInput : nameInput).focus();
      return;
    }
    errorEl.hidden = true;

    const mine = ++run;
    reset();
    cur = null;
    btn.disabled = true;
    btn.textContent = 'Sending…';
    resultEl.innerHTML = '<p class="muted" style="margin:0">Waiting for the answer from DNRN…</p>';
    detailEl.innerHTML = '<p class="muted" style="margin:0">Sending…</p>';

    const answer = fetch('/api/v1/document-checks/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ documentType: type, documentNumber: number, fullName, dateOfBirth: birthInput.value }),
    }).then((r) => r.json()).then((d) => {
      if (!d.xroad) throw new Error(Object.values(d).flat().join(' ') || 'Unexpected answer');
      if (mine === run) {
        cur = { d, t: null }; // the trace may arrive before the animation needs it
        history.replaceState(null, '', `?check=${d.id}`);
        pollTrace(d, mine);
      }
      return d;
    });
    animate(answer.catch(() => null), mine)
      .then(() => answer)
      .catch((err) => {
        if (mine !== run) return;
        NODES.forEach((k) => nodeEl(k).classList.remove('active'));
        packet.style.opacity = '0';
        resultEl.innerHTML = `<div class="result bad"><h3>Request failed</h3><p>${esc(err.message)}</p></div>`;
      })
      .finally(() => { if (mine === run) { btn.disabled = false; btn.textContent = 'Validate'; } });
  });

  // ---------- A check opened from the history: show it without animation ----------
  const saved = JSON.parse($('#check-data').textContent);
  if (saved) {
    const failed = isFailed(saved);
    const last = failed ? failStep(saved) : STEPS.length - 1;
    cur = { d: saved, t: null, last, failed, reached: last };
    stepItems.forEach((li, i) => { if (i < last || (i === last && !failed)) li.classList.add('done'); });
    stepItems[last].classList.add(failed ? 'error' : 'done');
    finish(saved, last, failed);
    pollTrace(saved, run);
  }
})();
