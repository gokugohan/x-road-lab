'use strict';
// Shared building blocks for DNRN document services.
//
// Every DNRN service answers the same kind of question: "is this document
// genuine, still valid, and does it belong to this person?". The consumer
// sends the document number together with the holder's full name and date of
// birth. DNRN compares them with its register and answers yes or no. It never
// returns personal data, and for a wrong person it returns nothing else about
// the document either (data minimization).

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

// Errors are Problem Details (RFC 9457). "instance" is the X-Road message ID, so
// both institutions can find the same request in their logs.
function problem(req, res, status, code, title, detail) {
  return res.status(status).type('application/problem+json').send(JSON.stringify({
    type: `urn:dnrn:problem:${code}`, title, status, detail, instance: req.get('x-road-id'),
  }));
}

// Fields without a value are left out of the answer.
const withoutNulls = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null));

const ISSUER = 'DNRN - Direcção Nacional dos Registos e Notariado';

// Reads data/<fileName>. Returns the records keyed by document number and
// the sample requests shown on the landing page (every record with its own
// holder, plus the extra wrong-person, not-found and invalid examples).
function loadDataset(fileName, key) {
  const file = path.join(__dirname, '..', '..', 'data', fileName);
  const json = JSON.parse(fs.readFileSync(file, 'utf8'));
  const records = new Map(json.records.map((r) => [r[key], r]));
  const samples = [...json.records.map((r) => ({ number: r[key], holder: r.holder })), ...(json.extraSamples || [])];
  return { records, samples };
}

// "João  exemplo SOARES" and "JOAO EXEMPLO SOARES" are the same name: case,
// accents, punctuation and extra spaces don't count. The words and their order do.
function normalizeName(name) {
  return name.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase().replace(/[^\p{L}]+/gu, ' ').trim();
}

function isDate(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const d = new Date(text + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(text);
}

// One answer for both fields on purpose: saying which one is wrong would help
// somebody guess the details of another person.
function holderMatches(record, holder) {
  return normalizeName(record.holder.fullName) === normalizeName(holder.fullName)
    && record.holder.dateOfBirth === holder.dateOfBirth;
}

// Express handler of a service: checks the JSON body
//   { "<numberField>": "...", "holder": { "fullName": "...", "dateOfBirth": "YYYY-MM-DD" } }
// and answers with validate(number, holder, steps). The data travels in the
// body, not in the URL, because URLs are written to logs along the way.
function checkHandler(numberField, validate) {
  return (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const holder = body.holder && typeof body.holder === 'object' ? body.holder : {};
    const text = (v, max) => typeof v === 'string' && v.trim() !== '' && v.length <= max;
    const problems = [];
    if (!text(body[numberField], 40)) problems.push(`${numberField} is required`);
    if (!text(holder.fullName, 200) || !normalizeName(holder.fullName)) problems.push('holder.fullName is required');
    if (!text(holder.dateOfBirth, 10) || !isDate(holder.dateOfBirth)) problems.push('holder.dateOfBirth is required (YYYY-MM-DD)');
    if (problems.length) {
      return problem(req, res, 400, 'invalid-request', 'Invalid request', problems.join('; '));
    }
    const steps = [];
    const result = withoutNulls(validate(body[numberField].trim(), holder, steps));
    // The request log keeps the number but masks the person.
    const request = { [numberField]: body[numberField].trim(), holder: maskHolder(holder) };
    Object.assign(res.locals, { transactionId: result.transactionId, steps, result, request });
    return res.json(result);
  };
}

// "Maria Exemplo da Costa" -> "M*** E*** d*** C***"
function maskHolder(holder) {
  return {
    fullName: holder.fullName.trim().split(/\s+/).map((w) => [...w][0] + '***').join(' '),
    dateOfBirth: '****-**-**',
  };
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

module.exports = { ISSUER, checkHandler, holderMatches, loadDataset, luhnOk, nowIso, problem, today, transactionId };
