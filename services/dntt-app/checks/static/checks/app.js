'use strict';
// Small helpers for the DNTT pages; the pages work without them.

// History rows open the check.
document.querySelectorAll('tr[data-href]').forEach((row) => {
  row.addEventListener('click', () => { window.location = row.dataset.href; });
});

// API page: source file tabs.
document.querySelectorAll('[data-src]').forEach((tab) => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('[data-src]').forEach((t) => t.classList.toggle('on', t === tab));
    document.querySelectorAll('[data-src-body]').forEach((b) => { b.hidden = b.dataset.srcBody !== tab.dataset.src; });
    document.getElementById('code-summary').textContent = tab.dataset.summary;
  });
});
