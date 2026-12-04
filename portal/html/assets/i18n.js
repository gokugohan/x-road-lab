// Text helper of the portal. The portal is in American English only.
//
// Scripts build their messages with I18N.t('Text with {name}', { name }),
// which fills in the {placeholders}. It also lays out the right side of the
// app bar.
(function () {
  function t(text, vars) {
    const s = String(text);
    return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m)) : s;
  }

  // ---------- App bar: the environment badge on the right ----------
  const bar = document.querySelector('.appbar');
  if (bar) {
    const right = document.createElement('div');
    right.className = 'appbar-right';
    const badge = bar.querySelector('.env-badge');
    if (badge) right.appendChild(badge);
    bar.appendChild(right);
  }

  window.I18N = { lang: 'en', t };
})();
