// Documentation viewer: renders the repository's Markdown files on the fly,
// so the page always shows the current version of the docs.
// docs.html shows the library; docs.html?doc=<id> shows one document.
(function () {
  const { escapeHtml, copyButton, icon } = window.Portal;
  const T = I18N.t;

  // Reading order: the library, the sidebar and Previous / Next follow it.
  const GROUPS = [
    { id: 'start', title: 'Start here', lead: 'What the demonstration shows and how it is built.' },
    { id: 'setup', title: 'Set up the demonstration', lead: 'Configure X-Road step by step and run both scenarios.' },
    { id: 'build', title: 'Build services', lead: 'Rules for the institutions that publish or call services.' },
    { id: 'plan', title: 'Plan for production', lead: 'From the pilot to a national data exchange.' },
  ];
  const REQUEST_FILES = ['listMethods.xml', 'getRandom.xml', 'helloService.xml'];

  const DOCS = {
    readme: { title: 'README', group: 'start', kind: 'Overview', icon: 'book', path: 'README.md',
      summary: 'The two scenarios, the components, the ports and how to start everything on one computer.' },
    guide: { title: 'Configuration Guide', group: 'setup', kind: 'Step-by-step guide', icon: 'settings', path: 'docs/configuration-guide.md',
      summary: 'Configure the Central Server, both Security Servers, the DNRN service and the DNTT client until the driver\'s license check works.' },
    license: { title: 'Company Transport License', group: 'setup', kind: 'Scenario', icon: 'car', path: 'docs/transport-license.md',
      summary: 'Add SERVE and the Tax Authority, then check a company with three institutions in one decision.' },
    requests: { title: 'Example requests', group: 'setup', kind: 'Reference', icon: 'terminal', build: buildRequestsDoc,
      summary: 'SOAP request bodies from requests/, sent through DNTT\'s Security Server.' },
    guidelines: { title: 'Service Development Guidelines', group: 'build', kind: 'Guidelines', icon: 'list', path: 'docs/service-development-guidelines.md',
      summary: 'How REST and SOAP services, and the systems that call them, should be built for X-Road.' },
  };

  async function fetchText(url) {
    const r = await fetch(url, { cache: 'no-store' });
    if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
    return r.text();
  }

  async function buildRequestsDoc() {
    let md = '# Example requests\n\n' +
      'These SOAP request bodies are in `requests/`. `TestClient` on `ss-mtc` calls `TestService` on `ss-moj`. ' +
      'Send them from the repository root, for example:\n\n' +
      '```bash\nscripts/send-request.sh -d @requests/getRandom.xml --header "Content-Type: text/xml" -X POST http://ss-mtc:8080\n```\n';
    for (const f of REQUEST_FILES) {
      const body = await fetchText('/repo/requests/' + f);
      md += `\n## ${f}\n\n\`\`\`xml\n${body.trimEnd()}\n\`\`\`\n`;
    }
    return md;
  }
  const ORDER = Object.keys(DOCS);

  // Diagrams shown in the library; each opens full size.
  const FIGURES = [
    { src: '/repo/docs/workshop-environment.svg', title: 'Demonstration environment', doc: 'readme',
      text: 'Central Server, trust services, the two Security Servers, the apps and the portal.' },
    { src: '/repo/docs/production-architecture.svg', title: 'Production architecture', doc: 'production',
      text: 'X-Road operator, trust service provider and ministries with their Security Servers.' },
  ];

  const SHOWN_FIGURES = () => FIGURES.filter(f => DOCS[f.doc]);

  const LANGS = { bash: 'Shell', sh: 'Shell', shell: 'Shell', json: 'JSON', http: 'HTTP', xml: 'XML', yaml: 'YAML', yml: 'YAML', python: 'Python', js: 'JavaScript', sql: 'SQL', ini: 'INI' };

  async function loadDoc(doc) {
    if (doc.build) return { text: await doc.build(), modified: null };
    return fetchDoc(doc.path);
  }

  async function fetchDoc(path) {
    const r = await fetch('/repo/' + path, { cache: 'no-store' });
    if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
    const text = await r.text();
    const modified = r.headers.get('Last-Modified');
    return { text, modified: modified ? new Date(modified) : null };
  }

  // Reading time and number of sections, from the Markdown source.
  function stats(md) {
    const prose = md.replace(/```[\s\S]*?```/g, ' ');
    const words = (prose.match(/\S+/g) || []).length;
    const code = (md.match(/```[\s\S]*?```/g) || []).join(' ').split('\n').length;
    return {
      minutes: Math.max(1, Math.round(words / 220 + code / 40)),
      sections: (md.match(/^## /gm) || []).length,
    };
  }
  const dateFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  function metaItems(s, modified) {
    const items = [
      [icon('clock'), T('{n} min read', { n: s.minutes })],
      [icon('list'), T(s.sections === 1 ? '{n} section' : '{n} sections', { n: s.sections })],
    ];
    if (modified) items.push([icon('filecheck'), T('Updated {date}', { date: dateFmt.format(modified) })]);
    return items.map(([i, t]) => `<span>${i}${escapeHtml(t)}</span>`).join('');
  }

  // GitHub-compatible heading ids, so links like #13-add-the-certification-service work.
  function slugify(text) {
    return text.trim().toLowerCase()
      .replace(/[^\p{L}\p{N}\s_-]/gu, '')
      .replace(/\s/g, '-');
  }

  // Maps a link in a Markdown file to a portal URL.
  function resolveLink(href, docPath) {
    if (/^(https?:|mailto:|#)/i.test(href)) return null;
    const base = 'http://repo/' + docPath.replace(/[^/]*$/, '');
    const u = new URL(href, base);
    const path = u.pathname.replace(/^\//, '');
    for (const [id, d] of Object.entries(DOCS)) {
      if (d.path === path) return { href: `docs.html?doc=${id}${u.hash}`, internal: true };
    }
    return { href: '/repo/' + path + u.hash, internal: false };
  }

  // ---------- Figures open full size ----------
  const lightbox = document.getElementById('lightbox');
  function openFigure(src, caption) {
    lightbox.querySelector('img').src = src;
    lightbox.querySelector('img').alt = caption;
    lightbox.querySelector('.lightbox-caption').textContent = caption;
    lightbox.querySelector('.lightbox-open').href = src;
    lightbox.showModal();
  }
  lightbox.addEventListener('click', e => { if (e.target === lightbox || e.target.closest('.lightbox-close')) lightbox.close(); });

  function enhance(root, docPath) {
    // The title is shown in the band above the document.
    const h1 = root.querySelector('h1');
    if (h1) h1.remove();

    // Heading ids; section numbers ("2.", "3.1") become separate marks.
    const seen = {};
    root.querySelectorAll('h2, h3, h4').forEach(h => {
      let id = slugify(h.textContent);
      if (seen[id] !== undefined) id = `${id}-${++seen[id]}`; else seen[id] = 0;
      h.id = id;
      const m = h.firstChild && h.firstChild.nodeType === 3 && h.firstChild.nodeValue.match(/^\s*(\d+(?:\.\d+)*)\.?\s+/);
      if (m && h.tagName !== 'H4') {
        h.firstChild.nodeValue = h.firstChild.nodeValue.slice(m[0].length);
        const num = document.createElement('span');
        num.className = 'h-num';
        num.textContent = m[1];
        h.prepend(num);
        h.classList.add('numbered');
      }
      const a = document.createElement('a');
      a.className = 'anchor';
      a.href = '#' + id;
      a.textContent = '#';
      a.setAttribute('aria-label', T('Link to this section'));
      h.append(a);
    });

    // GitHub alerts: > [!NOTE], > [!WARNING], ...
    const ALERT_ICONS = { note: 'book', tip: 'check', important: 'alert', warning: 'alert', caution: 'x' };
    root.querySelectorAll('blockquote').forEach(bq => {
      const p = bq.querySelector('p');
      if (!p) return;
      const m = p.innerHTML.match(/^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(<br>)?\s*/i);
      if (!m) return;
      const type = m[1].toLowerCase();
      bq.classList.add('alert', 'alert-' + type);
      p.innerHTML = p.innerHTML.slice(m[0].length);
      const title = document.createElement('span');
      title.className = 'alert-title';
      title.innerHTML = icon(ALERT_ICONS[type]) + escapeHtml(T(type.charAt(0).toUpperCase() + type.slice(1)));
      bq.prepend(title);
      if (!p.textContent.trim()) p.remove();
    });

    // Top-level numbered lists are procedures: show them as steps.
    root.querySelectorAll(':scope > ol').forEach(ol => ol.classList.add('doc-steps'));

    // Code blocks: a header with the language and a copy button.
    root.querySelectorAll('pre').forEach(pre => {
      const code = pre.querySelector('code');
      const lang = code && (code.className.match(/language-(\w+)/) || [])[1];
      const box = document.createElement('div');
      box.className = 'code-block';
      const head = document.createElement('div');
      head.className = 'code-head';
      head.innerHTML = `<span>${icon('terminal')}${escapeHtml(LANGS[lang] || (lang ? lang.toUpperCase() : T('Text')))}</span>`;
      head.append(copyButton(() => (code || pre).innerText.replace(/\n$/, '')));
      pre.replaceWith(box);
      box.append(head, pre);
    });

    // Wide tables scroll in their own box.
    root.querySelectorAll('table').forEach(t => {
      const wrap = document.createElement('div');
      wrap.className = 'table-wrap';
      t.replaceWith(wrap);
      wrap.append(t);
    });

    // Links.
    root.querySelectorAll('a[href]').forEach(a => {
      if (a.classList.contains('anchor')) return;
      const href = a.getAttribute('href');
      if (/^https?:/i.test(href)) { a.target = '_blank'; a.rel = 'noopener'; return; }
      const r = resolveLink(href, docPath);
      if (!r) return;
      a.href = r.href;
      if (!r.internal) a.target = '_blank';
    });

    // Images become figures with a caption; a click opens them full size.
    root.querySelectorAll('img[src]').forEach(img => {
      const r = resolveLink(img.getAttribute('src'), docPath);
      if (r) img.src = r.href;
      const fig = document.createElement('figure');
      fig.className = 'doc-figure';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.title = T('Open full size');
      const host = img.parentElement.tagName === 'P' && img.parentElement.childNodes.length === 1 ? img.parentElement : img;
      host.replaceWith(fig);
      btn.append(img);
      fig.append(btn);
      if (img.alt) {
        const cap = document.createElement('figcaption');
        cap.textContent = img.alt;
        fig.append(cap);
      }
      btn.addEventListener('click', () => openFigure(img.src, img.alt));
    });
  }

  function buildToc(root) {
    const toc = document.getElementById('toc');
    toc.innerHTML = '';
    const heads = [...root.querySelectorAll('h2, h3')];
    heads.forEach(h => {
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.href = '#' + h.id;
      a.className = 'lvl-' + h.tagName[1];
      const num = h.querySelector('.h-num');
      const text = [...h.childNodes].filter(n => !(n.classList && (n.classList.contains('h-num') || n.classList.contains('anchor')))).map(n => n.textContent).join('').trim();
      a.innerHTML = (num ? `<span class="toc-num">${escapeHtml(num.textContent)}</span>` : '') + `<span>${escapeHtml(text)}</span>`;
      li.appendChild(a);
      toc.appendChild(li);
    });
    // Highlight the section being read.
    const links = new Map([...toc.querySelectorAll('a')].map(a => [a.getAttribute('href').slice(1), a]));
    const obs = new IntersectionObserver(entries => {
      entries.forEach(e => {
        if (!e.isIntersecting) return;
        links.forEach(a => a.classList.remove('current'));
        const a = links.get(e.target.id);
        if (a) a.classList.add('current');
      });
    }, { rootMargin: '-70px 0px -70% 0px' });
    heads.forEach(h => obs.observe(h));
  }

  // Highlight search matches in the rendered document.
  function setupSearch(root) {
    const input = document.getElementById('search');
    const count = document.getElementById('search-count');
    input.value = '';
    input.oninput = () => {
      root.querySelectorAll('mark').forEach(m => m.replaceWith(document.createTextNode(m.textContent)));
      root.normalize();
      count.textContent = '';
      const q = input.value.trim();
      if (q.length < 2) return;
      const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(escaped, 'gi');
      const hit = new RegExp(escaped, 'i');
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
        acceptNode: n => n.parentElement.closest('.copy-btn, .anchor, .code-head') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
      });
      const nodes = [];
      while (walker.nextNode()) if (hit.test(walker.currentNode.nodeValue)) nodes.push(walker.currentNode);
      let total = 0;
      nodes.forEach(n => {
        const frag = document.createDocumentFragment();
        let last = 0;
        n.nodeValue.replace(re, (m, i) => {
          frag.append(n.nodeValue.slice(last, i));
          const mark = document.createElement('mark');
          mark.textContent = m;
          frag.append(mark);
          last = i + m.length;
          total++;
        });
        frag.append(n.nodeValue.slice(last));
        n.replaceWith(frag);
      });
      count.textContent = total ? T(total === 1 ? '1 match' : '{n} matches', { n: total }) : T('No matches');
      const first = root.querySelector('mark');
      if (first) first.scrollIntoView({ block: 'center' });
    };
    // "/" jumps to the search box.
    document.addEventListener('keydown', e => {
      if (e.key === '/' && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); input.focus(); }
    });
  }

  function renderNav(current) {
    document.getElementById('doc-list').innerHTML =
      `<li><a href="docs.html" class="${current ? '' : 'active'}">${escapeHtml(T('All documents'))}</a></li>` +
      GROUPS.map(g => {
        const items = ORDER.filter(k => DOCS[k].group === g.id);
        return `<li class="nav-group">${escapeHtml(T(g.title))}</li>` + items.map(k =>
          `<li><a href="docs.html?doc=${k}" class="${k === current ? 'active' : ''}"${k === current ? ' aria-current="page"' : ''}>${escapeHtml(T(DOCS[k].title))}</a></li>`).join('');
      }).join('');
  }

  function pager(id) {
    const i = ORDER.indexOf(id);
    const link = (k, label, cls) => k ? `<a class="pager-link ${cls}" href="docs.html?doc=${k}"><small>${escapeHtml(T(label))}</small><span>${escapeHtml(T(DOCS[k].title))}</span></a>` : '<span></span>';
    return `<nav class="doc-pager" aria-label="${escapeHtml(T('Documents'))}">${link(ORDER[i - 1], 'Previous', 'prev')}${link(ORDER[i + 1], 'Next', 'next')}</nav>`;
  }

  function groupTitle(id) { return (GROUPS.find(g => g.id === DOCS[id].group) || {}).title || ''; }

  async function showDoc(id) {
    const doc = DOCS[id];
    const hero = document.getElementById('hero');
    const root = document.getElementById('doc');
    document.title = `${T(doc.title)} · Government Data Exchange`;
    hero.innerHTML = `
      <div class="docs-hero-inner">
        <p class="crumbs"><a href="docs.html">${escapeHtml(T('Documentation'))}</a><span aria-hidden="true">/</span>${escapeHtml(T(groupTitle(id)))}</p>
        <div class="docs-hero-title">
          <span class="docs-hero-icon">${icon(doc.icon)}</span>
          <div>
            <p class="kicker">${escapeHtml(T(doc.kind))}</p>
            <h1>${escapeHtml(T(doc.title))}</h1>
          </div>
        </div>
        <p class="lead">${escapeHtml(T(doc.summary))}</p>
        <div class="docs-hero-foot">
          <div class="doc-meta" id="doc-meta"></div>
          <div class="hero-actions">
            <button type="button" class="btn sm" id="print">${icon('download')}${escapeHtml(T('Print or save as PDF'))}</button>
            ${doc.path ? `<a class="btn sm" href="/repo/${escapeHtml(doc.path)}" target="_blank" rel="noopener">${icon('external')}${escapeHtml(T('Markdown source'))}</a>` : ''}
          </div>
        </div>
      </div>`;
    document.getElementById('print').addEventListener('click', () => window.print());
    try {
      const { text, modified } = await loadDoc(doc);
      document.getElementById('doc-meta').innerHTML = metaItems(stats(text), modified);
      root.innerHTML = marked.parse(text, { gfm: true });
      enhance(root, doc.path || 'requests/');
      root.insertAdjacentHTML('beforeend', pager(id));
      buildToc(root);
      setupSearch(root);
      if (location.hash) {
        const target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
        if (target) target.scrollIntoView();
      }
    } catch (e) {
      root.innerHTML = `<div class="error">${escapeHtml(T('Could not load {title}: {msg}', { title: T(doc.title), msg: e.message }))}</div>`;
    }
  }

  async function showLibrary() {
    document.body.classList.add('docs-home');
    document.title = `${T('Documentation')} · Government Data Exchange`;
    const hero = document.getElementById('hero');
    hero.innerHTML = `
      <div class="docs-hero-inner">
        <p class="kicker">${escapeHtml(T('Government Data Exchange'))}</p>
        <h1>${escapeHtml(T('Documentation'))}</h1>
        <p class="lead">${escapeHtml(T('Guides, references and planning documents for the X-Road interoperability pilot. Each page shows the current file of the repository.'))}</p>
        <dl class="docs-hero-stats">
          <div><dt>${escapeHtml(T('Documents'))}</dt><dd>${ORDER.length}</dd></div>
          <div><dt>${escapeHtml(T('Reading time'))}</dt><dd id="total-time">–</dd></div>
          <div><dt>${escapeHtml(T('Last update'))}</dt><dd id="last-update">–</dd></div>
        </dl>
      </div>`;

    const root = document.getElementById('doc');
    root.className = 'library';
    root.innerHTML = GROUPS.map((g, gi) => {
      const items = ORDER.filter(k => DOCS[k].group === g.id);
      if (!items.length) return '';
      return `
        <section class="lib-group">
          <header><span class="lib-step">${gi + 1}</span><div><h2>${escapeHtml(T(g.title))}</h2><p>${escapeHtml(T(g.lead))}</p></div></header>
          <ul class="lib-list">${items.map(k => `
            <li><a href="docs.html?doc=${k}">
              <span class="lib-icon">${icon(DOCS[k].icon)}</span>
              <span class="lib-body">
                <small>${escapeHtml(T(DOCS[k].kind))}</small>
                <strong>${escapeHtml(T(DOCS[k].title))}</strong>
                <span class="lib-summary">${escapeHtml(T(DOCS[k].summary))}</span>
                <span class="doc-meta" data-meta="${k}"></span>
              </span>
              <span class="lib-go">${escapeHtml(T('Read'))}${icon('arrowright')}</span>
            </a></li>`).join('')}
          </ul>
        </section>`;
    }).join('') + `
      <section class="lib-group">
        <header><span class="lib-step">${icon('globe')}</span><div><h2>${escapeHtml(T('Diagrams'))}</h2><p>${escapeHtml(T('Select a diagram to open it full size.'))}</p></div></header>
        <div class="lib-figures">${SHOWN_FIGURES().map((f, i) => `
          <figure>
            <button type="button" data-fig="${i}" title="${escapeHtml(T('Open full size'))}"><img src="${f.src}" alt="${escapeHtml(T(f.title))}" loading="lazy"></button>
            <figcaption><strong>${escapeHtml(T(f.title))}</strong>${escapeHtml(T(f.text))} <a href="docs.html?doc=${f.doc}">${escapeHtml(T('In {title}', { title: T(DOCS[f.doc].title) }))}</a></figcaption>
          </figure>`).join('')}
        </div>
      </section>`;
    root.querySelectorAll('[data-fig]').forEach(b => b.addEventListener('click', () => {
      const f = SHOWN_FIGURES()[b.dataset.fig];
      openFigure(f.src, T(f.title));
    }));

    // Reading time and dates, from the files themselves.
    const results = await Promise.all(ORDER.map(k => loadDoc(DOCS[k]).then(r => [k, r]).catch(() => [k, null])));
    let minutes = 0;
    let latest = null;
    results.forEach(([k, r]) => {
      const el = root.querySelector(`[data-meta="${k}"]`);
      if (!r) { el.textContent = T('Not available'); return; }
      const s = stats(r.text);
      minutes += s.minutes;
      if (r.modified && (!latest || r.modified > latest)) latest = r.modified;
      el.innerHTML = metaItems(s, r.modified);
    });
    document.getElementById('total-time').textContent = minutes >= 60
      ? T('{h} h {m} min', { h: Math.floor(minutes / 60), m: minutes % 60 }) : T('{n} min', { n: minutes });
    if (latest) document.getElementById('last-update').textContent = dateFmt.format(latest);
  }

  // Reading progress, under the menu bar, and the button back to the top.
  const bar = document.getElementById('read-progress');
  const toTop = document.getElementById('to-top');
  function onScroll() {
    const max = document.documentElement.scrollHeight - innerHeight;
    bar.style.transform = `scaleX(${max > 0 ? Math.min(1, scrollY / max) : 0})`;
    toTop.hidden = scrollY < 900;
  }
  addEventListener('scroll', onScroll, { passive: true });
  toTop.addEventListener('click', () => scrollTo({ top: 0, behavior: 'smooth' }));

  // On a phone the list of documents starts folded, so the document comes first.
  if (matchMedia('(max-width: 800px)').matches) document.getElementById('docs-menu').open = false;

  const id = new URLSearchParams(location.search).get('doc');
  renderNav(DOCS[id] ? id : null);
  (DOCS[id] ? showDoc(id) : showLibrary()).then(onScroll);
})();
