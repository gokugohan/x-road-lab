// Certificates page: every certificate issued by the CA, from cert-monitor.
(function () {
  const { escapeHtml: esc } = window.Portal;
  const $ = id => document.getElementById(id);
  const TYPES = { ca: 'Root CA', ocsp: 'OCSP responder', tsa: 'Timestamping', auth: 'Authentication', sign: 'Sign' };
  const PILL = { critical: 'down', warning: 'checking', ok: 'up', inactive: 'inactive' };
  const ORDER = ['critical', 'warning', 'ok', 'inactive'];
  const OCSP = { good: 'Good', revoked: 'Revoked', unknown: 'Unknown', unavailable: 'No answer', not_applicable: '–' };
  const SOURCES = {
    ca_records: 'The CA records could not be read, so no certificates are listed.',
    global_configuration: 'The Central Server did not answer, so it is unknown which certificates are in use.',
    ocsp: 'The OCSP responder did not answer for every certificate.',
  };
  const needsAction = c => c.level === 'critical' || c.level === 'warning';
  const date = s => new Date(s).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  const dateTime = s => new Date(s).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });
  const days = n => Math.abs(n) === 1 ? '1 day' : `${Math.abs(n).toLocaleString('en-US')} days`;
  const left = c => new Date(c.not_after) < new Date() ? `${days(c.days_left)} ago` : `in ${days(c.days_left)}`;

  let data = null, filter = 'all';
  const open = new Set();

  function detail(c) {
    const rows = [
      ['Status', c.detail],
      ['Serial number', c.serial],
      ['Member', c.member_code && [c.member_class, c.member_code].filter(Boolean).join('/')],
      ['Security Server', c.used_by],
      ['Renewal', c.automatic_renewal_expected && `${c.lifetime_days}-day certificate. The Security Server should renew it about 3 days before expiry, if it is running.`],
      ['Revoked', c.revoked_at && dateTime(c.revoked_at)],
      ['Valid', `${dateTime(c.not_before)} – ${dateTime(c.not_after)}`],
      ['Key', c.key],
      ['Issuer', c.issuer],
      ['SHA-256', c.sha256],
    ];
    return `<dl>${rows.filter(r => r[1]).map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
  }

  function render() {
    const list = data.certificates
      .filter(c => filter === 'all' || (filter === 'in_use' ? c.use === 'in_use' : needsAction(c)))
      .sort((a, b) => ORDER.indexOf(a.level) - ORDER.indexOf(b.level) || a.not_after.localeCompare(b.not_after));
    $('cert-rows').innerHTML = list.map(c => {
      const isOpen = open.has(c.sha256);
      return `<tr class="${c.level}">
        <td><span class="status ${PILL[c.level]}">${esc(c.status)}</span></td>
        <td><strong>${esc(c.name || '–')}</strong>${c.organization && c.organization !== c.name ? `<small>${esc(c.organization)}</small>` : ''}</td>
        <td>${TYPES[c.type]}</td>
        <td>${date(c.not_before)}</td>
        <td>${date(c.not_after)}<small>${left(c)}</small></td>
        <td>${OCSP[c.ocsp]}</td>
        <td><button class="btn sm" type="button" data-cert="${c.sha256}" aria-expanded="${isOpen}" aria-label="Details of ${esc(c.name || c.serial)}, serial ${esc(c.serial)}">Details</button></td>
      </tr>${isOpen ? `<tr class="cert-detail"><td colspan="7">${detail(c)}</td></tr>` : ''}`;
    }).join('') || `<tr><td colspan="7" class="muted">${filter === 'action' ? 'No certificate needs action.' : 'No certificates to show.'}</td></tr>`;
  }

  function show(d) {
    data = d;
    const inUse = d.certificates.filter(c => c.use === 'in_use');
    const next = inUse.map(c => c.not_after).sort()[0];
    $('cert-issued').textContent = d.summary.issued;
    $('cert-in-use').textContent = d.sources.global_configuration.ok ? inUse.length : '–';
    $('cert-action').textContent = d.certificates.filter(needsAction).length;
    $('cert-next').textContent = next ? date(next) : '–';
    $('cert-checked').textContent = `Last checked ${dateTime(d.checked_at)}. Updates every 30 seconds.`;
    const problems = Object.keys(SOURCES).filter(k => d.sources[k] && !d.sources[k].ok).map(k => SOURCES[k]).concat(d.problems);
    $('cert-problems').innerHTML = problems.map(p => `<div class="cert-problem">${esc(p)}</div>`).join('');
    const focused = document.activeElement && document.activeElement.dataset.cert;
    render();
    if (focused) focusButton(focused);
  }
  const focusButton = id => { const b = document.querySelector(`[data-cert="${id}"]`); if (b) b.focus(); };

  async function load() {
    if (location.hash !== '#certificates') return;
    try {
      const r = await fetch('/certificates/api/v1/certificates', { cache: 'no-store' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      show(await r.json());
    } catch {
      $('cert-checked').textContent = data ? `Last checked ${dateTime(data.checked_at)}.` : 'No data yet.';
      $('cert-problems').innerHTML = '<div class="cert-problem">The certificate monitor is not reachable. Start it with: docker compose up -d cert-monitor</div>';
    }
  }

  $('cert-rows').addEventListener('click', e => {
    const b = e.target.closest('[data-cert]');
    if (!b) return;
    const id = b.dataset.cert;
    open.has(id) ? open.delete(id) : open.add(id);
    render();
    focusButton(id);
  });
  $('cert-filter').addEventListener('click', e => {
    const b = e.target.closest('[data-filter]');
    if (!b) return;
    filter = b.dataset.filter;
    $('cert-filter').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
    if (data) render();
  });
  window.addEventListener('hashchange', load);
  load();
  setInterval(load, 30000);
})();
