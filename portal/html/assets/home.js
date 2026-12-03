// Landing page: component status, KPIs, quick reference, progress, commands.
(function () {
  const { escapeHtml, copyButton, addCopyButtons, icon } = window.Portal;
  const T = window.I18N.t;

  const SERVICES = [
    {
      id: 'cs', icon: 'globe', name: 'Central Server', role: 'Governs instance TEST: members, trust services, global configuration',
      url: 'https://localhost:4000', login: 'admin',
      internal: 'cs (container central-service)', ports: '4000 → UI',
      guide: 'docs.html?doc=guide#1-central-server',
    },
    {
      id: 'ss-moj', icon: 'shield', name: 'Security Server · Ministry of Justice', role: 'ss-moj · hosts DNRN (provider) and the management services',
      url: 'https://localhost:1000', login: 'admin',
      internal: 'ss-moj', ports: '1000 → UI · 1080 → HTTP · 1443 → HTTPS',
      guide: 'docs.html?doc=guide#2-security-server-ss-moj',
    },
    {
      id: 'ss-mtc', icon: 'shield', name: 'Security Server · Min. of Transport and Communications', role: 'ss-mtc · hosts DNTT (consumer)',
      url: 'https://localhost:2000', login: 'admin',
      internal: 'ss-mtc', ports: '2000 → UI · 2080 → HTTP · 2443 → HTTPS',
      guide: 'docs.html?doc=guide#3-security-server-ss-mtc',
    },
    {
      id: 'dnrn', icon: 'database', name: 'DNRN identity card register', role: 'Information system of DNRN (mock with fictional data)',
      url: '/repo/services/dnrn/openapi.yaml', urlLabel: 'OpenAPI description', login: '—',
      internal: 'http://dnrn:8080/api', ports: 'internal only',
      guide: 'docs.html?doc=guide#6-scenario-identity-card-validation',
    },
    {
      id: 'ca', icon: 'award', name: 'Test CA and trust services', role: 'Certificate authority, OCSP responder, timestamping, ACME',
      url: 'http://localhost:8888/testca/', login: '—',
      internal: 'OCSP http://ca:8888 · TSA http://ca:8899 · ACME http://ca:8887', ports: '8888',
      guide: 'docs.html?doc=readme#ca-certificates',
    },
    {
      id: 'is', icon: 'server', name: 'Example information system', role: 'Workshop test SOAP services (TestService)',
      url: 'http://localhost:3080/example-adapter/Endpoint?wsdl', urlLabel: 'Open WSDL', login: '—',
      internal: 'http://is:8080/example-adapter/Endpoint', ports: '3080',
      guide: 'docs.html?doc=guide#42-add-the-soap-services',
    },
  ];

  const SETTINGS = [
    ['Instance identifier', 'TEST'],
    ['Central Server address', 'cs'],
    ['Member class', 'GOV (Government)'],
    ['Ministry of Justice', 'TEST:GOV:1234'],
    ['Ministry of Transport and Communications', 'TEST:GOV:4321'],
    ['ACME server directory URL', 'http://ca:8887'],
    ['OCSP responder URL', 'http://ca:8888'],
    ['TSA URL', 'http://ca:8899'],
    ['Certificate profile', 'ee.ria.xroad.common.certificateprofile.impl.BasicACMECertificateProfileInfoProvider'],
    ['Security Server codes / DNS names', 'ss-moj, ss-mtc'],
    ['Management WSDL address', 'http://cs/managementservices.wsdl'],
    ['Management services address', 'https://cs:4002/managementservice/manage/'],
    ['DNRN OpenAPI description', 'http://dnrn:8080/openapi.yaml'],
    ['Test service WSDL', 'http://is:8080/example-adapter/Endpoint?wsdl'],
  ];

  const STEPS = [
    ['before-you-begin', '0. Start the environment', 'docker compose up -d, then export the CA certificates'],
    ['11-log-in-and-initialize', '1.1 Central Server: initialize', 'Instance TEST, address cs, PIN'],
    ['12-add-the-member-classes', '1.2 Add member classes', 'COM and GOV'],
    ['13-add-the-certification-service', '1.3 Add the certification service', 'ca.pem, ACME URL, OCSP responder'],
    ['14-add-the-timestamping-service', '1.4 Add the timestamping service', 'tsa.pem, http://ca:8899'],
    ['15-add-the-members', '1.5 Add the members', 'Ministry of Justice (GOV 1234) with MANAGEMENT, Ministry of Transport and Communications (GOV 4321)'],
    ['16-set-the-management-services-provider', '1.6 Set the management services provider', 'TEST:GOV:1234:MANAGEMENT'],
    ['17-add-the-signing-keys', '1.7 Add the signing keys', 'Internal and external configuration'],
    ['21-initial-configuration', '2.1 ss-moj: initial configuration', 'Anchor, owner GOV 1234, server code ss-moj'],
    ['23-add-the-timestamping-service', '2.3 ss-moj: add the timestamping service', 'Test TSA'],
    ['24-order-the-certificates-with-acme', '2.4 ss-moj: order certificates with ACME', 'auth and sign keys'],
    ['25-register-the-authentication-certificate', '2.5 ss-moj: register the auth certificate', 'Wait until the owner is REGISTERED'],
    ['26-add-the-management-subsystem', '2.6 ss-moj: add the MANAGEMENT subsystem', 'Then set the management Security Server on the Central Server'],
    ['27-configure-the-management-services', '2.7 ss-moj: configure the management services', 'WSDL, service URL, TLS off, access rights'],
    ['31-initial-configuration', '3.1 ss-mtc: initial configuration', 'Anchor, owner GOV 4321, server code ss-mtc'],
    ['33-add-the-timestamping-service', '3.3 ss-mtc: add the timestamping service', 'Test TSA'],
    ['34-order-the-certificates-with-acme', '3.4 ss-mtc: order certificates with ACME', 'auth and sign keys'],
    ['35-register-the-authentication-certificate', '3.5 ss-mtc: register the auth certificate', 'Wait until the owner is REGISTERED'],
    ['36-add-the-testclient-subsystem', '3.6 ss-mtc: add the TestClient subsystem', 'Connection type HTTP'],
    ['41-add-the-testservice-subsystem', '4.1 ss-moj: add the TestService subsystem', ''],
    ['42-add-the-soap-services', '4.2 Add the SOAP services', 'WSDL from the example information system'],
    ['43-grant-access-rights', '4.3 Grant access rights', 'TestClient → all services'],
    ['44-add-a-rest-service', '4.4 Add the REST service', 'XRoadStatistics (needs internet access)'],
    ['5-test-the-environment', '5. Test the environment', 'Send the example requests'],
    ['61-add-the-dnrn-subsystem-on-ss-moj', '6.1 ss-moj: add the DNRN subsystem', 'TEST:GOV:1234:DNRN'],
    ['62-publish-the-identitycard-service', '6.2 ss-moj: publish the IdentityCard service', 'OpenAPI http://dnrn:8080/openapi.yaml'],
    ['63-add-the-dntt-subsystem-on-ss-mtc', '6.3 ss-mtc: add the DNTT subsystem', 'TEST:GOV:4321:DNTT, connection type HTTP'],
    ['64-grant-dntt-access-to-identitycard', '6.4 ss-moj: grant DNTT access', 'IdentityCard → DNTT'],
    ['65-run-the-demonstration', '6.5 Run the demonstration', 'Portal: Live via X-Road'],
  ];

  const COMMANDS = [
    ['Validate an identity card as DNTT (through X-Road)', "scripts/send-request.sh -i -H 'X-Road-Client: TEST/GOV/4321/DNTT' 'http://ss-mtc:8080/r1/TEST/GOV/1234/DNRN/IdentityCard/v1/identity-cards/1002345674/validity'"],
    ['List the services DNTT may call on DNRN', "scripts/send-request.sh -H 'X-Road-Client: TEST/GOV/4321/DNTT' 'http://ss-mtc:8080/r1/TEST/GOV/1234/DNRN/allowedMethods'"],
    ['List the services of TestService', 'scripts/send-request.sh -d @requests/listMethods.xml --header "Content-Type: text/xml" -X POST http://ss-mtc:8080'],
    ['Call getRandom', 'scripts/send-request.sh -d @requests/getRandom.xml --header "Content-Type: text/xml" -X POST http://ss-mtc:8080'],
    ['Call the REST statistics service', "scripts/send-request.sh -X GET -H 'X-Road-Client: TEST/GOV/4321/TestClient' -i 'http://ss-mtc:8080/r1/TEST/GOV/1234/TestService/XRoadStatistics/instances'"],
    ['Follow the logs of a server', 'docker logs -f ss-moj'],
    ['Empty the OCSP cache of a Security Server', 'scripts/clear-ocsp-cache.sh ss-moj'],
  ];

  // ---------- Components ----------
  const rows = document.getElementById('service-rows');
  SERVICES.forEach(s => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><div class="svc-name"><div class="svc-icon">${icon(s.icon)}</div>
        <div><strong>${escapeHtml(T(s.name))}</strong><span class="role">${escapeHtml(T(s.role))}</span></div></div></td>
      <td><span class="status checking" id="status-${s.id}">${T('checking')}</span></td>
      <td><a href="${s.url}" target="_blank" rel="noopener">${escapeHtml(s.url.replace(/\?.*$/, '').replace(/^https?:\/\//, ''))}</a></td>
      <td class="net"><code>${escapeHtml(s.internal)}</code></td>
      <td class="login-row">${s.login === '—' ? '—' : `<span class="admin-login">${T('restricted')}</span>`}</td>
      <td><div class="actions">
        <a class="btn primary sm" href="${s.url}" target="_blank" rel="noopener">${escapeHtml(T(s.urlLabel || 'Open UI'))}</a>
        <a class="btn sm" href="${s.guide}">${T('Guide')}</a>
      </div></td>`;
    rows.appendChild(tr);
  });

  const up = {};
  async function checkStatus(s) {
    const el = document.getElementById('status-' + s.id);
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 8000);
      const r = await fetch('/health/' + s.id, { cache: 'no-store', signal: ctrl.signal });
      clearTimeout(t);
      up[s.id] = r.ok || r.status === 401 || r.status === 403;
      el.className = 'status ' + (up[s.id] ? 'up' : 'down');
      el.textContent = up[s.id] ? T('online') : (r.status >= 502 ? T('not reachable') : 'HTTP ' + r.status);
    } catch {
      up[s.id] = false;
      el.className = 'status down';
      el.textContent = T('not reachable');
    }
  }
  async function checkAll() {
    await Promise.all(SERVICES.map(checkStatus));
    const n = Object.values(up).filter(Boolean).length;
    document.getElementById('kpi-online').textContent = `${n}/${SERVICES.length}`;
  }
  checkAll();
  setInterval(checkAll, 15000);

  // ---------- Settings ----------
  const tbody = document.getElementById('settings-table');
  SETTINGS.forEach(([k, v]) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${escapeHtml(T(k))}</td><td><span class="copy-val"><code>${escapeHtml(v)}</code></span></td>`;
    tr.querySelector('.copy-val').appendChild(copyButton(v));
    tbody.appendChild(tr);
  });

  // ---------- Progress ----------
  const KEY = 'xroad-workshop-progress';
  const done = new Set(JSON.parse(localStorage.getItem(KEY) || '[]'));
  const list = document.getElementById('steps');
  function renderProgress() {
    const n = STEPS.filter(([id]) => done.has(id)).length;
    const label = T('{n} of {total} steps done', { n, total: STEPS.length });
    document.getElementById('progress-label').textContent = label;
    document.getElementById('progress-summary').textContent = label;
    document.getElementById('progress-bar').style.width = (100 * n / STEPS.length) + '%';
  }
  STEPS.forEach(([id, title, desc]) => {
    const li = document.createElement('li');
    if (done.has(id)) li.classList.add('done');
    li.innerHTML = `
      <input type="checkbox" ${done.has(id) ? 'checked' : ''} aria-label="${escapeHtml(T('{title} done', { title: T(title) }))}">
      <div><a class="step-title" href="docs.html?doc=guide#${id}">${escapeHtml(T(title))}</a>
      ${desc ? `<div class="step-desc">${escapeHtml(T(desc))}</div>` : ''}</div>`;
    li.querySelector('input').addEventListener('change', e => {
      e.target.checked ? done.add(id) : done.delete(id);
      li.classList.toggle('done', e.target.checked);
      localStorage.setItem(KEY, JSON.stringify([...done]));
      renderProgress();
    });
    list.appendChild(li);
  });
  document.getElementById('reset-progress').addEventListener('click', () => {
    done.clear();
    localStorage.removeItem(KEY);
    list.querySelectorAll('li').forEach(li => { li.classList.remove('done'); li.querySelector('input').checked = false; });
    renderProgress();
  });
  renderProgress();

  // ---------- Commands ----------
  const cmds = document.getElementById('commands');
  COMMANDS.forEach(([label, cmd]) => {
    const p = document.createElement('p');
    p.className = 'cmd-label';
    p.textContent = T(label);
    const pre = document.createElement('pre');
    pre.innerHTML = `<code>${escapeHtml(cmd)}</code>`;
    cmds.append(p, pre);
  });
  addCopyButtons(cmds);

  // ---------- Administrator details ----------
  // Credentials live in admin/settings.json, which the portal serves on
  // localhost only; the public gateway never forwards /admin/. Without it the
  // page hides the login rows and the setup materials.
  fetch('/admin/settings.json', { cache: 'no-store' })
    .then(r => (r.ok ? r.json() : Promise.reject(r.status)))
    .then(a => {
      document.querySelectorAll('.admin-login').forEach(el => { el.textContent = a.login; });
      [['Token PIN (all servers)', a.pin], ['UI login', a.login]].reverse().forEach(([k, v]) => {
        const tr = document.createElement('tr');
        tr.innerHTML = `<td>${escapeHtml(T(k))}</td><td><span class="copy-val"><code>${escapeHtml(v)}</code></span></td>`;
        tr.querySelector('.copy-val').appendChild(copyButton(v));
        tbody.prepend(tr);
      });
    })
    .catch(() => {
      document.querySelectorAll('.login-row').forEach(el => el.remove());
      const ws = document.getElementById('workshop');
      if (ws) ws.remove();
    });

  // ---------- Tabs ----------
  // Each view is a set of elements with data-view; the URL hash selects one.
  // Older anchors (#usecase, #infrastructure, ...) map to their new tab.
  const TABS = ['overview', 'demo', 'how', 'environment', 'materials'];
  const ALIASES = { usecase: 'overview', infrastructure: 'environment', resources: 'materials', workshop: 'materials' };
  const navLinks = [...document.querySelectorAll('.nav a[data-tab]')];
  function showTab(scroll) {
    const h = location.hash.slice(1);
    let tab = ALIASES[h] || h;
    if (!TABS.includes(tab)) tab = new URLSearchParams(location.search).get('run') ? 'demo' : 'overview';
    document.querySelectorAll('[data-view]').forEach(el => { el.hidden = el.dataset.view !== tab; });
    navLinks.forEach(a => {
      if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    const cur = document.querySelector(`.nav a[data-tab="${tab}"]`), crumb = document.getElementById('crumb');
    if (cur && crumb) crumb.textContent = cur.textContent.trim();
    if (scroll) window.scrollTo({ top: 0, behavior: 'instant' });
  }
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  window.addEventListener('hashchange', () => showTab(true));
  showTab(true);
})();

// How it works · For developers: role, protocol and example switches (remembered).
(() => {
  const root = document.getElementById('api-dev');
  if (!root) return;
  const st = {
    role: localStorage.getItem('api-role') || 'provider',
    proto: localStorage.getItem('api-proto') || 'rest',
    fw: localStorage.getItem('api-fw') || 'http',
  };
  function apply() {
    root.querySelectorAll('[data-set]').forEach(b => {
      const [k, v] = b.dataset.set.split(':');
      b.setAttribute('aria-pressed', String(st[k] === v));
    });
    root.querySelectorAll('[data-api-panel]').forEach(p => { p.hidden = p.dataset.apiPanel !== st.role + '-' + st.proto; });
    root.querySelectorAll('[data-fw]').forEach(p => { p.hidden = p.dataset.fw !== st.fw; });
  }
  root.addEventListener('click', e => {
    const b = e.target.closest('[data-set]');
    if (!b) return;
    const [k, v] = b.dataset.set.split(':');
    st[k] = v;
    localStorage.setItem('api-' + k, v);
    apply();
  });
  apply();
})();
