'use strict';
const crypto = require('node:crypto');

// Errors are Problem Details (RFC 9457); "instance" is the X-Road message ID.
function problem(req, res, institution, status, code, title, detail) {
  return res.status(status).type('application/problem+json').send(JSON.stringify({
    type: `urn:${institution}:problem:${code}`, title, status, detail, instance: req.get('x-road-id'),
  }));
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function isDate(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const d = new Date(text + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(text);
}

// "João  exemplo SOARES" and "JOAO EXEMPLO SOARES" are the same name.
const normalizeName = (name) => name.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase().replace(/[^\p{L}]+/gu, ' ').trim();

// Field checks: each returns '' or what is wrong.
const CHECKS = {
  tin: (v) => (typeof v === 'string' && /^\d{7}$/.test(v) ? '' : 'must be 7 digits'),
  name: (v) => (typeof v === 'string' && v.length <= 200 && normalizeName(v) ? '' : 'is required'),
  date: (v) => (typeof v === 'string' && isDate(v) ? '' : 'is required (YYYY-MM-DD)'),
};

// fields: { 'tin': 'tin', 'representative.fullName': 'name' }. Only these
// fields are kept. The officer (X-Road-UserId) is always required.
function checkRequest(fields, req) {
  const body = isObject(req.body) ? req.body : {};
  const problems = [];
  const value = {};
  if (!req.get('x-road-userid')?.trim()) problems.push('The header X-Road-UserId is required');
  for (const [name, check] of Object.entries(fields)) {
    const [first, second] = name.split('.');
    const v = second ? (isObject(body[first]) ? body[first][second] : undefined) : body[first];
    const wrong = CHECKS[check](v);
    if (wrong) { problems.push(`${name} ${wrong}`); continue; }
    if (second) (value[first] ??= {})[second] = v.trim();
    else value[first] = v;
  }
  return { problems, value };
}

// "Maria Exemplo da Costa" -> "M*** E*** d*** C***"
const maskName = (name) => (name ? name.split(/\s+/).map((w) => [...w][0] + '***').join(' ') : undefined);

const nowIso = () => new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
const inDays = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const transactionId = (prefix) => `${prefix}-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;

module.exports = { checkRequest, inDays, maskName, normalizeName, nowIso, problem, transactionId };
