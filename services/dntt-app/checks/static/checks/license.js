'use strict';
// Live view of a company transport license: the three questions travel the nine
// steps together on screen (timing in exchange.js). DNTT really sends them one
// after another, a fraction of a second apart, see licensing.py. The real
// exchange is one POST to /api/v1/license-checks/, sent when the packets
// start; .../trace/ returns what the servers recorded about each message.

(() => {
  const X = window.Exchange;
  const { esc, clock } = X;
  const $ = (s) => document.querySelector(s);
  const form = $('#license-form');
  const btn = $('#license-submit');
  const caption = $('#caption');
  const resultEl = $('#result');
  const stepsEl = $('#steps');
  const detailEl = $('#step-detail');
  const traceStatus = $('#trace-status');
  const errorEl = $('#license-error');
  const node = (key) => $(`[data-node="${key}"]`);
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wait = (ms) => new Promise((r) => setTimeout(r, reduced ? 80 : ms));

  const PROVIDERS = {
    company: { key: 'provider', name: 'SERVE', app: 'SERVE app', signer: 'SERVE', person: true, processTitle: 'SERVE checks the company',
      answerLead: 'SERVE says whether the company is active and whether this person may represent it. It does not say who the representatives are.' },
    tax: { key: 'provider', name: 'Tax Authority', app: 'Tax Authority app', signer: 'the Ministry of Finance', person: false, processTitle: 'Tax Authority checks the company',
      answerLead: 'The Tax Authority says whether the company is clear. It never says how much is owed.' },
    identity: { ...X.DNRN, key: 'provider' },
  };
  const KEYS = Object.keys(PROVIDERS);
  const LEFT = ['0%', '33.333%', '66.667%', '100%'];
  const MIDDLE = 147;
  const STEPS = X.stepsFor(PROVIDERS.company);
  const CAPTIONS = STEPS.map((s) => ({ send: 'DNTT sends three questions', sign: 'ss-mtc signs the three messages',
    verify: 'ss-moj verifies the signatures and access rights', forward: 'ss-moj calls the three institutions',
    process: 'Each institution checks its own register', answer: 'The institutions answer ss-moj',
    return: 'ss-moj signs the answers and returns them', deliver: 'DNTT receives the three answers' }[s.key] || s.title));

  let run = 0;
  let lanes = null;       // per institution: { d, t, last, failed, reached, state }
  let lane = 'company';   // institution shown in the step list
  let shown = -1;
  let pinned = false;     // true once the user clicked a step
  let items = [];

  // The answer of one institution in the form exchange.js expects.
  function toLane(r) {
    const x = r.exchange;
    const failed = Boolean(x.error);
    const d = {
      outcome: !failed ? 'OK' : x.httpStatus ? 'XROAD_ERROR' : 'NETWORK_ERROR',
      response: x.response,
      xroad: { ...x, client: x.client || 'TEST/GOV/4321/DNTT', errorMessage: x.error, hint: failed ? r.text : null },
    };
    return { d, t: null, failed, last: failed ? X.failStep(d) : STEPS.length - 1, reached: 0, state: r.state };
  }

  // ---------- Step list ----------
  function drawSteps() {
    stepsEl.innerHTML = X.listHtml(X.stepsFor(PROVIDERS[lane]));
    items = [...stepsEl.children];
    document.querySelectorAll('[data-lane]').forEach((b) => b.classList.toggle('on', b.dataset.lane === lane));
    const c = lanes && lanes[lane];
    if (!c) return;
    items.forEach((li, i) => {
      if (c.finished ? i <= c.last : i < c.reached) li.classList.add(c.failed && i === c.last ? 'error' : 'done');
      else if (!c.finished && i === c.reached) li.classList.add('current');
    });
    if (c.t) X.fillTimes(items, X.stepsFor(PROVIDERS[lane]), c.t.hops);
    if (shown >= 0) showStep(Math.min(shown, STEPS.length - 1));
  }

  function showStep(i) {
    if (!lanes) return;
    shown = i;
    items.forEach((li, j) => li.classList.toggle('selected', pinned && j === i));
    detailEl.innerHTML = X.stepHtml(lanes[lane], i, PROVIDERS[lane]);
  }

  stepsEl.addEventListener('click', (e) => {
    const li = e.target.closest('li[data-step]');
    if (!li || !lanes) return;
    pinned = true;
    showStep(Number(li.dataset.step));
  });
  stepsEl.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('li[data-step]')) { e.preventDefault(); e.target.click(); }
  });
  document.querySelectorAll('[data-lanes]').forEach((el) => el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-lane]');
    if (b) { lane = b.dataset.lane; drawSteps(); drawWire(); }
  }));

  // ---------- On the wire ----------
  const wireBody = $('#wire-body');
  let wire = null;          // answer of .../wire/
  let side = 'response';
  const wireText = (text) => { wireBody.innerHTML = `<p class="muted" style="margin:0">${esc(text)}</p>`; };

  // Values to look for in the bytes of the chosen institution.
  function terms() {
    const { requestBody: q } = lanes[lane].d.xroad;
    const a = lanes[lane].d.response || {};
    const person = q.representative || q.holder || {};
    const id = q.tin ? ['TIN', q.tin] : ['Identity card number', q.cardNumber];
    return (side === 'request' ? [id, ['Full name', person.fullName], ['Date of birth', person.dateOfBirth]]
      : [id, ['Company', a.companyName], ['Answer', a.status], ['Valid until', a.validUntil || a.expiryDate]]).filter(([, v]) => v);
  }

  function drawWire() {
    if (wire && lanes && lanes[lane].finished) wireBody.innerHTML = window.Wire.html(wire[lane], side, PROVIDERS[lane].name, terms());
  }

  async function loadWire(d, mine) {
    try {
      const r = await fetch(`/api/v1/license-checks/${d.id}/wire/`, { cache: 'no-store' });
      if (!r.ok) throw new Error();
      const w = await r.json();
      if (mine === run) { wire = w; drawWire(); }
    } catch { if (mine === run) wireText('The captured bytes could not be loaded.'); }
  }

  $('#wire-side').addEventListener('click', (e) => {
    const b = e.target.closest('[data-side]');
    if (!b) return;
    side = b.dataset.side;
    document.querySelectorAll('[data-side]').forEach((x) => x.classList.toggle('on', x === b));
    drawWire();
  });

  // ---------- Animation ----------
  // Between the Security Servers the packets travel side by side.
  function place(key, at) {
    const n = KEYS.indexOf(key) - 1;
    const p = $(`[data-packet="${key}"]`);
    p.style.left = LEFT[at];
    p.style.top = (at === 3 ? MIDDLE + n * 115 : MIDDLE + n * 15) + 'px';
  }

  function play(i) {
    const s = STEPS[i];
    const alive = KEYS.filter((k) => !lanes || i <= lanes[k].last);
    document.querySelectorAll('[data-node]').forEach((n) => n.classList.remove('active'));
    KEYS.forEach((k) => {
      const p = $(`[data-packet="${k}"]`);
      if (!alive.includes(k)) { p.style.opacity = '0'; return; }
      const c = lanes && lanes[k];
      const answer = s.response ? (c.state === 'ok' ? ' response' : ' no') : '';
      p.className = 'packet small' + answer + (s.signed ? ' signed' : '') + (c && c.failed && i === c.last ? ' failed' : '');
      if (s.move) {
        p.style.transition = 'none';
        place(k, s.move[0]);
        void p.offsetWidth; // restart the transition
        p.style.transition = '';
      }
      const to = s.move ? s.move[1] : s.at;
      place(k, to);
      p.style.opacity = '1';
      node(to === 3 ? k : ['dntt', 'ss-mtc', 'ss-moj'][to]).classList.add('active');
    });
    caption.className = 'caption';
    caption.innerHTML = `<span class="num">${i + 1}</span>${esc(`Step ${i + 1} of ${STEPS.length} · ${CAPTIONS[i]}`)}`;
    if (lanes) {
      KEYS.forEach((k) => { lanes[k].reached = Math.min(i, lanes[k].last); });
      if (!pinned) shown = lanes[lane].reached;
      drawSteps();
    }
  }

  async function animate(answer, mine) {
    play(0);
    items[0].classList.add('current');
    const [d] = await Promise.all([answer, wait(X.duration(STEPS[0]))]);
    if (mine !== run || !d) return;
    const last = Math.max(...KEYS.map((k) => lanes[k].last));
    for (let i = 1; i <= last && mine === run; i++) {
      play(i);
      await wait(X.duration(STEPS[i]));
    }
    if (mine === run) finish(d);
  }

  function finish(d) {
    document.querySelectorAll('[data-node]').forEach((n) => n.classList.remove('active'));
    document.querySelectorAll('[data-packet]').forEach((p) => { p.style.opacity = '0'; });
    KEYS.forEach((k) => {
      const c = lanes[k];
      Object.assign(c, { finished: true, reached: c.last });
      if (!c.failed) return;
      const s = STEPS[c.last];
      const at = s.move ? s.move[0] : s.at;
      node(['dntt', 'ss-mtc', 'ss-moj'][at]).classList.add('failed');
      node(k).classList.add('failed');
    });
    const answered = KEYS.filter((k) => !lanes[k].failed).length;
    const ms = d.results.reduce((sum, r) => sum + r.exchange.durationMs, 0);
    caption.className = 'caption ' + (answered === 3 ? 'done' : 'error');
    caption.innerHTML = `<span class="num">${answered}</span>${esc(`${answered} of 3 institutions answered · the real exchanges took ${ms} ms together`)}`;
    showResult(d);
    if (!pinned) shown = lanes[lane].last;
    drawSteps();
    drawWire();
  }

  const PILL = { ok: ['ok', 'Yes'], stop: ['bad', 'No'], error: ['warn', 'No answer'] };
  function showResult(d) {
    resultEl.innerHTML = `<div class="result ${esc(d.tone)}"><h3>${esc(d.decisionLabel)}</h3><p>${esc(d.summary)}</p></div>
      <ul class="answers">${d.results.map((r) => `<li><div class="answer-head"><strong>${esc(r.institution)}</strong><span class="pill ${PILL[r.state][0]}">${PILL[r.state][1]}</span></div><div class="muted small">${esc(r.text)}</div></li>`).join('')}</ul>`;
  }

  // ---------- Records of the servers ----------
  function showTrace(t) {
    KEYS.forEach((k) => { lanes[k].t = t.messages[k]; });
    const stamp = (key, times, mark) => {
      const ts = times.filter(Boolean);
      if (ts.length) node(key).querySelector('.stamp').textContent = mark + clock(Math.min(...ts));
    };
    const hops = KEYS.map((k) => t.messages[k].hops);
    stamp('dntt', hops.map((h) => h.dntt.requestOutTs), 'sent ');
    stamp('ss-mtc', hops.map((h) => h['ss-mtc'].requestInTs), '✓ ');
    stamp('ss-moj', hops.map((h) => h['ss-moj'].requestInTs), '✓ ');
    KEYS.forEach((k, i) => stamp(k, [hops[i].provider.receivedTs], '✓ '));
    drawSteps();
  }

  async function pollTrace(d, mine) {
    traceStatus.textContent = 'Reading the records of the servers…';
    for (let attempt = 0; attempt < 12 && mine === run; attempt++) {
      if (attempt) await new Promise((r) => setTimeout(r, 1500));
      try {
        const t = await (await fetch(`/api/v1/license-checks/${d.id}/trace/`, { cache: 'no-store' })).json();
        if (mine !== run) return;
        showTrace(t);
        if (t.complete) { traceStatus.textContent = 'Times recorded by the servers · click a step to see its message'; return; }
      } catch { /* asked again */ }
    }
    if (mine === run) traceStatus.textContent = 'Some server records are missing · click a step to see its message';
  }

  // ---------- Form ----------
  document.querySelectorAll('.chip[data-tin]').forEach((c) => c.addEventListener('click', () => {
    Object.entries(c.dataset).forEach(([k, v]) => { document.getElementById(k).value = v; });
    errorEl.hidden = true;
    btn.focus();
  }));

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const mine = ++run;
    const value = (id) => document.getElementById(id).value.trim();
    lanes = null; shown = -1; pinned = false;
    errorEl.hidden = true;
    document.querySelectorAll('[data-node]').forEach((n) => { n.classList.remove('active', 'failed'); n.querySelector('.stamp').textContent = ''; });
    drawSteps();
    traceStatus.textContent = '';
    wire = null;
    wireText('Exchange in progress…');
    resultEl.innerHTML = '<p class="muted" style="margin:0">Waiting for the answers…</p>';
    detailEl.innerHTML = '<p class="muted" style="margin:0">Sending…</p>';
    btn.disabled = true;
    btn.textContent = 'Asking…';

    const answer = fetch('/api/v1/license-checks/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ tin: value('tin'), cardNumber: value('card_number'),
        representative: { fullName: value('full_name'), dateOfBirth: value('birth_date') } }),
    }).then((r) => r.json()).then((d) => {
      if (!d.results) throw new Error(Object.values(d).flat().join(' ') || 'Unexpected answer');
      if (mine === run) {
        lanes = Object.fromEntries(d.results.map((r) => [r.key, toLane(r)]));
        history.replaceState(null, '', `?check=${d.id}`);
        pollTrace(d, mine);
        loadWire(d, mine);
      }
      return d;
    });
    animate(answer.catch(() => null), mine).then(() => answer).catch((err) => {
      if (mine !== run) return;
      document.querySelectorAll('[data-node]').forEach((n) => n.classList.remove('active'));
      document.querySelectorAll('[data-packet]').forEach((p) => { p.style.opacity = '0'; });
      caption.className = 'caption';
      caption.textContent = 'Nothing was sent.';
      resultEl.innerHTML = detailEl.innerHTML = wireBody.innerHTML = '';
      drawSteps();
      errorEl.textContent = err.message;
      errorEl.hidden = false;
    }).finally(() => { if (mine === run) { btn.disabled = false; btn.textContent = 'Check application'; } });
  });

  // ---------- An earlier application: shown without animation ----------
  drawSteps();
  const saved = JSON.parse($('#check-data').textContent);
  if (saved) {
    lanes = Object.fromEntries(saved.results.map((r) => [r.key, toLane(r)]));
    finish(saved);
    pollTrace(saved, run);
    loadWire(saved, run);
  }
})();
