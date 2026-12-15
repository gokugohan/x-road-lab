'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const services = require('../src/services');
const [identityCard, passport, criminalRecord] = services;

const MARIA = { fullName: 'Maria Exemplo da Costa', dateOfBirth: '1990-04-12' };
const JOAO = { fullName: 'João Exemplo Soares', dateOfBirth: '1985-09-30' };
const ANA = { fullName: 'Ana Exemplo Pereira', dateOfBirth: '1978-01-22' };
const JOSE = { fullName: 'José Exemplo Martins', dateOfBirth: '1995-07-03' };

// Dates in the test data are fixed; these expectations hold until 2027-01-28.
const cases = [
  [identityCard, '1002345674', MARIA, 'VALID'],
  [identityCard, '1002345674', JOAO, 'HOLDER_MISMATCH'],
  [identityCard, '1004567895', ANA, 'EXPIRED'],
  [identityCard, '1005678915', JOSE, 'CANCELLED'],
  [identityCard, '1007891235', MARIA, 'NOT_FOUND'],
  [identityCard, '1002345675', MARIA, 'INVALID_NUMBER'],
  [passport, 'P1000017', MARIA, 'VALID'],
  [passport, 'p1000017', MARIA, 'VALID'],
  [passport, 'P1000017', JOAO, 'HOLDER_MISMATCH'],
  [passport, 'P1000033', ANA, 'EXPIRED'],
  [passport, 'P1000041', JOSE, 'CANCELLED'],
  [passport, 'P9999999', MARIA, 'NOT_FOUND'],
  [passport, '12345678', MARIA, 'INVALID_NUMBER'],
  [criminalRecord, 'RC-2026-000412', MARIA, 'VALID'],
  [criminalRecord, 'RC-2026-000388', MARIA, 'HOLDER_MISMATCH'],
  [criminalRecord, 'RC-2026-000127', ANA, 'EXPIRED'],
  [criminalRecord, 'RC-2026-000295', JOSE, 'REVOKED'],
  [criminalRecord, 'RC-2026-999999', MARIA, 'NOT_FOUND'],
  [criminalRecord, 'RC-26-1', MARIA, 'INVALID_NUMBER'],
];

for (const [svc, number, holder, expected] of cases) {
  test(`${svc.xroadServiceCode} ${number} ${holder.fullName} -> ${expected}`, () => {
    const r = svc.validate(number, holder);
    assert.equal(r.status, expected);
    assert.equal(r.valid, expected === 'VALID');
    assert.match(r.transactionId, /^DNRN-[0-9A-F]{12}$/);
  });
}

test('the name ignores case, accents and extra spaces, but not other words', () => {
  const status = (fullName, dateOfBirth = JOAO.dateOfBirth) => passport.validate('P1000025', { fullName, dateOfBirth }).status;
  assert.equal(status('  joao  EXEMPLO soares '), 'VALID');
  assert.equal(status('João Exemplo'), 'HOLDER_MISMATCH');
  assert.equal(status('João Exemplo Soares', '1985-09-03'), 'HOLDER_MISMATCH');
});

test('a wrong person learns nothing about the document or its holder', () => {
  for (const [svc, number] of [[identityCard, '1005678915'], [passport, 'P1000041'], [criminalRecord, 'RC-2026-000388']]) {
    const steps = [];
    const r = svc.validate(number, MARIA, steps);
    assert.equal(r.status, 'HOLDER_MISMATCH');
    assert.equal(r.holderMatches, false);
    for (const f of ['expiryDate', 'issueDate', 'validUntil', 'purpose', 'content', 'contentDescription', 'passportType', 'reason']) {
      assert.ok(r[f] == null, `${svc.id} ${f}`);
    }
    assert.ok(!/stolen|lost|1995|1985|issued 2/i.test(JSON.stringify({ r, steps })));
  }
});

test('responses never carry personal data fields', () => {
  for (const svc of services) {
    const { number, holder } = svc.samples[0];
    const text = JSON.stringify(svc.validate(number, holder));
    assert.ok(!text.includes(holder.fullName) && !text.includes(holder.dateOfBirth));
  }
});

test('HTTP: the body is checked and the person is masked in the log', async () => {
  const app = express();
  let logged;
  app.use(express.json());
  app.use((req, res, next) => { res.on('finish', () => { logged = res.locals.request; }); next(); });
  for (const s of services) app.use(s.router);
  const server = app.listen(0);
  const post = (body) => fetch(`http://127.0.0.1:${server.address().port}/v2/passports/validity`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  try {
    const ok = await post({ passportNumber: 'P1000017', holder: MARIA });
    assert.equal((await ok.json()).status, 'VALID');
    assert.deepEqual(logged, { passportNumber: 'P1000017', holder: { fullName: 'M*** E*** d*** C***', dateOfBirth: '****-**-**' } });
    for (const bad of [{}, { passportNumber: 'P1000017' }, { passportNumber: 'P1000017', holder: { fullName: 'A', dateOfBirth: '1990-02-31' } },
      { passportNumber: 'P1000017', holder: { fullName: '***', dateOfBirth: '1990-04-12' } }, { passportNumber: { a: 1 }, holder: MARIA }]) {
      assert.equal((await post(bad)).status, 400, JSON.stringify(bad));
    }
  } finally { server.close(); }
});
