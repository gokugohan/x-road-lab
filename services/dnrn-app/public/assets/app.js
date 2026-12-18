'use strict';
// DNRN landing page: Live (requests as they arrive), API specification, Test data
// and the Security Server log (sslog.js).

const VIEWS = { live: 'Live', api: 'API specification', 'test-data': 'Test data', log: 'Security Server log' };
const STATUS = {
  VALID: ['ok', 'Valid'],
  EXPIRED: ['warn', 'Expired'],
  CANCELLED: ['bad', 'Canceled'],
  REVOKED: ['bad', 'Revoked'],
  HOLDER_MISMATCH: ['bad', 'Wrong person'],
  NOT_FOUND: ['warn', 'Not found'],
  INVALID_NUMBER: ['bad', 'Invalid number'],
};
const REGISTER = { IdentityCard: 'identity cards', Passport: 'passports', CriminalRecord: 'criminal records' };
const POS = [0, 50, 100];

// Timeline of the portal's live demo (portal/html/assets/demo.js), in ms.
// There the packet takes four steps to come from DNTT to DNRN (move,
// hold, move, hold, move), so it reaches DNRN 4.6 s after DNTT sent it. The
// real request arrives here about 0.1 s after it was sent, so this page waits
// before playing it: both screens then show the packet arriving together.
const TIMING = { move: 1000, hold: 800, dnrnWork: 1600 };
const ARRIVE_AFTER_SEND = 3 * TIMING.move + 2 * TIMING.hold;
// Time X-Road takes to bring a request from DNTT to here, when the request
// does not say (the portal sends the header X-DNTT-Sent-At, see deliveryMs).
const XROAD_DELIVERY = 150;

let index = null;      // GET api/v1/
let overview = null;   // GET ui/overview (test data, request counts)
let requests = [];     // newest first
let activeTab = null;
const queue = [];
let playing = false;
let sslog = null;      // the Security Server log, loaded when first opened

