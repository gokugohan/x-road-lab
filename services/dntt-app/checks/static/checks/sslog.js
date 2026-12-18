'use strict';
// Security Server log: the operational records of this institution's own
// Security Server, read through X-Road with the metaservice
// getSecurityServerOperationalData. X-Road returns only the exchanges this
// institution took part in. The same file is used by the DNTT and DNRN apps.
//
// SSLog.mount(element, url): url answers {server, client, minutes, records, error}.

window.SSLog = (() => {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = (n, w = 2) => String(n).padStart(w, '0');
  const clock = (ms) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`; };
  const day = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const id = (...parts) => parts.filter(Boolean).join(':');
  const REFRESH_MS = 10000;

  // Client = this server sent the request for a consumer; Producer = it
  // received the request for a provider.
  const SIDE = { Client: ['info', 'Sent'], Producer: ['ok', 'Received'] };

  function row(r, i) {
    const [cls, side] = SIDE[r.securityServerType] || ['', r.securityServerType || '–'];
    const ms = r.responseOutTs && r.requestInTs ? r.responseOutTs - r.requestInTs : null;
    const method = r.restMethod ? `${r.restMethod}${r.restPath ? ' ' + r.restPath : ''}` : 'SOAP';
    const service = id(r.serviceMemberCode, r.serviceSubsystemCode) + ' · ' + (r.serviceCode || '–');
    const result = r.succeeded
      ? `<span class="pill ok">${esc(r.statusCode || 'OK')}</span>`
      : `<span class="pill bad">${esc(r.statusCode || 'failed')}</span>${r.faultCode ? ` <span class="mono small">${esc(r.faultCode)}</span>` : ''}`;
    return `<tr class="clickable" data-i="${i}" title="Show the whole record">
      <td class="nowrap mono small">${esc(clock(r.requestInTs))}</td>
      <td><span class="pill ${cls}">${esc(side)}</span></td>
      <td class="mono small">${esc(id(r.clientMemberCode, r.clientSubsystemCode) || '–')}</td>
      <td class="mono small">${esc(service)}<div class="muted">${esc(method)}</div></td>
      <td class="mono small">${esc(r.messageUserId || '–')}</td>
      <td class="nowrap">${result}</td>
      <td class="nowrap mono small">${ms == null ? '–' : ms + ' ms'}</td>
      <td class="mono small">${esc(r.messageId || '–')}</td>
    </tr>`;
  }

  function mount(el, url) {
    el.innerHTML = `<section class="card">
      <div class="card-head"><h2 class="sslog-title">Records</h2><span class="spacer"></span>
        <span class="muted small sslog-status">Loading…</span>
        <button type="button" class="btn secondary sslog-refresh">Refresh</button></div>
      <div class="card-body sslog-lead"></div>
      <div class="card-body flush">
        <table>
          <thead><tr><th>Time</th><th>Direction</th><th>Client</th><th>Service</th><th>User</th><th>Result</th><th>Duration</th><th>X-Road message ID</th></tr></thead>
          <tbody class="sslog-body"><tr><td colspan="8" class="empty">Loading…</td></tr></tbody>
        </table>
      </div>
    </section>`;
    const body = el.querySelector('.sslog-body');
    const status = el.querySelector('.sslog-status');
    let records = [];
    let open = null;      // messageId + side of the expanded row
    let loading = false;

    const key = (r) => `${r.messageId}|${r.securityServerType}`;

    function draw() {
      if (!records.length) {
        body.innerHTML = '<tr><td colspan="8" class="empty">No exchanges in this period.</td></tr>';
        return;
      }
      let lastDay = null;
      body.innerHTML = records.map((r, i) => {
        const d = day(r.requestInTs);
        const sep = d !== lastDay && lastDay !== null ? `<tr><td colspan="8" class="muted small">${esc(d)}</td></tr>` : '';
        lastDay = d;
        const detail = open === key(r)
          ? `<tr><td colspan="8"><pre class="code">${esc(JSON.stringify(r, null, 2))}</pre></td></tr>` : '';
        return sep + row(r, i) + detail;
      }).join('');
    }

    async function load() {
      if (loading) return;
      loading = true;
      try {
        const resp = await fetch(url, { cache: 'no-store' });
        const data = await resp.json();
        el.querySelector('.sslog-title').textContent = `Records of ${data.server || 'the Security Server'}`;
        el.querySelector('.sslog-lead').innerHTML = `<p class="muted small" style="margin:0">The operational records of <strong>${esc(data.server)}</strong> for the last ${esc(data.minutes)} minutes, newest first. They are read through X-Road itself, as <code>${esc(data.client)}</code>, with the metaservice <code>getSecurityServerOperationalData</code>, so X-Road returns only the exchanges this institution took part in. The Security Server writes a record a few seconds after each exchange. Click a row to see the whole record.</p>`;
        if (data.error) {
          status.textContent = 'Not available';
          body.innerHTML = `<tr><td colspan="8" class="empty">${esc(data.error)}</td></tr>`;
        } else {
          records = data.records || [];
          status.textContent = `${records.length} record${records.length === 1 ? '' : 's'} · updated ${clock(Date.now()).slice(0, 8)}`;
          draw();
        }
      } catch (e) {
        status.textContent = 'Not available';
        body.innerHTML = `<tr><td colspan="8" class="empty">The log could not be loaded: ${esc(e.message || e)}</td></tr>`;
      } finally {
        loading = false;
      }
    }

    body.addEventListener('click', (e) => {
      const tr = e.target.closest('tr[data-i]');
      if (!tr) return;
      const k = key(records[Number(tr.dataset.i)]);
      open = open === k ? null : k;
      draw();
    });
    el.querySelector('.sslog-refresh').addEventListener('click', load);
    load();
    // Refresh while the log is on screen.
    setInterval(() => { if (!document.hidden && el.offsetParent !== null) load(); }, REFRESH_MS);
    return { load };
  }

  return { mount };
})();
