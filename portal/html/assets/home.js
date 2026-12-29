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
      id: 'dnrn-app', icon: 'database', name: 'DNRN app', role: 'Service provider information system (Node.js, fictional data)',
      url: 'http://localhost:8200', urlLabel: 'Open DNRN app', login: '—',
      internal: 'http://dnrn-app:8080/api', ports: '8200 → page (live requests, API, Security Server log) · API internal only',
      guide: 'docs.html?doc=guide#4-service-provider-dnrn-on-ss-moj',
    },
    {
      id: 'serve-app', icon: 'database', name: 'SERVE app', role: 'Business registration (simulation, fictional data, no page: its answers show in the DNTT app)',
      login: '—',
      internal: 'http://serve-app:8080/api', ports: 'internal only',
      guide: 'docs.html?doc=license',
    },
    {
      id: 'tax-app', icon: 'database', name: 'Tax Authority app', role: 'Tax clearance (simulation, fictional data, no page: its answers show in the DNTT app)',
      login: '—',
      internal: 'http://tax-app:8080/api', ports: 'internal only',
      guide: 'docs.html?doc=license',
    },
    {
      id: 'ca', icon: 'award', name: 'Test CA and trust services', role: 'Certificate authority, OCSP responder, timestamping, ACME',
      url: 'http://localhost:8888/testca/', login: '—',
      internal: 'OCSP http://ca:8888 · TSA http://ca:8899 · ACME http://ca:8887', ports: '8888',
      guide: 'docs.html?doc=readme#ca-certificates',
    },
    {
      id: 'dntt-app', icon: 'car', name: 'DNTT app', role: 'Service consumer information system (Django REST framework)',
      url: 'http://localhost:8100', urlLabel: 'Open DNTT app', login: '—',
      internal: 'http://dntt-app:8000', ports: '8100 → license, Security Server log, API',
      guide: 'docs.html?doc=guide#5-service-consumer-dntt-on-ss-mtc',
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
    ['DNRN OpenAPI descriptions', 'http://dnrn-app:8080/openapi/identity-card.yaml, passport.yaml, criminal-record.yaml'],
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
    ['41-add-the-dnrn-subsystem', '4.1 ss-moj: add the DNRN subsystem', 'TEST:GOV:1234:DNRN'],
    ['42-publish-the-dnrn-services', '4.2 ss-moj: publish the DNRN services', 'IdentityCard, Passport, CriminalRecord'],
    ['51-add-the-dntt-subsystem', '5.1 ss-mtc: add the DNTT subsystem', 'TEST:GOV:4321:DNTT, connection type HTTP'],
    ['52-grant-dntt-access-to-identitycard', '5.2 ss-moj: grant DNTT access', 'IdentityCard → DNTT'],
    ['61-validate-a-document-in-the-dntt-app', '6.1 Run the scenario', 'DNTT app and DNRN app'],
  ];

  const COMMANDS = [
    ['Validate an identity card as DNTT (through X-Road)', `scripts/send-request.sh -i -H 'X-Road-Client: TEST/GOV/4321/DNTT' -H 'Content-Type: application/json' -d '{"cardNumber": "1002345674", "holder": {"fullName": "Maria Exemplo da Costa", "dateOfBirth": "1990-04-12"}}' 'http://ss-mtc:8080/r1/TEST/GOV/1234/DNRN/IdentityCard/v2/identity-cards/validity'`],
    ['List the services DNTT may call on DNRN', "scripts/send-request.sh -H 'X-Road-Client: TEST/GOV/4321/DNTT' 'http://ss-mtc:8080/r1/TEST/GOV/1234/DNRN/allowedMethods'"],
    ['Ask for a passport as DNTT (refused: no access right)', `scripts/send-request.sh -i -H 'X-Road-Client: TEST/GOV/4321/DNTT' -H 'Content-Type: application/json' -d '{"passportNumber": "P1000017", "holder": {"fullName": "Maria Exemplo da Costa", "dateOfBirth": "1990-04-12"}}' 'http://ss-mtc:8080/r1/TEST/GOV/1234/DNRN/Passport/v2/passports/validity'`],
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
      <td>${s.url ? `<a href="${s.url}" target="_blank" rel="noopener">${escapeHtml(s.url.replace(/\?.*$/, '').replace(/^https?:\/\//, ''))}</a>` : '—'}</td>
      <td class="net"><code>${escapeHtml(s.internal)}</code></td>
      <td class="login-row">${s.login === '—' ? '—' : `<span class="admin-login">${T('restricted')}</span>`}</td>
      <td><div class="actions">
        ${s.url ? `<a class="btn primary sm" href="${s.url}" target="_blank" rel="noopener">${escapeHtml(T(s.urlLabel || 'Open UI'))}</a>` : ''}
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
    // The application cards on the overview show the same status.
    document.querySelectorAll(`[data-app-status="${s.id}"]`).forEach(x => { x.className = el.className; x.textContent = el.textContent; });
  }
  async function checkAll() {
    await Promise.all(SERVICES.map(checkStatus));
    const n = Object.values(up).filter(Boolean).length;
    document.getElementById('kpi-online').textContent = `${n} of ${SERVICES.length}`;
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
  const TABS = ['overview', 'usecases', 'specification', 'demo', 'environment', 'certificates', 'materials'];
  const ALIASES = { how: 'specification', usecase: 'usecases', infrastructure: 'environment', resources: 'materials', workshop: 'materials' };
  const navLinks = [...document.querySelectorAll('.nav a[data-tab]')];
  function showTab(scroll) {
    const h = location.hash.slice(1);
    // #spec-errors opens the specification at that section.
    const part = h.startsWith('spec-') && document.getElementById(h);
    let tab = part ? 'specification' : ALIASES[h] || h;
    if (!TABS.includes(tab)) tab = new URLSearchParams(location.search).get('run') ? 'demo' : 'overview';
    document.querySelectorAll('[data-view]').forEach(el => { el.hidden = el.dataset.view !== tab; });
    navLinks.forEach(a => {
      if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    document.body.dataset.tab = tab; // the overview has its own header and bands
    if (part) part.scrollIntoView({ behavior: 'instant' });
    else if (scroll) window.scrollTo({ top: 0, behavior: 'instant' });
  }
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  window.addEventListener('hashchange', () => showTab(true));
  showTab(true);
})();

// API specification: the section being read, and the OpenAPI template.
(() => {
  const root = document.getElementById('api-rules');
  const links = new Map([...root.querySelectorAll('.spec-toc a')].map(a => [a.hash.slice(1), a]));
  const obs = new IntersectionObserver(entries => entries.forEach(e => {
    if (!e.isIntersecting) return;
    links.forEach((a, id) => a.classList.toggle('current', id === e.target.id));
  }), { rootMargin: '-80px 0px -75% 0px' });
  links.forEach((a, id) => obs.observe(document.getElementById(id)));

  const code = document.getElementById('template-code');
  fetch('assets/openapi-template.yaml', { cache: 'no-store' })
    .then(r => (r.ok ? r.text() : Promise.reject(r.status)))
    .then(text => { code.textContent = text; })
    .catch(() => { code.textContent = 'The template could not be loaded.'; });
  window.Portal.addCopyButtons(root);
})();
