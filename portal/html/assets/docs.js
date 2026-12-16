// Documentation viewer: renders the repository's Markdown files on the fly,
// so the page always shows the current version of the docs.
(function () {
  const { escapeHtml, addCopyButtons } = window.Portal;

  const REQUEST_FILES = ['listMethods.xml', 'getRandom.xml', 'helloService.xml'];

  const DOCS = {
    guide: { title: 'Configuration Guide', path: 'docs/configuration-guide.md' },
    license: { title: 'Company Transport License', path: 'docs/transport-license.md' },
    readme: { title: 'README', path: 'README.md' },
    guidelines: { title: 'Service Development Guidelines', path: 'docs/service-development-guidelines.md' },
    requests: { title: 'Example requests', build: buildRequestsDoc },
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

  function enhance(root, docPath) {
    // Heading ids and anchor links.
    const seen = {};
    root.querySelectorAll('h1, h2, h3, h4').forEach(h => {
      let id = slugify(h.textContent);
      if (seen[id] !== undefined) id = `${id}-${++seen[id]}`; else seen[id] = 0;
      h.id = id;
      const a = document.createElement('a');
      a.className = 'anchor';
      a.href = '#' + id;
      a.textContent = '#';
      a.setAttribute('aria-hidden', 'true');
      h.prepend(a);
    });

    // GitHub alerts: > [!NOTE], > [!WARNING], ...
    root.querySelectorAll('blockquote').forEach(bq => {
      const p = bq.querySelector('p');
      if (!p) return;
      const m = p.innerHTML.match(/^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(<br>)?\s*/i);
      if (!m) return;
      const type = m[1].toLowerCase();
      bq.classList.add('alert-' + type);
      p.innerHTML = p.innerHTML.slice(m[0].length);
      const title = document.createElement('span');
      title.className = 'alert-title';
      title.textContent = type.charAt(0).toUpperCase() + type.slice(1);
      bq.prepend(title);
      if (!p.textContent.trim()) p.remove();
    });

    // Links and images.
    root.querySelectorAll('a[href]').forEach(a => {
      if (a.classList.contains('anchor')) return;
      const href = a.getAttribute('href');
      if (/^https?:/i.test(href)) { a.target = '_blank'; a.rel = 'noopener'; return; }
      const r = resolveLink(href, docPath);
      if (!r) return;
      a.href = r.href;
      if (!r.internal) a.target = '_blank';
    });
    root.querySelectorAll('img[src]').forEach(img => {
      const r = resolveLink(img.getAttribute('src'), docPath);
      if (r) img.src = r.href;
    });

    addCopyButtons(root);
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
      a.textContent = h.textContent.replace(/^#/, '');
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
    input.value = '';
    input.oninput = () => {
      root.querySelectorAll('mark').forEach(m => m.replaceWith(document.createTextNode(m.textContent)));
      root.normalize();
      const q = input.value.trim();
      if (q.length < 2) return;
      const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(escaped, 'gi');
      const hit = new RegExp(escaped, 'i');
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
        acceptNode: n => n.parentElement.closest('.copy-btn, .anchor') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
      });
      const nodes = [];
      while (walker.nextNode()) if (hit.test(walker.currentNode.nodeValue)) nodes.push(walker.currentNode);
      nodes.forEach(n => {
        const frag = document.createDocumentFragment();
        let last = 0;
        n.nodeValue.replace(re, (m, i) => {
          frag.append(n.nodeValue.slice(last, i));
          const mark = document.createElement('mark');
          mark.textContent = m;
          frag.append(mark);
          last = i + m.length;
        });
        frag.append(n.nodeValue.slice(last));
        n.replaceWith(frag);
      });
      const first = root.querySelector('mark');
      if (first) first.scrollIntoView({ block: 'center' });
    };
  }

  async function load() {
    const params = new URLSearchParams(location.search);
    const id = DOCS[params.get('doc')] ? params.get('doc') : 'guide';
    const doc = DOCS[id];

    document.title = `${doc.title} · X-Road 7 Workshop`;
    document.querySelectorAll('[data-doc]').forEach(a => a.classList.toggle('active', a.dataset.doc === id));
    const list = document.getElementById('doc-list');
    list.innerHTML = Object.entries(DOCS).map(([k, d]) =>
      `<li><a href="docs.html?doc=${k}" class="${k === id ? 'active' : ''}">${escapeHtml(I18N.t(d.title))}</a></li>`).join('');

    const root = document.getElementById('doc');
    try {
      const md = doc.build ? await doc.build() : await fetchText('/repo/' + doc.path);
      root.innerHTML = marked.parse(md, { gfm: true });
      enhance(root, doc.path || 'requests/');
      buildToc(root);
      setupSearch(root);
      if (location.hash) {
        const target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
        if (target) target.scrollIntoView();
      }
    } catch (e) {
      root.innerHTML = `<div class="error">${escapeHtml(I18N.t('Could not load {title}: {msg}', { title: I18N.t(doc.title), msg: e.message }))}</div>`;
    }
  }

  load();
})();
