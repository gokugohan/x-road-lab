'use strict';
// Page of a registry: API specification, requests received and test data.
const VIEWS = { api: 'API specification', requests: 'Requests', 'test-data': 'Test data' };
const TONE = { ACTIVE: 'ok', CLEAR: 'ok', true: 'ok', NOT_FOUND: 'warn', SUSPENDED: 'bad', CLOSED: 'bad', NOT_CLEAR: 'bad', false: 'bad' };
const WORDS = { true: 'Yes', false: 'No' };

const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const getJson = (url) => fetch(url, { cache: 'no-store' }).then((r) => r.json());
const at = (obj, path) => path.split('.').reduce((o, k) => o?.[k], obj);
const cell = (v) => (v === undefined || v === null ? '–' : TONE[v] ? `<span class="pill ${TONE[v]}">${esc(WORDS[v] || v)}</span>` : esc(v));

let timer;
function showView() {
  const [name, service] = location.hash.slice(1).split('/');
  const view = VIEWS[name] ? name : 'api';
  document.querySelectorAll('.view').forEach((v) => { v.hidden = v.id !== 'view-' + view; });
  document.querySelectorAll('.nav a').forEach((a) => a.classList.toggle('active', a.getAttribute('href') === '#' + view));
  $('#heading').textContent = VIEWS[view];
  if (view === 'api') SpecPage.select(service);
  clearInterval(timer);
  if (view === 'requests') { loadRequests(); timer = setInterval(loadRequests, 3000); }
}

async function loadRequests() {
  try {
    const { requests } = await getJson('ui/requests');
    if (!requests.length) return;
    $('#requests-body').innerHTML = requests.map((r) => `<tr>
      <td class="mono nowrap">${esc(new Date(r.receivedAt).toLocaleTimeString('en-GB'))}</td>
      <td class="mono small">${r.client ? esc(r.client) : '<span class="pill warn">not via X-Road</span>'}</td>
      <td>${esc(r.userId || '–')}</td>
      <td class="mono">${esc(r.request.tin || '–')}</td>
      <td>${r.status ? cell(r.status) : `<span class="pill bad">Refused</span> <span class="muted small">${esc(r.result)}</span>`}</td>
      <td class="mono small">${esc(r.messageId || '–')}</td>
    </tr>`).join('');
  } catch { /* shown again at the next refresh */ }
}

async function start() {
  const [inst, index] = await Promise.all([getJson('ui/institution'), getJson('api/v1/')]);
  document.title = `${inst.name} (simulation)`;
  $('#mark').textContent = inst.mark;
  $('#name').textContent = inst.name;
  $('#full-name').textContent = inst.fullName;
  $('#test-head').innerHTML = `<tr>${inst.columns.map(([label]) => `<th>${esc(label)}</th>`).join('')}</tr>`;
  $('#test-body').innerHTML = inst.samples.map((s) => `<tr>${inst.columns.map(([, path]) => `<td>${cell(at(s, path))}</td>`).join('')}</tr>`).join('');
  SpecPage.setIndex(index);
}

window.addEventListener('hashchange', showView);
showView();
start();
