'use strict';
// Live view of one document check, without reloading the page.
//
// 1. POST /api/v1/document-checks/ sends the real request through X-Road.
// 2. The packet travels the nine steps of the exchange on a fixed timeline
//    (TIMING in exchange.js), started the moment the request is sent.
// 3. GET /api/v1/document-checks/{id}/trace/ returns what ss-mtc, ss-moj and
//    DNRN recorded about the same message (matched on its X-Road message ID).
//    Their timestamps fill the step list; click a step to see its message.

(() => {
  const $ = (s) => document.querySelector(s);
  const form = $('#validate-form');
  if (!form) return;
  const { esc, clock, duration, failStep, isFailed, listHtml, fillTimes, stepHtml, stepsFor } = window.Exchange;
  const PROVIDER = { ...window.Exchange.DNRN, key: 'dnrn' };
  const STEPS = stepsFor(PROVIDER);
  const DOCS = JSON.parse($('#documents').textContent);
  const input = $('#document_number');
  const nameInput = $('#full_name');
  const birthInput = $('#birth_date');
  const btn = $('#validate-btn');
  const packet = $('#packet');
  const caption = $('#caption');
  const resultEl = $('#result');
  const stepsEl = $('#steps');
  const detailEl = $('#step-detail');
  const traceStatus = $('#trace-status');
  const errorEl = $('#number-error');
  const nodeEl = (key) => document.querySelector(`[data-node="${key}"]`);
  const NODES = ['dntt', 'ss-mtc', 'ss-moj', 'dnrn'];
  const POS = [0, 33.333, 66.667, 100];
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wait = (ms) => new Promise((r) => setTimeout(r, reduced ? 80 : ms));

  stepsEl.innerHTML = listHtml(STEPS);
  const stepItems = [...stepsEl.children];

  // State of the check on screen.
  let run = 0;
  let cur = null;        // { d: check, t: trace, last, failed, reached }
  let shown = -1;        // step shown in the detail panel
  let pinned = false;    // true once the user clicked a step

  // ---------- Document type ----------
  function docType() { return form.querySelector('input[name="document_type"]:checked').value; }

  function setType(type) {
    const d = DOCS[type];
    form.querySelectorAll('.seg label').forEach((l) => l.classList.toggle('on', l.querySelector('input').value === type));
    $('#number-label').textContent = d.number_label;
    $('#number-help').textContent = d.help;
    $('#service-id').textContent = d.service;
    input.placeholder = d.placeholder;
    form.querySelectorAll('[data-number]').forEach((c) => { c.hidden = c.dataset.type !== type; });
    errorEl.hidden = true;
  }

  form.addEventListener('change', (e) => {
    if (e.target.name === 'document_type') { setType(e.target.value); input.value = ''; input.focus(); } // same applicant, next document
  });
  form.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-number]');
    if (chip) {
      input.value = chip.dataset.number;
      nameInput.value = chip.dataset.name;
      birthInput.value = chip.dataset.birth;
      errorEl.hidden = true;
      btn.focus();
    }
  });

  // ---------- Animation ----------
  function reset() {
    NODES.forEach((k) => { const n = nodeEl(k); n.classList.remove('active', 'failed'); n.querySelector('.stamp').textContent = ''; });
    stepItems.forEach((li) => { li.className = ''; li.querySelector('.ts').textContent = '–'; });
    packet.className = 'packet';
    packet.style.opacity = '0';
    traceStatus.textContent = 'Click a step to see its message.';
    shown = -1;
    pinned = false;
  }

  function setCaption(i, state, text) {
    caption.className = 'caption' + (state ? ' ' + state : '');
    caption.innerHTML = `<span class="num">${i + 1}</span>${text || esc(`Step ${i + 1} of ${STEPS.length} · ${STEPS[i].title}`)}`;
  }

  function placePacket(s, failed) {
    packet.className = 'packet' + (s.response ? ' response' : '') + (s.signed ? ' signed' : '') + (failed ? ' failed' : '');
    if (s.move) {
      packet.style.transition = 'none';
      packet.style.left = POS[s.move[0]] + '%';
      packet.style.opacity = '1';
      void packet.offsetWidth; // restart the transition
      packet.style.transition = '';
      packet.style.left = POS[s.move[1]] + '%';
    } else {
      packet.style.left = POS[s.at] + '%';
      packet.style.opacity = '1';
    }
  }

  function activeNode(s) { return s.move ? s.move[1] : s.at; }

  function markStep(i, state) {
    stepItems.forEach((li, j) => li.classList.toggle('current', state === 'current' && j === i));
    if (state !== 'current') { stepItems[i].classList.remove('current'); stepItems[i].classList.add(state); }
  }

  function playStep(i, failedHere) {
    const s = STEPS[i];
    markStep(i, 'current');
    NODES.forEach((k, j) => nodeEl(k).classList.toggle('active', j === activeNode(s)));
    placePacket(s, failedHere);
    setCaption(i);
    if (!pinned) showStep(i, true);
  }

  // Step 1 starts as soon as the request is sent; the answer (about 150 ms)
  // is back long before the packet reaches ss-mtc on screen.
  async function animate(answer, mine) {
    playStep(0, false);
    const [d] = await Promise.all([answer, wait(duration(STEPS[0]))]);
    if (mine !== run || !d) return;
    const failed = isFailed(d);
    const last = failed ? failStep(d) : STEPS.length - 1;
    cur = Object.assign(cur || { t: null }, { d, last, failed });
    stepItems[0].classList.remove('current');
    stepItems[0].classList.add(failed && last === 0 ? 'error' : 'done');
    for (let i = 1; i <= last && mine === run; i++) {
      playStep(i, failed && i === last);
      cur.reached = i;
      await wait(duration(STEPS[i]));
      markStep(i, failed && i === last ? 'error' : 'done');
    }
    if (mine !== run) return;
    finish(d, last, failed);
  }

  function finish(d, last, failed) {
    NODES.forEach((k) => nodeEl(k).classList.remove('active'));
    packet.style.opacity = '0';
    if (failed) {
      // A failed move stops at the sender: it could not deliver the message.
      const s = STEPS[last];
      nodeEl(NODES[s.move ? s.move[0] : s.at]).classList.add('failed');
      setCaption(last, 'error', esc(`Stopped at step ${last + 1} · ${d.xroad.errorType || d.outcomeLabel}`));
    } else {
      setCaption(STEPS.length - 1, 'done', esc(`All ${STEPS.length} steps completed · the real exchange took ${d.xroad.durationMs} ms`));
    }
    cur.reached = last;
    showResult(d);
    if (!pinned) showStep(last, true);
  }

  function showResult(d) {
    const tone = d.outcome === 'VALID' ? 'ok' : (['EXPIRED', 'NOT_FOUND'].includes(d.outcome) ? 'warn' : 'bad');
    const title = isFailed(d) ? 'Request failed' : d.outcome === 'HOLDER_MISMATCH' ? "Not this person's document" : `${d.documentLabel} is ${d.valid ? 'valid' : 'not valid'}`;
    const rows = [
      ['Number', `<span class="mono">${esc(d.documentNumber)}</span>`],
      d.fullName && ['Applicant', esc(d.fullName)],
      d.fullName && ['Date of birth', esc(d.dateOfBirth)],
      ['Status', `<span class="pill ${tone}">${esc(d.outcomeLabel)}</span>`],
      d.expiryDate && ['Valid until', esc(d.expiryDate)],
      d.outcome === 'HOLDER_MISMATCH' && ['Detail', 'The name or date of birth does not match the holder in the register.'],
      d.reason && ['Reason', esc(d.reason)],
      d.xroad.errorType && ['Error', `<span class="mono">${esc(d.xroad.errorType)}</span>`],
      d.xroad.messageId && ['Message ID', `<span class="mono">${esc(d.xroad.messageId)}</span>`],
    ].filter(Boolean);
    resultEl.innerHTML = `<div class="result ${tone}"><h3>${esc(title)}</h3>${d.xroad.hint ? `<p>${esc(d.xroad.hint)}</p>` : ''}</div>
      <dl class="kv">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join('')}</dl>`;
  }

  function showStep(i, auto) {
    if (!cur || !cur.d) return;
    shown = i;
    stepItems.forEach((li, j) => li.classList.toggle('selected', j === i && !auto));
    detailEl.innerHTML = stepHtml({ ...cur, d: { ...cur.d, response: cur.d.dnrnResponse } }, i, PROVIDER);
  }

  stepsEl.addEventListener('click', (e) => {
    const li = e.target.closest('li[data-step]');
    if (!li || !cur || !cur.d) return;
    pinned = true;
    showStep(Number(li.dataset.step), false);
  });
  stepsEl.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('li[data-step]')) { e.preventDefault(); e.target.click(); }
  });

  // ---------- Records of the servers ----------
  function showTrace(t) {
    const h = t.hops;
    if (h.dntt.found) nodeEl('dntt').querySelector('.stamp').textContent = 'sent ' + clock(h.dntt.requestOutTs);
    if (h['ss-mtc'].found && h['ss-mtc'].requestInTs) nodeEl('ss-mtc').querySelector('.stamp').textContent = '✓ ' + clock(h['ss-mtc'].requestInTs);
    if (h['ss-moj'].found) nodeEl('ss-moj').querySelector('.stamp').textContent = '✓ ' + clock(h['ss-moj'].requestInTs);
    if (h.dnrn.found) nodeEl('dnrn').querySelector('.stamp').textContent = '✓ ' + clock(h.dnrn.receivedTs);
    fillTimes(stepItems, STEPS, h);
    if (cur) { cur.t = t; if (shown >= 0) showStep(shown, !pinned); }
  }

  async function pollTrace(d, mine) {
    if (!d.xroad.messageId) {
      traceStatus.textContent = 'No X-Road message ID, so there are no server records. Click a step to see its message.';
      return;
    }
    traceStatus.textContent = 'Reading the records of ss-mtc, ss-moj and DNRN…';
    for (let attempt = 0; attempt < 12 && mine === run; attempt++) {
      if (attempt) await new Promise((r) => setTimeout(r, 1500));
      try {
        const t = await (await fetch(`/api/v1/document-checks/${d.id}/trace/`, { cache: 'no-store' })).json();
        if (mine !== run) return;
        showTrace(t);
        const found = Object.entries(t.hops).filter(([, v]) => v.found).map(([k]) => k);
        if (t.complete) { traceStatus.textContent = `Recorded by ${found.join(', ')} · same message ID · click a step to see its message`; return; }
        traceStatus.textContent = `Waiting for the servers to write their records… (${found.length} of 4)`;
      } catch {
        traceStatus.textContent = 'Could not read the server records.';
      }
    }
  }

  // ---------- Validate ----------
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const type = docType();
    const number = input.value.replace(/\s+/g, '').toUpperCase();
    input.value = number;
    if (!new RegExp(DOCS[type].pattern).test(number)) {
      errorEl.textContent = `This is not a ${DOCS[type].number_label.toLowerCase()}.`;
      errorEl.hidden = false;
      return;
    }
    const fullName = nameInput.value.trim().replace(/\s+/g, ' ');
    if (!fullName || !birthInput.value) {
      errorEl.textContent = "Enter the applicant's full name and date of birth, as printed on the document.";
      errorEl.hidden = false;
      (fullName ? birthInput : nameInput).focus();
      return;
    }
    errorEl.hidden = true;

    const mine = ++run;
    reset();
    cur = null;
    btn.disabled = true;
    btn.textContent = 'Sending…';
    resultEl.innerHTML = '<p class="muted" style="margin:0">Waiting for the answer from DNRN…</p>';
    detailEl.innerHTML = '<p class="muted" style="margin:0">Sending…</p>';

    const answer = fetch('/api/v1/document-checks/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ documentType: type, documentNumber: number, fullName, dateOfBirth: birthInput.value }),
    }).then((r) => r.json()).then((d) => {
      if (!d.xroad) throw new Error(Object.values(d).flat().join(' ') || 'Unexpected answer');
      if (mine === run) {
        cur = { d, t: null }; // the trace may arrive before the animation needs it
        history.replaceState(null, '', `?check=${d.id}`);
        pollTrace(d, mine);
      }
      return d;
    });
    animate(answer.catch(() => null), mine)
      .then(() => answer)
      .catch((err) => {
        if (mine !== run) return;
        NODES.forEach((k) => nodeEl(k).classList.remove('active'));
        packet.style.opacity = '0';
        resultEl.innerHTML = `<div class="result bad"><h3>Request failed</h3><p>${esc(err.message)}</p></div>`;
      })
      .finally(() => { if (mine === run) { btn.disabled = false; btn.textContent = 'Validate'; } });
  });

  // ---------- A check opened from the history: show it without animation ----------
  const saved = JSON.parse($('#check-data').textContent);
  if (saved) {
    const failed = isFailed(saved);
    const last = failed ? failStep(saved) : STEPS.length - 1;
    cur = { d: saved, t: null, last, failed, reached: last };
    stepItems.forEach((li, i) => { if (i < last || (i === last && !failed)) li.classList.add('done'); });
    stepItems[last].classList.add(failed ? 'error' : 'done');
    finish(saved, last, failed);
    pollTrace(saved, run);
  }
})();
