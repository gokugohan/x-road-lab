// Document validation demo: DNTT (MTC) asks DNRN (MOJ) over X-Road whether an
// identity card, a passport or a criminal record certificate is valid and
// belongs to the person who presented it (full name and date of birth). Each
// document is a separate X-Road service of DNRN, with its own access rights.
//
// The browser plays the DNTT information system and sends a real X-Road REST
// request to ss-mtc (proxied by the portal at /demo/xroad/). Afterwards it
// asks the DNRN mock which request it received (/demo/dnrn/debug/requests),
// to show the headers ss-moj added. Every message shown is captured live.
(function () {
  const { escapeHtml, icon } = window.Portal;
  const T = window.I18N.t;

  const CLIENT = 'TEST/GOV/4321/DNTT';
  const PROVIDER = 'TEST/GOV/1234/DNRN';
  const USER_ID = 'dntt-officer-01';

  // Fictional people of DNRN's test data.
  const MARIA = ['Maria Exemplo da Costa', '1990-04-12'];
  const JOAO = ['João Exemplo Soares', '1985-09-30'];
  const ANA = ['Ana Exemplo Pereira', '1978-01-22'];
  const JOSE = ['José Exemplo Martins', '1995-07-03'];

  // The documents DNTT can validate: one X-Road service of DNRN each.
  const DOCS = {
    IdentityCard: {
      label: 'Identity card', numberLabel: 'Identity card number (Bilhete de Identidade)', placeholder: '10 digits',
      path: '/v2/identity-cards/validity', field: 'cardNumber', register: 'identity cards', openapi: 'identity-card.yaml',
      rules: ['Format and check digit', 'Lookup in the identity card register', 'Name and date of birth match the holder', 'Expiry date and cancellation status'],
      samples: [['1002345674', 'valid', MARIA], ['1002345674', 'wrong person', JOAO], ['1004567895', 'expired', ANA], ['1005678915', 'canceled', JOSE], ['1007891235', 'not registered', MARIA]],
    },
    Passport: {
      label: 'Passport', numberLabel: 'Passport number', placeholder: 'one letter and 7 digits',
      path: '/v2/passports/validity', field: 'passportNumber', register: 'passports', openapi: 'passport.yaml',
      rules: ['Format: one letter and 7 digits', 'Lookup in the passport register', 'Name and date of birth match the holder', 'Expiry date and cancellation status'],
      samples: [['P1000017', 'valid', MARIA], ['P1000017', 'wrong person', JOAO], ['P1000033', 'expired', ANA], ['P1000041', 'canceled', JOSE], ['P9999999', 'not registered', MARIA]],
    },
    CriminalRecord: {
      label: 'Criminal record certificate', numberLabel: 'Certificate number', placeholder: 'RC-YYYY-NNNNNN',
      path: '/v2/criminal-record-certificates/verification', field: 'certificateNumber', register: 'criminal records', openapi: 'criminal-record.yaml',
      rules: ['Format RC-YYYY-NNNNNN', 'Lookup in the criminal record register', 'Name and date of birth match the holder', 'Revocation and 90-day validity'],
      samples: [['RC-2026-000412', 'valid', MARIA], ['RC-2026-000412', 'wrong person', JOAO], ['RC-2026-000388', 'has a record', JOAO], ['RC-2026-000127', 'expired', ANA], ['RC-2026-000295', 'revoked', JOSE]],
    },
  };
  let doc = 'IdentityCard'; // selected document = X-Road service code
  const serviceOf = d => `${PROVIDER}/${d}`;
  const xroadPath = (d = doc) => `/r1/${serviceOf(d)}${DOCS[d].path}`;
  // The request body: the document number and the person who presented it.
  const requestBody = d => ({ [DOCS[d.doc].field]: d.card, holder: { fullName: d.name, dateOfBirth: d.birth } });

  // Timeline of the animation in ms, the same as the DNTT app and the DNRN
  // live view: the packet reaches DNRN 4.6 s after the request is sent, and
  // the portal (nginx) tells DNRN when it sent it (header X-DNTT-Sent-At).
  const TIMING = { move: 1000, hold: 800, dnrnWork: 1600 };

  // Node positions along the track, in percent.
  const POS = [0, 33.333, 66.667, 100];

  // The eight steps of one exchange. move: [from, to] node index; at: node index.
  const STEPS = [
    { key: 'send',      title: 'DNTT sends the request',               where: 'DNTT system → ss-mtc · MTC internal network', move: [0, 1], node: 1, kind: 'req' },
    { key: 'sign',      title: 'ss-mtc checks and signs',              where: 'Security Server of the Ministry of Transport and Communications', at: 1, node: 1, kind: 'req', signed: true },
    { key: 'transport', title: 'Secure exchange between servers',      where: 'ss-mtc → ss-moj · mutual TLS, port 5500', move: [1, 2], node: 2, kind: 'req', signed: true },
    { key: 'verify',    title: 'ss-moj verifies and authorizes',       where: 'Security Server of the Ministry of Justice', at: 2, node: 2, kind: 'req', signed: true },
    { key: 'forward',   title: 'ss-moj calls the DNRN register',       where: 'ss-moj → DNRN · MOJ internal network', move: [2, 3], node: 3, kind: 'req' },
    { key: 'answer',    title: 'DNRN checks the document and answers', where: 'DNRN register → ss-moj', move: [3, 2], node: 2, kind: 'res', hold: TIMING.dnrnWork },
    { key: 'sign-res',  title: 'ss-moj signs the response',            where: 'ss-moj → ss-mtc · mutual TLS', move: [2, 1], node: 1, kind: 'res', signed: true },
    { key: 'deliver',   title: 'DNTT receives the answer',             where: 'ss-mtc → DNTT system', move: [1, 0], node: 0, kind: 'res' },
  ];

  STEPS.forEach(s => { s.title = T(s.title); s.where = T(s.where); });

  const uuid = () => (window.crypto && crypto.randomUUID) ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
  const $ = id => document.getElementById(id);
  const form = $('demo-form'), input = $('card-number'), runBtn = $('run-btn');
  const nameInput = $('holder-name'), birthInput = $('holder-birth');
  const timeline = $('timeline'), detail = $('detail'), result = $('result');
  const packet = $('packet');
  const caption = $('step-caption');
  const messages = $('messages');
  if (localStorage.getItem('demo-messages') === 'open') messages.open = true;
  messages.addEventListener('toggle', () => localStorage.setItem('demo-messages', messages.open ? 'open' : 'closed'));
  function setCaption(i, state) {
    caption.className = 'step-caption' + (state ? ' ' + state : '');
    caption.innerHTML = `<span class="num">${i + 1}</span>` + escapeHtml(T('Step {i} of {n} · {title}', { i: i + 1, n: STEPS.length, title: STEPS[i].title }));
  }
  const nodes = [...document.querySelectorAll('.flow-node')];
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let live = { ready: false, reason: T('Checking the live X-Road path…') };
  let run = null;          // data of the last exchange
  let selected = null;     // selected step index
  let busy = false;

  // ---------- Document and test numbers ----------
  const samplesEl = $('samples');
  function fill(number, person) {
    input.value = number;
    [nameInput.value, birthInput.value] = person;
  }
  function renderSamples() {
    samplesEl.querySelectorAll('.sample').forEach(b => b.remove());
    DOCS[doc].samples.forEach(([n, label, person]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'sample';
      b.title = `${n} · ${person.join(' · ')}`;
      b.innerHTML = `${escapeHtml(n)}<small>${escapeHtml(T(label))}</small>`;
      b.addEventListener('click', () => { fill(n, person); runBtn.focus(); });
      samplesEl.appendChild(b);
    });
  }
  function setDoc(d) {
    if (busy || !DOCS[d]) return;
    doc = d;
    document.querySelectorAll('#doc-switch [data-doc]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.doc === d)));
    $('number-label').textContent = T(DOCS[d].numberLabel);
    input.placeholder = T(DOCS[d].placeholder);
    fill(DOCS[d].samples[0][0], DOCS[d].samples[0][2]);
    $('register-sub').textContent = T(DOCS[d].register);
    renderSamples();
    probeLive(false);
  }
  document.querySelectorAll('#doc-switch [data-doc]').forEach(b => b.addEventListener('click', () => setDoc(b.dataset.doc)));
  renderSamples();

  // ---------- Timeline ----------
  STEPS.forEach((s, i) => {
    const li = document.createElement('li');
    li.innerHTML = `<button type="button" disabled>
        <span class="num">${i + 1}</span>
        <span><span class="t-title">${escapeHtml(s.title)}</span><span class="t-where">${escapeHtml(s.where)}</span></span>
      </button>`;
    li.querySelector('button').addEventListener('click', () => select(i));
    timeline.appendChild(li);
  });
  const items = [...timeline.children];

  // ---------- Live path status ----------
  function renderModeNote() {
    const note = $('mode-note');
    note.innerHTML = live.ready
      ? `<span class="status up">${T('X-Road path ready')}</span> ${T('Real request through ss-mtc and ss-moj, signed and logged by X-Road.')}`
      : `<span class="status checking">${T('not ready')}</span> ${escapeHtml(live.reason)} ${T('You can still run it to see where it stops.')}`;
    const k = $('kpi-live');
    if (k) k.innerHTML = live.ready ? `<span class="status up">${T('ready')}</span>` : `<span class="status checking">${live.checked ? T('setup pending') : T('checking')}</span>`;
  }

  // Checks whether DNTT may call the selected service, using the X-Road metaservice
  // allowedMethods (itself a request through both Security Servers).
  async function probeLive(first) {
    try {
      const r = await fetch('/demo/xroad' + `/r1/TEST/GOV/1234/DNRN/allowedMethods`, {
        headers: { 'X-Road-Client': CLIENT, 'Accept': 'application/json' }, cache: 'no-store',
      });
      const text = await r.text();
      if (r.ok && text.includes(doc)) {
        live = { ready: true, reason: '' };
      } else if (r.ok) {
        live = { ready: false, reason: T('DNTT has no access right to {service} yet (guide 5.2).', { service: doc }) };
      } else {
        const err = parseXroadError(r, text);
        live = { ready: false, reason: err ? hintFor(err).short : T('ss-mtc answered HTTP {status}.', { status: r.status }) };
      }
    } catch {
      live = { ready: false, reason: T('ss-mtc is not reachable.') };
    }
    live.checked = true;
    renderModeNote();
  }
  renderModeNote();
  probeLive(true);

  async function probeCentral() {
    const el = $('cs-live');
    if (!el) return;
    try {
      const r = await fetch('/health/cs', { cache: 'no-store' });
      const ok = r.ok || r.status === 401 || r.status === 403;
      el.className = 'status ' + (ok ? 'up' : 'down');
      el.textContent = ok ? T('online') : T('not reachable');
    } catch {
      el.className = 'status down';
      el.textContent = T('not reachable');
    }
  }
  probeCentral();
  setInterval(probeCentral, 30000);

  // Deep link for presentations: index.html?run=1002345674 (opens the demo tab),
  // with &doc=Passport or &doc=CriminalRecord for the other documents, and
  // &sample=1 for another test case of the list (0 is the first: valid).
  const q = new URLSearchParams(location.search);
  if (DOCS[q.get('doc')]) setDoc(q.get('doc'));
  const tests = DOCS[doc].samples;
  const sample = q.has('sample') ? tests[Number(q.get('sample'))] : tests.find(x => x[0] === q.get('run'));
  if (sample) fill(sample[0], sample[2]);
  if (q.get('run')) {
    if (!sample) input.value = q.get('run');
    setTimeout(() => form.requestSubmit(), 600);
  }
  setInterval(() => { if (!busy) probeLive(false); }, 30000);

  // ---------- Run ----------
  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (busy) return;
    const card = input.value.replace(/\s+/g, '').toUpperCase();
    if (!card) { input.focus(); return; }
    const name = nameInput.value.trim().replace(/\s+/g, ' '), birth = birthInput.value;
    if (!name) { nameInput.focus(); return; }
    if (!birth) { birthInput.focus(); return; }
    input.value = card;
    busy = true;
    runBtn.disabled = true;
    runBtn.innerHTML = `${icon('activity')} ${T('Sending…')}`;
    resetView();
    // The animation starts as the request leaves; the answer is back long
    // before the packet reaches ss-mtc on screen.
    const d = doc;
    const asked = { card, name, birth, doc: d, mode: 'live' };
    run = asked;
    const answer = doLive(asked).catch(err => ({ ...asked, fatal: String(err && err.message || err) }));
    await animate(answer);
    showResult(run);
    fetchWire(run);
    fetchLogs(run);
    runBtn.disabled = false;
    runBtn.innerHTML = `${icon('play')} ${T('Validate')}`;
    busy = false;
  });

  function requestText(d, host) {
    return [
      `POST ${xroadPath(d.doc)} HTTP/1.1`,
      `Host: ${host}`,
      `X-Road-Client: ${CLIENT}`,
      `X-Road-UserId: ${USER_ID}`,
      `Content-Type: application/json`,
      `Accept: application/json`,
    ].join('\n') + '\n\n' + (d.card ? JSON.stringify(requestBody(d), null, 2) : '');
  }

  async function doLive(asked) {
    const t0 = performance.now();
    const r = await fetch('/demo/xroad' + xroadPath(asked.doc), {
      method: 'POST',
      headers: { 'X-Road-Client': CLIENT, 'X-Road-UserId': USER_ID, 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(requestBody(asked)),
      cache: 'no-store',
    });
    const ms = Math.round(performance.now() - t0);
    const text = await r.text();
    const headers = {};
    r.headers.forEach((v, k) => { headers[k] = v; });
    const data = { ...asked, ms, status: r.status, statusText: r.statusText, headers, text };
    try { data.body = JSON.parse(text); } catch { /* not JSON */ }
    data.error = parseXroadError(r, text);
    if (!data.error && !r.ok) data.error = { type: `HTTP ${r.status}`, message: r.status >= 502 ? T('ss-mtc is not reachable from the portal.') : text.slice(0, 300) };
    // What DNRN received, matched by DNRN's own transaction ID.
    if (data.body && data.body.transactionId) {
      try {
        const d = await (await fetch('/demo/dnrn/debug/requests', { cache: 'no-store' })).json();
        data.received = (d.requests || []).find(x => x.transactionId === data.body.transactionId);
      } catch { /* optional */ }
    }
    data.xroadId = headers['x-road-id'];
    data.failAt = data.error ? failStep(data.error) : null;
    return data;
  }

  // ---------- X-Road errors ----------
  function parseXroadError(r, text) {
    let j = null;
    try { j = JSON.parse(text); } catch { /* not JSON */ }
    // Errors of the DNRN app are Problem Details and also have a "type"; they are not X-Road errors.
    if (/problem\+json/.test(r.headers.get('content-type') || '')) return null;
    const type = r.headers.get('x-road-error') || (j && j.type);
    if (!type) return null;
    return { type, message: (j && (j.message || j.detail)) || text.slice(0, 300), detail: j && j.detail };
  }
  function failStep(err) {
    const t = (err.type || '') + ' ' + (err.message || '');
    if (/^HTTP 50[234]/.test(err.type)) return 0;
    if (/unknown_host|UnknownHost|network_error|NetworkError|service_failed|ServiceFailed/i.test(t)) return 4; // ss-moj could not reach DNRN
    if (/ServerProxy|AccessDenied|access/i.test(t)) return 3;        // refused by ss-moj
    if (/ServiceFailed|NetworkError|dnrn|connect/i.test(t)) return 4; // ss-moj could not reach DNRN
    return 1;                                                          // refused by ss-mtc
  }
  function hintFor(err, service = doc) {
    const v = { service, file: DOCS[service].openapi };
    const t = `${err.type} ${err.message}`;
    const h = (short, long) => ({ short: T(short, v), long: T(long || short, v) });
    if (/global_conf|GlobalConf|global configuration|not initiali[sz]ed|NoConfiguration/i.test(t)) return h('ss-mtc has no valid global configuration yet (guide section 3).', 'The consumer Security Server ss-mtc is not configured yet, or cannot download the global configuration from the Central Server. Complete guide section 3 for ss-mtc and make sure its token is logged in.');
    if (/no authentication certificate|ssl_authentication_failed|SslAuthenticationFailed/i.test(t)) return h('A Security Server is still starting: its authentication certificate has no OCSP status yet.', 'This is normal for a few minutes after docker compose up -d. The page checks again every 30 seconds. If it lasts more than 5 minutes, run scripts/clear-ocsp-cache.sh ss-mtc and scripts/clear-ocsp-cache.sh ss-moj.');
    if (/access/i.test(t)) return h('DNTT has no access right to {service} (guide 5.2).', 'On ss-moj, open DNRN → Service clients and grant TEST:GOV:4321:DNTT access to {service} (guide 5.2).');
    if (/connection type|https|SslAuthentication/i.test(t)) return h('DNTT must use connection type HTTP (guide 5.1).', 'On ss-mtc, open DNTT → Internal servers and set Connection type to HTTP (guide 5.1).');
    if (/UnknownService|service.*not found|ServiceNotFound|disabled/i.test(t)) return h('{service} is not published or not enabled on ss-moj (guide 4.2).', 'On ss-moj, add the OpenAPI description http://dnrn-app:8080/openapi/{file} to DNRN with service code {service} and enable it (guide 4.2).');
    if (/unknown_host|UnknownHost/i.test(t)) return h('ss-moj cannot find the DNRN app (guide 4.2).', 'The service URL of {service} on ss-moj must be http://dnrn-app:8080/api, and the dnrn-app container must be running (guide 4.2).');
    if (/\bclient\b(?!proxy)|member|subsystem|registered|UnknownMember/i.test(t)) return h('DNTT or DNRN is not registered yet (guide 4.1 and 5.1).', 'Add and register DNRN on ss-moj (4.1) and DNTT on ss-mtc (5.1); wait until both are REGISTERED.');
    if (/ServiceFailed|NetworkError|connect/i.test(t)) return h('ss-moj cannot reach DNRN.', 'ss-moj could not connect to http://dnrn-app:8080. Check that the dnrn-app container is running: docker compose up -d dnrn-app.');
    if (/^HTTP 50[234]/.test(err.type)) return h('ss-mtc is not reachable.', 'The consumer Security Server ss-mtc did not answer. It needs 2–4 minutes after a restart.');
    return h(err.type, 'See the error detail above and the Security Server logs: docker logs ss-mtc / docker logs ss-moj.');
  }

  // ---------- Animation ----------
  function resetView() {
    selected = null;
    items.forEach(li => { li.className = ''; li.querySelector('button').disabled = true; });
    nodes.forEach(n => n.classList.remove('active'));
    packet.style.opacity = '0';
    packet.className = 'packet';
    result.className = 'result';
    result.innerHTML = '';
    logRun++;
    wireRun++;
    wire = null;
    wireBody.innerHTML = `<p class="logs-empty">${escapeHtml(T('Exchange in progress…'))}</p>`;
    if (logsGrid) logsGrid.innerHTML = `<p class="logs-empty">${escapeHtml(T('Exchange in progress…'))}</p>`;
    detail.innerHTML = `<div class="detail-empty">${icon('activity')}<div><strong>${T('Exchange in progress…')}</strong></div></div>`;
  }
  const wait = ms => new Promise(res => setTimeout(res, reduced ? Math.min(ms, 120) : ms));

  function placePacket(s, from, to) {
    packet.className = 'packet' + (s.kind === 'res' ? ' response' : '') + (s.signed ? ' signed' : '');
    packet.style.transition = 'none';
    packet.style.left = POS[from] + '%';
    packet.style.opacity = '1';
    if (to == null) return;
    void packet.offsetWidth; // restart the transition
    packet.style.transition = '';
    packet.style.left = POS[to] + '%';
  }

  // Plays one step. The answer step first holds at DNRN while the register
  // checks the document (the DNRN live view shows the rules meanwhile).
  async function playStep(i) {
    const s = STEPS[i];
    items.forEach((li, j) => li.classList.toggle('current', j === i));
    select(i, true);
    setCaption(i);
    if (s.hold) {
      nodes.forEach((n, j) => n.classList.toggle('active', j === s.move[0]));
      placePacket(s, s.move[0]);
      await wait(s.hold);
    }
    nodes.forEach((n, j) => n.classList.toggle('active', j === s.node || j === s.at));
    if (s.move) placePacket(s, s.move[0], s.move[1]);
    else placePacket(s, s.at);
    await wait(s.move ? TIMING.move : TIMING.hold);
  }

  function endStep(i, failed) {
    const li = items[i];
    li.classList.remove('current');
    li.classList.add(failed ? 'error' : 'done');
    li.querySelector('button').disabled = false;
  }

  // Step 1 plays while the request is on its way; then the answer says how
  // far the exchange got.
  async function animate(answer) {
    const [, data] = await Promise.all([playStep(0), answer]);
    run = data;
    const last = data.fatal ? 0 : (data.failAt != null ? data.failAt : STEPS.length - 1);
    const failed = !!(data.error || data.fatal);
    endStep(0, failed && last === 0);
    for (let i = 1; i <= last; i++) {
      await playStep(i);
      endStep(i, failed && i === last);
    }
    nodes.forEach(n => n.classList.remove('active'));
    packet.style.opacity = '0';
    select(last);
    if (data.error || data.fatal) setCaption(last, 'error');
    else {
      caption.className = 'step-caption done';
      caption.innerHTML = `<span class="num">${STEPS.length}</span>` + T('All {n} steps completed · open <em>Messages step by step</em> below to inspect each hop', { n: STEPS.length });
    }
  }

  // ---------- Details ----------
  function select(i, auto) {
    selected = i;
    items.forEach((li, j) => li.classList.toggle('selected', j === i && !auto));
    detail.innerHTML = renderStep(i, run || {});
  }

  const SIM_TAG = `<span class="tag neutral">${T('simulated · example values')}</span>`;
  const LIVE_TAG = `<span class="tag live">${T('captured live')}</span>`;
  const SCHEMA_TAG = `<span class="tag neutral">${T('schematic')}</span>`;

  function block(label, tag, content) {
    return `<div class="msg-label"><span>${escapeHtml(T(label))}</span>${tag || ''}</div><pre><code>${content}</code></pre>`;
  }
  let id = '', svc = '';
  function checks(list) {
    return `<ul class="checks">${list.map(t => `<li>${icon('check')}<span>${T(t, { id, service: svc })}</span></li>`).join('')}</ul>`;
  }

  function renderStep(i, d) {
    const s = STEPS[i];
    const isSim = false; // the demo is live-only
    const dataTag = isSim ? SIM_TAG : LIVE_TAG;
    const card = escapeHtml(d.card || '');
    id = escapeHtml(d.xroadId || 'TEST-…');
    svc = escapeHtml(d.doc || doc);
    const failedHere = d.failAt === i && d.error;
    let html = `<h3>${i + 1}. ${escapeHtml(s.title)}</h3><div class="where">${escapeHtml(s.where)}</div>`;

    if (d.fatal) return html + `<p>${escapeHtml(d.fatal)}</p>`;
    if (failedHere) {
      const h = hintFor(d.error, d.doc || doc);
      html += `<p><strong style="color:var(--bad)">${T('The exchange stopped here.')}</strong> ${escapeHtml(h.long)}</p>`;
      html += block('X-Road error returned to DNTT', d.mode === 'live' ? LIVE_TAG : '', hlHttp(httpResponse(d)));
      return html;
    }

    switch (s.key) {
      case 'send':
        html += `<p>${T("The DNTT system makes a plain REST call to <strong>its own</strong> Security Server. It needs no certificates and doesn't know where DNRN is: it only names the service and identifies itself.")}</p>`;
        html += block('HTTP request DNTT → ss-mtc', d.mode === 'live' ? LIVE_TAG : SIM_TAG, hlHttp(requestText(d, 'ss-mtc:8080')));
        break;
      case 'sign':
        html += `<p>${T('ss-mtc turns the call into a signed X-Road message before anything leaves the ministry.')}</p>`;
        html += checks([
          'DNTT (<code>TEST:GOV:4321:DNTT</code>) is a registered client of this server',
          'Service owner <code>TEST:GOV:1234:DNRN</code> looked up in the global configuration → Security Server <code>ss-moj</code>',
          'Unique message ID assigned: <code>{id}</code>',
          'Signed with the signing key of the Ministry of Transport and Communications, with a fresh OCSP response for its certificate',
          'Request written to the ss-mtc message log',
          'No call to the Central Server: ss-mtc uses its local copy of the global configuration, refreshed in the background',
        ]);
        html += block('X-Road message', SCHEMA_TAG, hlPlain(
`X-Road message · REST protocol r1
├─ client    TEST/GOV/4321/DNTT
├─ service   ${serviceOf(d.doc || doc)}
├─ id        ${d.xroadId || 'TEST-…'}
├─ userId    ${USER_ID}
├─ request   POST ${DOCS[d.doc || doc].path}
├─ body      ${d.card ? JSON.stringify(requestBody(d)) : ''}
└─ signature TEST:GOV:4321 · signing certificate (Test CA) · OCSP: good`));
        break;
      case 'transport':
        html += `<p>${T('Only Security Servers talk across organizations. They open a mutually authenticated TLS connection, so both sides prove who they are and nobody in between can read or alter the message.')}</p>`;
        html += checks([
          'ss-mtc presents its authentication certificate; ss-moj presents its own',
          'Both certificates are issued by an approved CA and registered on the Central Server',
          'ss-moj accepts connections only from Security Servers listed in the global configuration',
          'Signed message and OCSP responses are sent over the encrypted channel',
        ]);
        html += block('Server-to-server connection', SCHEMA_TAG, hlPlain(
`TLS · mutual authentication
  client   ss-mtc  (owner TEST:GOV:4321)  authentication certificate
  server   ss-moj  (owner TEST:GOV:1234)  authentication certificate
POST https://ss-moj:5500/
  ├─ part 1  X-Road message (id ${d.xroadId || 'TEST-…'})
  ├─ part 2  signature of TEST:GOV:4321
  └─ part 3  OCSP responses`));
        break;
      case 'verify':
        html += `<p>${T("ss-moj checks the message before DNRN is ever contacted. Anything that fails here is rejected at the ministry's edge.")}</p>`;
        html += checks([
          'Signature is valid and belongs to member <code>TEST:GOV:4321</code>',
          'Signing certificate is valid (OCSP status good)',
          'Access right: <code>TEST:GOV:4321:DNTT</code> may call <code>{service}</code> of DNRN',
          'Request written to the ss-moj message log',
          'ss-moj also uses its local copy of the global configuration: the Central Server is not contacted',
        ]);
        break;
      case 'forward': {
        html += `<p>${T('ss-moj calls the DNRN information system over the internal network, adding X-Road headers so DNRN knows exactly who is asking. DNRN needs no authentication of its own.')}</p>`;
        const rc = d.received;
        if (rc) {
          const lines = [`${rc.method} ${rc.path} HTTP/${rc.httpVersion || '1.1'}`]
            .concat(Object.entries(rc.headers || {}).map(([k, v]) => `${k}: ${v}`));
          html += block('HTTP request received by DNRN', dataTag, hlHttp(lines.join('\n') + (rc.request ? '\n\n' + JSON.stringify(rc.request, null, 2) : '')));
          if (rc.request) html += `<p class="muted">${T('DNRN received the full name and date of birth. Its log masks them.')}</p>`;
        } else {
          html += `<p class="muted">${T('The request DNRN received could not be read back.')}</p>`;
        }
        break;
      }
      case 'answer':
        html += `<p>${T('DNRN checks the document and compares the name and date of birth with its register. It returns only what DNTT needs: whether the document is valid and belongs to this person. No name, address or photo leaves the register, and for a wrong person DNRN does not say what is different.')}</p>`;
        html += d.received && d.received.steps && d.received.steps.length
          ? `<ul class="checks">${d.received.steps.map(r => `<li class="${r.ok ? '' : 'no'}">${icon(r.ok ? 'check' : 'x')}<span>${escapeHtml(T(r.rule))}${r.detail ? ` <span class="muted">${escapeHtml(r.detail)}</span>` : ''}</span></li>`).join('')}</ul>`
          : checks(DOCS[d.doc || doc].rules);
        html += block('JSON response from DNRN', dataTag, hlJson(d.body ? JSON.stringify(d.body, null, 2) : (d.text || '')));
        break;
      case 'sign-res':
        html += `<p>${T('ss-moj signs the response on behalf of the Ministry of Justice and binds it to the original request with the request hash, then sends it back over the same secure channel.')}</p>`;
        html += checks([
          'Response signed with the signing key of the Ministry of Justice (<code>TEST:GOV:1234</code>)',
          'Request hash added: proves which request this answers',
          'Response written to the ss-moj message log',
        ]);
        html += block('Binding headers', isSim ? SIM_TAG : LIVE_TAG, hlHttp(
          `X-Road-Id: ${(d.headers || {})['x-road-id'] || '—'}\nX-Road-Request-Hash: ${(d.headers || {})['x-road-request-hash'] || '—'}`));
        break;
      case 'deliver':
        html += `<p>${T("ss-mtc verifies the Ministry of Justice's signature, logs and timestamps the exchange, and hands DNTT a plain HTTP response.")}</p>`;
        html += checks([
          'Signature of <code>TEST:GOV:1234</code> verified',
          'Request and response stored in the message log and timestamped by the TSA',
          T('Round trip: <strong>{ms}</strong>', { ms: d.ms != null ? d.ms + ' ms' : '—' }),
        ]);
        html += block('HTTP response ss-mtc → DNTT', dataTag, hlHttp(httpResponse(d)));
        break;
    }
    return html;
  }

  function httpResponse(d) {
    const head = [`HTTP/1.1 ${d.status || ''} ${d.statusText || ''}`.trim()];
    const order = ['content-type', 'x-road-id', 'x-road-client', 'x-road-service', 'x-road-request-id', 'x-road-request-hash', 'x-road-error'];
    const hs = d.headers || {};
    const keys = order.filter(k => hs[k]).concat(Object.keys(hs).filter(k => k.startsWith('x-road-') && !order.includes(k)));
    keys.forEach(k => head.push(`${k.replace(/(^|-)([a-z])/g, (m, a, b) => a + b.toUpperCase()).replace('X-Road-Id', 'X-Road-Id')}: ${hs[k]}`));
    let body = d.text || '';
    try { body = JSON.stringify(JSON.parse(body), null, 2); } catch { /* keep */ }
    return head.join('\n') + '\n\n' + body;
  }

  // ---------- Highlighting ----------
  function hlJson(src) {
    const re = /("(?:\\u[a-fA-F0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g;
    let out = '', last = 0, m;
    while ((m = re.exec(src))) {
      out += escapeHtml(src.slice(last, m.index));
      const t = m[0];
      const cls = /^"/.test(t) ? (m[2] ? 'hl-key' : 'hl-str') : /true|false|null/.test(t) ? 'hl-bool' : 'hl-num';
      out += `<span class="${cls}">${escapeHtml(t)}</span>`;
      last = re.lastIndex;
    }
    return out + escapeHtml(src.slice(last));
  }
  function hlHttp(text) {
    const [head, ...rest] = text.split('\n\n');
    const body = rest.join('\n\n');
    const lines = head.split('\n').map((line, i) => {
      if (i === 0 && /^(GET|POST|PUT|DELETE|HTTP\/)/.test(line)) {
        const sp = line.indexOf(' ');
        return `<span class="hl-method">${escapeHtml(line.slice(0, sp))}</span>${escapeHtml(line.slice(sp))}`;
      }
      const c = line.indexOf(':');
      if (c > 0) {
        const k = line.slice(0, c);
        const cls = /^x-road/i.test(k) ? 'hl-xh' : 'hl-h';
        return `<span class="${cls}">${escapeHtml(k)}</span>:${escapeHtml(line.slice(c + 1))}`;
      }
      return escapeHtml(line);
    });
    return lines.join('\n') + (rest.length ? '\n\n' + hlJson(body) : '');
  }
  function hlPlain(text) {
    return escapeHtml(text).replace(/(TEST[\/:][\w\/:.-]+)/g, '<span class="hl-xh">$1</span>');
  }

  // ---------- On the wire ----------
  // The bytes of this exchange, captured beside each Security Server
  // (services/wire-tap): readable inside each ministry, encrypted between them.
  // The search below runs here, over every captured byte.
  const wireEl = $('wire'), wireBody = $('wire-body');
  let wireRun = 0, wire = null, wireSide = 'request';
  if (localStorage.getItem('demo-wire') !== 'closed') wireEl.open = true;
  wireEl.addEventListener('toggle', () => localStorage.setItem('demo-wire', wireEl.open ? 'open' : 'closed'));
  document.querySelectorAll('#wire-side [data-side]').forEach(b => b.addEventListener('click', () => {
    wireSide = b.dataset.side;
    document.querySelectorAll('#wire-side [data-side]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    if (wire) renderWire();
  }));
  const bytesOf = part => Uint8Array.from(atob(part.data), c => c.charCodeAt(0));
  const num = n => n.toLocaleString('en-US');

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

  const ROWS = 22, PER_ROW = 8;
  function hexDump(bytes, from) {
    const lines = [];
    for (let r = 0; r < ROWS && from + r * PER_ROW < bytes.length; r++) {
      const row = bytes.slice(from + r * PER_ROW, from + (r + 1) * PER_ROW);
      const hex = [...row].map(b => b.toString(16).padStart(2, '0')).join(' ').padEnd(PER_ROW * 3 - 1);
      const text = [...row].map(b => (b > 32 && b < 127 ? String.fromCharCode(b) : '·')).join('');
      lines.push(`${escapeHtml(hex)}  <span class="hx">${escapeHtml(text)}</span>`);
    }
    return lines.join('\n');
  }

  // Readable HTTP message with the searched values marked.
  function readable(bytes, terms) {
    let html = escapeHtml(new TextDecoder().decode(bytes).replace(/\r\n/g, '\n').trim());
    terms.forEach(([, v]) => { html = html.split(escapeHtml(v)).join(`<mark>${escapeHtml(v)}</mark>`); });
    return html;
  }

  function renderWire() {
    const { d, mtc, moj } = wire, side = wireSide, req = side === 'request';
    const terms = (req
      ? [['Document number', d.card], ['Full name', d.name], ['Date of birth', d.birth]]
      : [['Document number', d.card], ['Answer', (d.body || {}).status]]).filter(t => t[1]);
    const a = bytesOf(mtc.plain[side]), c = bytesOf(moj.plain[side]);
    const enc = mtc.secure[side], far = moj.secure && moj.secure[side], b = bytesOf(enc);
    const setup = encryptedStart(enc), same = far && far.sha256 === enc.sha256;
    const tls = mtc.secure.tls;
    const arrow = (l, r) => (req ? `${l} → ${r}` : `${r} → ${l}`);
    const col = (cls, title, where, badge, code, note) => `<div class="wire-col ${cls}"><div class="log-head"><span class="log-icon">${icon(cls === 'secret' ? 'lock' : 'book')}</span>`
      + `<div><strong>${escapeHtml(title)}</strong><small>${escapeHtml(T(where))}</small></div>${badge}</div><pre><code>${code}</code></pre><p class="wire-note">${note}</p></div>`;
    const open = `<span class="status checking">${escapeHtml(T('readable'))}</span>`;
    const closed = `<span class="status up">${escapeHtml(T('encrypted'))}</span>`;
    const cell = yes => (yes ? `<td class="found">${escapeHtml(T('found'))}</td>` : `<td class="hidden-ok">${escapeHtml(T('not found'))}</td>`);
    const local = n => escapeHtml(T('{n} bytes, plain HTTP on the local network', { n: num(n) }));
    wireBody.innerHTML = `<div class="wire-grid">`
      + col('', arrow('DNTT', 'ss-mtc'), 'inside MTC', open, readable(a, terms), local(mtc.plain[side].bytes))
      + col('secret', arrow('ss-mtc', 'ss-moj'), 'between the ministries', closed, hexDump(b, setup),
        escapeHtml(T('First {shown} of {n} encrypted bytes.', { shown: Math.min(ROWS * PER_ROW, b.length - setup), n: num(b.length - setup) }) + (tls ? ` ${tls.version} · ${tls.cipher}` : '')))
      + col('', arrow('ss-moj', 'DNRN'), 'inside MOJ', open, readable(c, terms), local(moj.plain[side].bytes))
      + `</div><div class="table-card"><table class="wire-search"><thead><tr><th>${escapeHtml(T('Search in every captured byte'))}</th><th>${arrow('DNTT', 'ss-mtc')}</th><th>${arrow('ss-mtc', 'ss-moj')}</th><th>${arrow('ss-moj', 'DNRN')}</th></tr></thead><tbody>`
      + terms.map(([label, v]) => `<tr><td>${escapeHtml(T(label))} <code>${escapeHtml(v)}</code></td>${cell(contains(a, v))}${cell(contains(b, v))}${cell(contains(c, v))}</tr>`).join('')
      + `</tbody></table></div><p class="wire-proof">${same
        ? `${icon('check')} <span>${T('<strong>Same bytes at both ends.</strong> ss-mtc and ss-moj both captured {n} bytes with the SHA-256 {hash}.', { n: num(enc.bytes), hash: `<code>${enc.sha256.slice(0, 24)}…</code>` })}</span>`
        : `${icon('alert')} <span>${escapeHtml(T(far ? 'The captures at the two ends differ: another message used the connection at the same time. Run it again.' : 'The other end of the connection was not captured. Run it again.'))}</span>`}</p>`;
  }

  async function fetchWire(d) {
    const mine = ++wireRun;
    const say = text => { if (mine === wireRun) wireBody.innerHTML = `<p class="logs-empty">${escapeHtml(T(text))}</p>`; };
    if (!d || !d.xroadId) return say('X-Road stopped this request before the exchange was completed, so there is nothing to compare.');
    const get = async url => { const r = await fetch(url, { cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); };
    try {
      const at = '/exchange/' + encodeURIComponent(d.xroadId);
      const mtc = await get('/demo/wire/mtc' + at);
      if (!mtc.secure) return say('The encrypted connection of this exchange was not captured. Run it again.');
      const moj = await get('/demo/wire/moj' + at + `?conn=${encodeURIComponent(mtc.secure.conn)}&from=${mtc.from}&to=${mtc.to}`);
      if (mine !== wireRun) return;
      wire = { d, mtc, moj };
      renderWire();
    } catch {
      say('The capture is not available. Start it with: docker compose up -d wire-mtc wire-moj');
    }
  }

  // ---------- Server logs ----------
  // After an exchange, each Security Server is asked for its record of it,
  // through X-Road itself: the getSecurityServerOperationalData metaservice,
  // sent by DNTT via ss-mtc (DNTT sees only exchanges it took part in). The
  // DNRN register's own access log comes from its read-only debug endpoint.
  const logsEl = $('logs'), logsGrid = $('logs-grid');
  if (localStorage.getItem('demo-logs') !== 'closed') logsEl.open = true;
  logsEl.addEventListener('toggle', () => localStorage.setItem('demo-logs', logsEl.open ? 'open' : 'closed'));
  const LOG_SOURCES = [
    { key: 'mtc', code: '4321', server: 'ss-mtc', title: 'ss-mtc · Security Server · MTC', icon: 'shield' },
    { key: 'moj', code: '1234', server: 'ss-moj', title: 'ss-moj · Security Server · MOJ', icon: 'shield' },
    { key: 'dnrn', title: 'DNRN register', icon: 'database' },
  ];
  let logRun = 0;

  function opmonEnvelope(code, server, from, to) {
    const idp = '<id:xRoadInstance>TEST</id:xRoadInstance><id:memberClass>GOV</id:memberClass>';
    return `<?xml version="1.0" encoding="UTF-8"?>
<SOAP-ENV:Envelope xmlns:SOAP-ENV="http://schemas.xmlsoap.org/soap/envelope/" xmlns:id="http://x-road.eu/xsd/identifiers" xmlns:xrd="http://x-road.eu/xsd/xroad.xsd" xmlns:om="http://x-road.eu/xsd/op-monitoring.xsd">
<SOAP-ENV:Header>
<xrd:client id:objectType="SUBSYSTEM">${idp}<id:memberCode>4321</id:memberCode><id:subsystemCode>DNTT</id:subsystemCode></xrd:client>
<xrd:service id:objectType="SERVICE">${idp}<id:memberCode>${code}</id:memberCode><id:serviceCode>getSecurityServerOperationalData</id:serviceCode></xrd:service>
<xrd:securityServer id:objectType="SERVER">${idp}<id:memberCode>${code}</id:memberCode><id:serverCode>${server}</id:serverCode></xrd:securityServer>
<xrd:id>${uuid()}</xrd:id><xrd:userId>${USER_ID}</xrd:userId><xrd:protocolVersion>4.0</xrd:protocolVersion>
</SOAP-ENV:Header>
<SOAP-ENV:Body><om:getSecurityServerOperationalData><om:searchCriteria><om:recordsFrom>${from}</om:recordsFrom><om:recordsTo>${to}</om:recordsTo></om:searchCriteria></om:getSecurityServerOperationalData></SOAP-ENV:Body>
</SOAP-ENV:Envelope>`;
  }

  // The answer is multipart: a SOAP part, then the records as gzipped JSON.
  async function readOpmon(code, server, from, to) {
    const r = await fetch('/demo/opmon', {
      method: 'POST', cache: 'no-store',
      headers: { 'Content-Type': 'text/xml; charset=utf-8' },
      body: opmonEnvelope(code, server, from, to),
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const buf = new Uint8Array(await r.arrayBuffer());
    let start = -1;
    for (let i = 0; i < buf.length - 2; i++) if (buf[i] === 0x1f && buf[i + 1] === 0x8b && buf[i + 2] === 0x08) { start = i; break; }
    if (start < 0) {
      const f = new TextDecoder().decode(buf).match(/<faultstring>([^<]*)/);
      throw new Error(f ? f[1] : 'no records in the answer');
    }
    const b = ((r.headers.get('content-type') || '').match(/boundary="?([^";]+)/) || [])[1];
    let end = buf.length;
    if (b) {
      const tail = new TextEncoder().encode('\r\n--' + b);
      search: for (let j = buf.length - tail.length; j > start; j--) {
        for (let k = 0; k < tail.length; k++) if (buf[j + k] !== tail[k]) continue search;
        end = j; break;
      }
    }
    const stream = new Blob([buf.slice(start, end)]).stream().pipeThrough(new DecompressionStream('gzip'));
    return (JSON.parse(await new Response(stream).text()).records) || [];
  }

  const pad = (n, w = 2) => String(n).padStart(w, '0');
  const clock = ms => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`; };
  const hdr = (h, name) => { const k = Object.keys(h || {}).find(x => x.toLowerCase() === name); return k ? h[k] : '—'; };
  const row = (k, v) => `<dt>${escapeHtml(T(k))}</dt><dd>${v}</dd>`;
  const code = v => `<code>${escapeHtml(v == null || v === '' ? '—' : String(v))}</code>`;

  function opmonRows(x) {
    const client = [x.clientXRoadInstance, x.clientMemberClass, x.clientMemberCode, x.clientSubsystemCode].filter(Boolean).join(':');
    const service = [x.serviceXRoadInstance, x.serviceMemberClass, x.serviceMemberCode, x.serviceSubsystemCode].filter(Boolean).join(':');
    return row('Record', escapeHtml(T(x.securityServerType === 'Client' ? 'client side (consumer)' : 'provider side (producer)')))
      + row('Message ID', code(x.messageId))
      + row('Client', code(client))
      + row('Service', code(service + ' · ' + x.serviceCode))
      + row('Request', code(`${x.restMethod || ''} ${x.restPath || ''}`.trim()))
      + row('User', code(x.messageUserId))
      + row('Request in', code(clock(x.requestInTs)))
      + row('Response out', code(clock(x.responseOutTs)))
      + row('Time on this server', `<strong>${x.responseOutTs - x.requestInTs} ms</strong>`)
      + row('Size', escapeHtml(T('{req} B request · {res} B response', { req: x.requestSize, res: x.responseSize })))
      + row('Result', x.succeeded ? `<span class="status up">${escapeHtml(T('succeeded'))} · ${x.statusCode || 200}</span>`
                                  : `<span class="status down">${escapeHtml(T('failed'))}${x.faultCode ? ' · ' + escapeHtml(x.faultCode) : ''}</span>`);
  }
  function dnrnRows(e) {
    return row('Record', escapeHtml(T('access log of the register')))
      + row('Received', code(clock(Date.parse(e.receivedAt))))
      + row('Request', code(`${e.method} ${e.path}`))
      + row('From (X-Road-Client)', code(hdr(e.headers, 'x-road-client')))
      + row('Message ID', code(hdr(e.headers, 'x-road-id')))
      + row('User', code(hdr(e.headers, 'x-road-userid')))
      + row('Transaction ID', code(e.transactionId))
      + row('Result', `<span class="status ${e.status < 400 ? 'up' : 'down'}">HTTP ${e.status}</span>`);
  }
  function renderLogs(state) {
    logsGrid.innerHTML = LOG_SOURCES.map(s => {
      const st = state[s.key] || {};
      let badge, body;
      if (st.rec) { badge = `<span class="status up">${escapeHtml(T('recorded'))}</span>`; body = `<dl class="log-dl">${s.key === 'dnrn' ? dnrnRows(st.rec) : opmonRows(st.rec)}</dl>`; }
      else if (st.error) { badge = `<span class="status down">${escapeHtml(T('not available'))}</span>`; body = `<p class="log-wait">${escapeHtml(st.error)}</p>`; }
      else { badge = `<span class="status checking">${escapeHtml(T('waiting'))}</span>`; body = `<p class="log-wait">${escapeHtml(T('Waiting for the server to write its record…'))}</p>`; }
      return `<div class="log-card"><div class="log-head"><span class="log-icon">${icon(s.icon)}</span>`
        + `<div><strong>${escapeHtml(T(s.title))}</strong><small>${escapeHtml(T(s.key === 'dnrn' ? 'read from the register' : 'read through X-Road'))}</small></div>${badge}</div>${body}</div>`;
    }).join('');
  }

  async function fetchLogs(d) {
    const mine = ++logRun;
    if (!d || !d.xroadId) {
      logsGrid.innerHTML = `<p class="logs-empty">${escapeHtml(T('This exchange has no X-Road message ID, so there is nothing to look up.'))}</p>`;
      return;
    }
    const state = {};
    renderLogs(state);
    const to = Math.floor(Date.now() / 1000) + 1, from = to - 600;
    // Operational records reach the monitoring database a few seconds after the exchange.
    for (let attempt = 0; attempt < 10 && mine === logRun; attempt++) {
      if (attempt) await new Promise(res => setTimeout(res, 2000));
      await Promise.all(LOG_SOURCES.map(async s => {
        if (state[s.key] && state[s.key].rec) return;
        try {
          if (s.key === 'dnrn') {
            const j = await (await fetch('/demo/dnrn/debug/requests', { cache: 'no-store' })).json();
            const e = (j.requests || []).find(x => hdr(x.headers, 'x-road-id') === d.xroadId);
            if (e) state[s.key] = { rec: e };
          } else {
            const recs = await readOpmon(s.code, s.server, from, Math.min(to + attempt * 2, Math.floor(Date.now() / 1000)));
            const rec = recs.find(x => x.messageId === d.xroadId && x.serviceCode === d.doc);
            if (rec) state[s.key] = { rec };
          }
        } catch (e) {
          state[s.key] = { error: T('Could not read the log: {msg}', { msg: e.message || String(e) }) };
        }
      }));
      if (mine !== logRun) return;
      renderLogs(state);
      if (LOG_SOURCES.every(s => state[s.key] && (state[s.key].rec || state[s.key].error))) break;
    }
    LOG_SOURCES.forEach(s => { if (!state[s.key]) state[s.key] = { error: T('No record found yet. Records are written a few seconds after the exchange: run it again or reopen this panel.') }; });
    renderLogs(state);
  }

  // ---------- Result ----------
  function showResult(d) {
    let cls, ic, title, text;
    if (d.fatal || d.error) {
      const h = d.error ? hintFor(d.error, d.doc || doc) : { long: d.fatal };
      cls = 'error'; ic = 'alert';
      title = T('Exchange stopped by X-Road');
      text = `${escapeHtml(h.long)}${d.error ? ` <code>${escapeHtml(d.error.type)}</code>` : ''}`;
    } else if (d.body && d.body.status === 'HOLDER_MISMATCH') {
      cls = 'invalid'; ic = 'x';
      title = T("This is not the applicant's document");
      text = escapeHtml(T('The number exists, but the name or date of birth does not match the holder in the register. DNTT must not accept this document.'));
    } else if (d.body && d.body.valid) {
      cls = 'valid'; ic = 'check';
      title = T('{doc} is VALID', { doc: T(DOCS[d.doc].label) });
      text = escapeHtml(T('{desc} It belongs to the applicant. Valid until {date}. DNTT can proceed with the driver\'s license application.', { desc: T(d.body.statusDescription), date: d.body.expiryDate || d.body.validUntil || '—' }));
    } else {
      cls = 'invalid'; ic = 'x';
      const st = d.body ? d.body.status : 'UNKNOWN';
      title = T('{doc} is NOT valid · {status}', { doc: T(DOCS[d.doc].label), status: escapeHtml(T(st)) });
      text = `${escapeHtml(d.body ? T(d.body.statusDescription) : '')}${d.body && d.body.reason ? ' ' + escapeHtml(T('Reason: {reason}.', { reason: T(d.body.reason) })) : ''} ${T('DNTT must not accept this document.')}`;
    }
    result.className = `result show ${cls}`;
    result.innerHTML = `
      <div class="result-icon">${icon(ic)}</div>
      <div><h4>${title}</h4><p>${text}</p></div>
      <div class="result-meta"><strong>${d.ms != null ? d.ms + ' ms' : '—'}</strong>${T('live via X-Road')}<br><code>${escapeHtml(d.xroadId || '')}</code></div>`;
  }
})();
