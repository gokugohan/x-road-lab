'use strict';
// Shows an OpenAPI 3 description as documentation: endpoint, headers, request,
// responses, fields and examples. Everything on the page comes from the file
// in openapi/ that ss-moj reads, so the documentation cannot differ from it.
//
//   OpenApiDoc.render(spec, { xroadUrl, client })  ->  HTML

window.OpenApiDoc = (() => {
  const METHODS = ['get', 'post', 'put', 'patch', 'delete'];
  const h = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // "#/components/schemas/X" -> the object it names
  function deref(spec, obj) {
    let o = obj;
    for (let i = 0; o && o.$ref && i < 10; i++) {
      o = o.$ref.replace(/^#\//, '').split('/').reduce((x, k) => x?.[k.replace(/~1/g, '/').replace(/~0/g, '~')], spec);
    }
    return o || {};
  }

  // Object fields as flat rows: holder, holder.fullName, items[].id
  function fields(spec, schema, prefix = '', depth = 0) {
    const s = deref(spec, schema);
    if (depth > 5) return [];
    if (s.type === 'array') return fields(spec, s.items, prefix + '[]', depth + 1);
    return Object.entries(s.properties || {}).flatMap(([name, raw]) => {
      const p = deref(spec, raw);
      const full = prefix ? `${prefix}.${name}` : name;
      return [{ name: full, p, required: (s.required || []).includes(name) }, ...fields(spec, p, full, depth + 1)];
    });
  }

  function typeOf(p) {
    const type = p.type === 'array' ? `${p.items?.type || 'object'}[]` : p.type || 'object';
    return p.format ? `${type} · ${p.format}` : type;
  }

  function limits(p) {
    const list = [];
    if (p.enum) list.push(p.enum.map((v) => `<code class="val">${h(v)}</code>`).join(' '));
    if (p.pattern) list.push(`pattern <code class="val">${h(p.pattern)}</code>`);
    if (p.maxLength != null) list.push(`at most ${h(p.maxLength)} characters`);
    if (p.minimum != null) list.push(`minimum ${h(p.minimum)}`);
    if (p.maximum != null) list.push(`maximum ${h(p.maximum)}`);
    return list.length ? `<div class="limits">${list.join(' · ')}</div>` : '';
  }

  const need = (required) => (required ? '<span class="req">required</span>' : '<span class="muted">optional</span>');

  function table(firstColumn, rows) {
    if (!rows.length) return '';
    return `<div class="spec-table"><table>
      <thead><tr><th>${firstColumn}</th><th>Type</th><th></th><th>Description</th></tr></thead>
      <tbody>${rows.map((r) => `<tr><td class="mono">${h(r.name)}</td><td class="mono nowrap muted">${h(typeOf(r.p))}</td><td>${need(r.required)}</td>
        <td>${h(r.text ?? r.p.description)}${limits(r.p)}</td></tr>`).join('')}</tbody>
    </table></div>`;
  }

  const code = (text) => `<pre class="code">${h(text)}</pre>`;
  const json = (v) => JSON.stringify(v, null, 2);

  function examples(spec, media) {
    if (media.example !== undefined) return [['Example', media.example]];
    return Object.entries(media.examples || {}).map(([key, e]) => [deref(spec, e).summary || key, deref(spec, e).value]);
  }

  function body(spec, content) {
    return Object.entries(content || {}).map(([type, media]) => `
      <div class="spec-body">
        <div>${table('Field', fields(spec, media.schema))}</div>
        <div>${examples(spec, media).map(([label, value]) => `<div class="msg-label">${h(label)}<code>${h(type)}</code></div>${code(json(value))}`).join('')}</div>
      </div>`).join('');
  }

  function response(spec, status, raw, open) {
    const r = deref(spec, raw);
    const kind = { 2: 'ok', 4: 'warn', 5: 'bad' }[status[0]] || '';
    const headers = Object.entries(r.headers || {}).map(([name, x]) => { const p = deref(spec, x); return { name, p: { ...p.schema }, text: p.description, required: !!p.required }; });
    return `<details class="spec-resp"${open ? ' open' : ''}>
      <summary><span class="pill ${kind}">${h(status === 'default' ? 'X-Road error' : status)}</span><span>${h(r.description)}</span></summary>
      ${body(spec, r.content)}${table('Response header', headers)}
    </details>`;
  }

  // How an application calls the operation, one tab per language.
  function snippets(spec, op, method, url, params, example) {
    const success = Object.entries(op.responses).find(([status]) => status[0] === '2')?.[1];
    const answer = Object.values(deref(spec, success).content || {}).flatMap((m) => examples(spec, m))[0]?.[1];
    const list = CallSnippets.all({
      method,
      url,
      // The headers the API needs, and the officer who asks.
      headers: params.filter((p) => p.in === 'header' && (p.required || p.name === 'X-Road-UserId')).map((p) => [p.name, p.example ?? '...']),
      body: example,
      answer: answer?.status ? `result.status is "${answer.status}"` : '',
    });
    return `<div class="snippets">
      <div class="tabs">${list.map((s) => `<button type="button" data-snippet="${s.id}">${h(s.label)}</button>`).join('')}</div>
      ${list.map((s) => `<pre class="code" data-snippet-body="${s.id}" hidden>${h(s.text)}</pre>`).join('')}
    </div>`;
  }

  function operation(spec, path, method, op, opts) {
    const params = [...(spec.paths[path].parameters || []), ...(op.parameters || [])].map((p) => deref(spec, p));
    const request = deref(spec, op.requestBody);
    const example = Object.values(request.content || {}).flatMap((m) => examples(spec, m))[0]?.[1];
    const byPlace = (places) => params.filter((p) => places.includes(p.in))
      .map((p) => ({ name: p.name, p: { ...p.schema }, text: p.description + (p.example ? ` Example: ${p.example}` : ''), required: p.required }));
    return `<article class="spec-op">
      <header><span class="method ${method}">${method.toUpperCase()}</span><code class="spec-path">${h(path)}</code></header>
      <p class="spec-summary">${h(op.summary)}</p>
      ${op.description ? `<p class="muted">${h(op.description)}</p>` : ''}
      <h4>Call it from your application</h4>${snippets(spec, op, method, opts.xroadUrl + path, params, example)}
      ${byPlace(['path', 'query']).length ? '<h4>Parameters</h4>' + table('Parameter', byPlace(['path', 'query'])) : ''}
      <h4>Headers</h4>${table('Header', byPlace(['header']))}
      ${request.content ? '<h4>Request body</h4>' + body(spec, request.content) : ''}
      <h4>Responses</h4>${Object.entries(op.responses).sort(([a], [b]) => a.localeCompare(b)).map(([status, r], i) => response(spec, status, r, i === 0)).join('')}
    </article>`;
  }

  function render(spec, opts) {
    return Object.entries(spec.paths).flatMap(([path, item]) =>
      METHODS.filter((m) => item[m]).map((m) => operation(spec, path, m, item[m], opts))).join('');
  }

  return { render };
})();
