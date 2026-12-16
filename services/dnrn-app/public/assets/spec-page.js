'use strict';
// The "API specification" page of a producer app: which URL to call, the
// services, and the OpenAPI description of one service as documentation and as
// the file itself. Used by the DNRN app and by the registry app (SERVE and Tax
// Authority), so every producer shows its API in the same way.
//
//   SpecPage.setIndex(index)     index: GET api/v1/
//   SpecPage.select(serviceCode) shows one service, the first when empty
//
// Needs openapi.js and snippets.js, and <div id="view-api"> in the page.

window.SpecPage = (() => {
  const $ = (sel) => document.querySelector(sel);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const numbered = (text) => text.replace(/\n$/, '').split('\n').map((l) => `<span class="ln">${esc(l)}</span>`).join('\n');

  let index = null;
  let wanted = null; // service code to show
  let shown = null;  // the one already drawn

  $('#view-api').innerHTML = `
    <section class="card">
      <div class="card-body">
        <dl class="kv" style="margin:0">
          <dt>Call this URL</dt><dd><strong class="mono" id="api-xroad">–</strong><div class="muted small">Through X-Road, at the consumer's own Security Server.</div></dd>
          <dt>Internal base URL</dt><dd><span class="mono" id="api-base">–</span><div class="muted small">Only the Security Server ss-moj calls it.</div></dd>
          <dt>Endpoint list (JSON)</dt><dd><a class="mono" href="api/v1/" id="api-index">GET /api/v1/</a></dd>
        </dl>
      </div>
      <table class="top-line">
        <thead><tr><th>Service code</th><th>Method</th><th>X-Road URL</th><th>Description</th></tr></thead>
        <tbody id="endpoints-body"><tr><td colspan="4" class="empty">…</td></tr></tbody>
      </table>
    </section>
    <section class="card">
      <div class="spec-head">
        <div>
          <h2 id="spec-title">…</h2>
          <p id="spec-desc"></p>
          <div class="row small muted" id="spec-meta"></div>
        </div>
        <div class="row">
          <a class="btn secondary" id="spec-open" target="_blank" rel="noopener">Open YAML</a>
          <a class="btn" id="spec-download">Download</a>
        </div>
      </div>
      <div class="tabs" id="spec-tabs">
        <button type="button" data-spec-tab="doc" class="on">Documentation</button>
        <button type="button" data-spec-tab="file">OpenAPI specification</button>
      </div>
      <div class="card-body" id="spec-doc"></div>
      <div class="card-body" id="spec-file" hidden><pre class="code source spec-source" id="spec-yaml"></pre></div>
    </section>`;

  function setIndex(value) {
    index = value;
    $('#api-base').textContent = index.baseUrl;
    $('#api-xroad').textContent = index.xroadBaseUrl;
    $('#api-index').textContent = 'GET ' + new URL('api/v1/', location.href).href;
    $('#endpoints-body').innerHTML = index.endpoints.map((e) => `
      <tr class="clickable" data-service="${esc(e.serviceCode)}">
        <td><a class="mono nowrap" href="#api/${esc(e.serviceCode)}">${esc(e.serviceCode)}</a></td>
        <td><span class="method ${esc(e.method.toLowerCase())}">${esc(e.method)}</span></td>
        <td class="mono url">${esc(e.xroadUrl)}</td>
        <td>${esc(e.summary)}</td>
      </tr>`).join('');
    draw();
  }

  function select(serviceCode) {
    if (serviceCode) wanted = serviceCode;
    draw();
  }

  // The documentation and the file come from the same OpenAPI description.
  async function draw() {
    if (!index) return;
    const e = index.endpoints.find((x) => x.serviceCode === wanted) || index.endpoints[0];
    document.querySelectorAll('[data-service]').forEach((tr) => tr.classList.toggle('selected', tr.dataset.service === e.serviceCode));
    if (shown === e.serviceCode) return;
    shown = e.serviceCode;
    const url = 'ui/openapi/' + e.openapiFile;
    try {
      const [yaml, spec] = await Promise.all([fetch(url).then((r) => r.text()), fetch(url + '/json').then((r) => r.json())]);
      if (shown !== e.serviceCode) return; // another service was chosen meanwhile
      $('#spec-title').textContent = spec.info.title;
      $('#spec-desc').textContent = spec.info.description;
      $('#spec-meta').innerHTML = [`OpenAPI ${esc(spec.openapi)}`, `Version ${esc(spec.info.version)}`,
        `Contact: ${esc(spec.info.contact.name)}, ${esc(spec.info.contact.email)}`].map((x) => `<span>${x}</span>`).join('<span>·</span>');
      $('#spec-open').href = url;
      Object.assign($('#spec-download'), { href: url, download: e.openapiFile });
      $('#spec-doc').innerHTML = OpenApiDoc.render(spec, { xroadUrl: index.xroadBaseUrl.replace('{serviceCode}', e.serviceCode) })
        + `<h4>Get this specification through X-Road</h4><pre class="code">curl '${esc(e.getOpenApiUrl)}' \\\n     -H '${esc(index.xroadClientHeader)}'</pre>`;
      showSnippet(localStorage.getItem('snippet') || 'python');
      $('#spec-yaml').innerHTML = numbered(yaml);
    } catch {
      shown = null;
      $('#spec-doc').innerHTML = '<p class="muted">The specification could not be loaded. Reload the page to try again.</p>';
    }
  }

  // The chosen language stays chosen for every service.
  function showSnippet(id) {
    document.querySelectorAll('[data-snippet]').forEach((b) => b.classList.toggle('on', b.dataset.snippet === id));
    document.querySelectorAll('[data-snippet-body]').forEach((p) => { p.hidden = p.dataset.snippetBody !== id; });
  }

  function showSpecTab(name) {
    document.querySelectorAll('[data-spec-tab]').forEach((b) => b.classList.toggle('on', b.dataset.specTab === name));
    $('#spec-doc').hidden = name !== 'doc';
    $('#spec-file').hidden = name !== 'file';
  }

  $('#view-api').addEventListener('click', (e) => {
    const snippet = e.target.closest('[data-snippet]');
    if (snippet) { localStorage.setItem('snippet', snippet.dataset.snippet); showSnippet(snippet.dataset.snippet); return; }
    const tab = e.target.closest('[data-spec-tab]');
    if (tab) { showSpecTab(tab.dataset.specTab); return; }
    const row = e.target.closest('tr[data-service]');
    if (row && !e.target.closest('a')) location.hash = 'api/' + row.dataset.service;
  });

  return { setIndex, select };
})();
