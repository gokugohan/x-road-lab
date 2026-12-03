// Portal languages: Tetun (default) and English.
//
// The pages are written in English. In Tetun, this script swaps each piece of
// text for its translation in assets/i18n-tet.js before the other scripts run:
//  - a text node is looked up by its text;
//  - a paragraph that mixes text with inline markup (<code>, <strong>, <a>...)
//    is looked up whole, by its HTML, so the sentence is translated as a unit;
//  - placeholder, title, aria-label and alt attributes are looked up too.
// Scripts get their strings through I18N.t('English text', { vars }).
// ?lang=tet or ?lang=en switches and remembers the choice.
// ?i18n=report lists, after 20 s, every string that has no translation.
(function () {
  // Tetun is switched off for now: the portal runs in English only and the
  // language switch is hidden. To turn it back on, set TETUN_ENABLED = true.
  const TETUN_ENABLED = false;
  const LANGS = TETUN_ENABLED ? { tet: 'Tetun', en: 'English' } : { en: 'English' };
  const KEY = 'portal-lang';
  const params = new URLSearchParams(location.search);
  if (LANGS[params.get('lang')]) localStorage.setItem(KEY, params.get('lang'));
  const saved = localStorage.getItem(KEY);
  const lang = LANGS[saved] ? saved : (TETUN_ENABLED ? 'tet' : 'en');
  const DICT = lang === 'tet' ? (window.I18N_TET || {}) : {};
  const missing = new Set();

  const norm = s => String(s).replace(/\s+/g, ' ').trim();
  function lookup(en) {
    const k = norm(en);
    if (lang === 'en' || !k) return en;
    if (Object.prototype.hasOwnProperty.call(DICT, k)) return DICT[k];
    missing.add(k);
    return en;
  }
  function t(en, vars) {
    let s = lookup(en);
    if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
    return s;
  }

  // ---------- Static page text ----------
  const SKIP = new Set(['SCRIPT', 'STYLE', 'CODE', 'PRE', 'KBD', 'TEXTAREA', 'svg']);
  const INLINE = new Set(['A', 'STRONG', 'EM', 'CODE', 'SMALL', 'B', 'SPAN', 'KBD', 'ABBR']);
  const ATTRS = ['placeholder', 'title', 'aria-label', 'alt'];
  const ignorable = el => (el.tagName === 'I' && el.hasAttribute('data-icon')) || el.tagName === 'BR';
  const hasWords = s => /[A-Za-z]/.test(s);

  // A "unit" mixes its own text with inline markup: translated whole.
  function isUnit(el) {
    let text = false, inline = false;
    for (const c of el.childNodes) {
      if (c.nodeType === 3) { if (c.nodeValue.trim()) text = true; }
      else if (c.nodeType === 1 && !ignorable(c)) {
        if (!INLINE.has(c.tagName)) return false;
        inline = true;
      }
    }
    return text && inline;
  }

  function walk(el) {
    if (SKIP.has(el.tagName) || el.hasAttribute('data-i18n-skip')) return;
    ATTRS.forEach(a => { if (el.hasAttribute(a) && hasWords(el.getAttribute(a))) el.setAttribute(a, t(el.getAttribute(a))); });
    if (isUnit(el)) {
      const k = norm(el.innerHTML);
      if (lang === 'en') return;
      if (Object.prototype.hasOwnProperty.call(DICT, k)) { el.innerHTML = DICT[k]; return; }
      missing.add(k);
    }
    for (const c of [...el.childNodes]) {
      if (c.nodeType === 1) walk(c);
      else if (c.nodeType === 3 && hasWords(c.nodeValue)) {
        const k = norm(c.nodeValue), v = lookup(k);
        if (v !== k) c.nodeValue = c.nodeValue.match(/^\s*/)[0] + v + c.nodeValue.match(/\s*$/)[0];
      }
    }
  }

  document.documentElement.lang = lang === 'tet' ? 'tet' : 'en';
  document.title = t(document.title);
  const desc = document.querySelector('meta[name="description"]');
  if (desc) desc.content = t(desc.content);
  walk(document.body);

  // ---------- Language switch (app bar) ----------
  const bar = document.querySelector('.appbar');
  if (bar) {
    const right = document.createElement('div');
    right.className = 'appbar-right';
    const g = document.createElement('div');
    g.className = 'lang-switch';
    g.setAttribute('role', 'group');
    g.setAttribute('aria-label', t('Language'));
    g.innerHTML = Object.entries(LANGS).map(([code, name]) =>
      `<button type="button" lang="${code}" data-lang="${code}" aria-pressed="${code === lang}">${name}</button>`).join('');
    g.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b || b.dataset.lang === lang) return;
      localStorage.setItem(KEY, b.dataset.lang);
      const u = new URL(location.href);
      u.searchParams.delete('lang');
      u.searchParams.delete('run');
      location.replace(u.href);
    });
    if (TETUN_ENABLED) right.appendChild(g);
    const badge = bar.querySelector('.env-badge');
    if (badge) right.appendChild(badge);
    bar.appendChild(right);
  }

  window.I18N = { lang, t, missing };

  if (params.get('i18n') === 'report') {
    setTimeout(() => {
      const pre = document.createElement('pre');
      pre.id = 'i18n-report';
      pre.textContent = JSON.stringify([...missing], null, 1);
      document.body.appendChild(pre);
    }, 20000);
  }
})();