const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n, w = 2) => String(n).padStart(w, '0');
const clock = (iso) => { const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`; };
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms) => new Promise((r) => setTimeout(r, reduced ? 80 : ms));
const pill = (code) => {
  const [cls, label] = STATUS[code] || ['', code || '–'];
  return `<span class="pill ${cls}">${esc(label)}</span>`;
};
const statusOf = (r) => (r.response && r.response.status) || (r.status === 200 ? null : 'HTTP ' + r.status);

// ---------- Views ----------
function showView() {
  // #api/Passport opens the specification of one service.
  const [name, service] = location.hash.slice(1).split('/');
  const view = VIEWS[name] ? name : 'live';
  if (view === 'api') SpecPage.select(service);
  if (view === 'log' && !sslog) sslog = SSLog.mount($('#view-log'), 'ui/security-server-log');
  document.querySelectorAll('.view').forEach((v) => { v.hidden = v.id !== 'view-' + view; });
  document.querySelectorAll('.nav a').forEach((a) => a.classList.toggle('active', a.getAttribute('href') === '#' + view));
  $('#heading').textContent = VIEWS[view];
}

// ---------- Live ----------
const packet = $('#packet');
const node = (i) => document.querySelector(`[data-node="${i}"]`);

function movePacket(from, to, cls) {
  packet.className = 'packet' + (cls ? ' ' + cls : '');
  packet.style.transition = 'none';
  packet.style.left = POS[from] + '%';
  packet.style.opacity = '1';
  void packet.offsetWidth;
  packet.style.transition = '';
  packet.style.left = POS[to] + '%';
}

function activate(i) { [0, 1, 2].forEach((j) => node(j).classList.toggle('active', j === i)); }

function caption(n, text, state) {
  const el = $('#caption');
  el.className = 'caption' + (state ? ' ' + state : '');
  el.innerHTML = `<span class="num">${n}</span>${esc(text)}`;
}

function bodyText(q) {
  return [...Object.entries(q).filter(([k]) => k !== 'holder').map(([, v]) => v), q.holder.fullName, q.holder.dateOfBirth].join(' · ');
}

function detailHtml(r, stage) {
  const received = `
    <div class="src">1 · Received</div>
    <dl class="kv" style="margin:6px 0 14px">
      <dt>From</dt><dd class="mono">${esc(r.client || 'not via X-Road')}</dd>
      <dt>Service</dt><dd class="mono">${esc(r.service || '–')}</dd>
      <dt>Request</dt><dd class="mono">${esc(r.method)} ${esc(r.path)}</dd>
      ${r.request ? `<dt>Body</dt><dd class="mono">${esc(bodyText(r.request))} <span class="muted small">masked in the log</span></dd>` : ''}
      <dt>Message ID</dt><dd class="mono">${esc(r.headers['x-road-id'] || '–')}</dd>
      <dt>At</dt><dd class="mono">${esc(clock(r.receivedAt))}</dd>
    </dl>`;
  if (stage < 2) return received;
  const rules = `
    <div class="src">2 · Processed</div>
    <ul class="rules" style="margin:6px 0 14px">${r.steps.map((s) => `
      <li><span class="${s.ok ? 'ok' : 'no'}">${s.ok ? '✓' : '✗'}</span><span>${esc(s.rule)}${s.detail ? ` <span class="muted small">${esc(s.detail)}</span>` : ''}</span></li>`).join('')}
    </ul>`;
  if (stage < 3) return received + rules;
  const body = r.response ? JSON.stringify(r.response, null, 2) : '';
  return received + rules + `
    <div class="src">3 · Returned</div>
    <div class="row" style="margin:6px 0 8px">${pill(statusOf(r))}<span class="muted small">HTTP ${r.status} · ${r.durationMs.toFixed(1)} ms in DNRN</span></div>
    <pre class="code" style="max-height:200px;font-size:11.5px">${esc(body)}</pre>`;
}

async function play(r) {
  const detail = $('#detail');
  [0, 1, 2].forEach((j) => { node(j).classList.remove('failed'); node(j).querySelector('.stamp').textContent = ''; });
  $('#register-name').textContent = REGISTER[r.service] || 'documents';

  // 1. Received from ss-moj (DNTT step 5)
  activate(0);
  movePacket(0, 1);
  node(0).querySelector('.stamp').textContent = r.client ? 'via X-Road' : 'direct';
  caption(1, `Request coming from ${r.client ? 'ss-moj' : 'a direct caller'}…`);
  detail.innerHTML = '<p class="muted" style="margin:0">Request on its way…</p>';
  await wait(TIMING.move);
  activate(1);
  node(1).querySelector('.stamp').textContent = '✓ ' + clock(r.receivedAt);
  caption(1, `Request received from ${r.client || 'a direct caller'} · ${r.service || r.path}`);
  detail.innerHTML = detailHtml(r, 1);

  // 2. Processed: the register applies its rules one by one (DNTT step 6)
  await wait(300);
  activate(2);
  movePacket(1, 2);
  caption(2, `Checking the ${REGISTER[r.service] || 'document'} register`);
  detail.innerHTML = detailHtml(r, 2);
  const items = [...detail.querySelectorAll('.rules li')];
  const gap = Math.min(380, (TIMING.dnrnWork - 600) / Math.max(1, items.length));
  for (const li of items) { await wait(gap); li.classList.add('show'); }
  await wait(Math.max(0, TIMING.dnrnWork - 300 - gap * items.length));
  const failed = r.steps.some((s) => !s.ok);
  node(2).querySelector('.stamp').textContent = failed ? '✗ ' + (statusOf(r) || '') : '✓ ' + (statusOf(r) || '');
  if (failed) node(2).classList.add('failed');

  // 3. Returned to ss-moj (DNTT step 7)
  activate(0);
  movePacket(2, 0, 'response');
  caption(3, `Answer returned to ss-moj · ${statusOf(r) || 'HTTP ' + r.status} · ${r.durationMs.toFixed(1)} ms in DNRN`);
  detail.innerHTML = detailHtml(r, 3);
  detail.querySelectorAll('.rules li').forEach((li) => li.classList.add('show'));
  await wait(TIMING.move);
  activate(-1);
  packet.style.opacity = '0';
  caption(3, `Done · ${statusOf(r) || 'HTTP ' + r.status} returned to ${r.client || 'the caller'}`, 'done');
}

// Plays the queued requests one after the other, each not before its start time.
async function drain() {
  if (playing) return;
  playing = true;
  while (queue.length) {
    const { r, startAt } = queue.shift();
    const early = startAt - performance.now();
    if (early > 0) {
      caption(1, "Request on its way through ss-mtc and ss-moj…");
      await new Promise((res) => setTimeout(res, early));
    }
    await play(r);
  }
  playing = false;
}

// A request from X-Road plays when the packet on the DNTT page leaves ss-moj
// (one move before it arrives). The request left DNTT deliveryMs before it
// got here and was processed durationMs ago.
function startTime(r) {
  if (!r.viaXRoad || reduced) return performance.now();
  return performance.now() + Math.max(0, ARRIVE_AFTER_SEND - TIMING.move - (r.deliveryMs ?? XROAD_DELIVERY) - r.durationMs);
}

function renderRequests() {
  if (!requests.length) return;
  $('#req-body').innerHTML = requests.map((r, i) => `
    <tr class="clickable" data-i="${i}">
      <td class="nowrap mono small">${esc(clock(r.receivedAt))}</td>
      <td><code>${esc(r.service || '–')}</code></td>
      <td class="mono small">${r.client ? esc(r.client) : '<span class="pill warn">not via X-Road</span>'}</td>
      <td>${pill(statusOf(r))}</td>
      <td class="mono small">${esc(r.headers['x-road-id'] || '–')}</td>
    </tr>`).join('');
}

function connect() {
  const es = new EventSource('ui/events');
  es.onopen = () => { $('#live-pill').className = 'pill ok'; $('#live-pill').textContent = 'Live'; };
  es.onerror = () => { $('#live-pill').className = 'pill bad'; $('#live-pill').textContent = 'Reconnecting…'; };
  es.addEventListener('request', (e) => {
    const r = JSON.parse(e.data);
    if (!r.service) return; // only document queries, not health checks
    requests.unshift(r);
    requests.length = Math.min(requests.length, 50);
    renderRequests();
    if (queue.length < 5) queue.push({ r, startAt: startTime(r) });
    drain();
    loadIndex(); // refresh request counters
  });
}

// ---------- Test data ----------
function renderTestData() {
  if (!overview) return;
  if (!activeTab) activeTab = overview.services[0].id;
  $('#test-tabs').innerHTML = overview.services.map((s) =>
    `<button type="button" data-tab="${esc(s.id)}" class="${s.id === activeTab ? 'on' : ''}">${esc(s.xroadServiceCode)}</button>`).join('');
  const svc = overview.services.find((s) => s.id === activeTab);
  $('#test-body').innerHTML = svc.samples.map((x) =>
    `<tr><td class="mono">${esc(x.number)}</td><td>${esc(x.holder.fullName)}</td><td class="mono">${esc(x.holder.dateOfBirth)}</td><td>${pill(x.status)}</td><td class="muted">${esc(x.detail || '')}</td></tr>`).join('');
}

async function loadIndex() {
  try {
    [index, overview] = await Promise.all(['api/v1/', 'ui/overview'].map((u) => fetch(u, { cache: 'no-store' }).then((r) => r.json())));
    SpecPage.setIndex(index);
    renderTestData();
  } catch { /* the live pill shows connection problems */ }
}

async function loadRecent() {
  try {
    const q = await (await fetch('ui/requests', { cache: 'no-store' })).json();
    requests = q.requests.filter((r) => r.service);
    renderRequests();
  } catch { /* ignore */ }
}

document.addEventListener('click', (e) => {
  const tab = e.target.closest('[data-tab]');
  if (tab) { activeTab = tab.dataset.tab; renderTestData(); return; }
  const row = e.target.closest('tr[data-i]');
  if (row) { queue.length = 0; queue.push({ r: requests[Number(row.dataset.i)], startAt: 0 }); drain(); }
});
window.addEventListener('hashchange', showView);

showView();
loadIndex();
loadRecent();
connect();
