// Text helper of the portal. The portal is in American English only.
//
// Scripts build their messages with I18N.t('Text with {name}', { name }),
// which fills in the {placeholders}.
(function () {
  function t(text, vars) {
    const s = String(text);
    return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m)) : s;
  }

  window.I18N = { lang: 'en', t };
})();
