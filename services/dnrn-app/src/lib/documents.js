'use strict';
// Shared building blocks for DNRN document services.
//
// Every DNRN service answers the same kind of question about a document
// ("is this document genuine and still valid?") and returns only what the
// consumer needs: the status and the relevant dates, never the holder's
// personal data (data minimization).

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const ISSUER = 'DNRN - Direcção Nacional dos Registos e Notariado';

// Reads data/<fileName>. Returns the records keyed by document number and
// the sample numbers shown on the landing page (every record plus the
// extra not-found and invalid examples).
function loadDataset(fileName, key) {
  const file = path.join(__dirname, '..', '..', 'data', fileName);
  const json = JSON.parse(fs.readFileSync(file, 'utf8'));
  const records = new Map(json.records.map((r) => [r[key], r]));
  const samples = [...records.keys(), ...(json.extraSamples || [])];
  return { records, samples };
}

function luhnOk(digits) {
  let total = 0;
  [...digits].reverse().forEach((ch, i) => {
    let d = Number(ch);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    total += d;
  });
  return total % 10 === 0;
}

function nowIso() {
  return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function transactionId() {
  return 'DNRN-' + crypto.randomBytes(6).toString('hex').toUpperCase();
}

module.exports = { ISSUER, loadDataset, luhnOk, nowIso, today, transactionId };
