'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const identityCard = require('../src/services/identity-card');
const passport = require('../src/services/passport');
const criminalRecord = require('../src/services/criminal-record');

// Dates in the test data are fixed; these expectations hold until 2027-01-28.
const cases = [
  [identityCard, '1002345674', 'VALID'],
  [identityCard, '1004567895', 'EXPIRED'],
  [identityCard, '1005678915', 'CANCELLED'],
  [identityCard, '1007891235', 'NOT_FOUND'],
  [identityCard, '1002345675', 'INVALID_NUMBER'],
  [passport, 'P1000017', 'VALID'],
  [passport, 'p1000017', 'VALID'],
  [passport, 'P1000033', 'EXPIRED'],
  [passport, 'P1000041', 'CANCELLED'],
  [passport, 'P9999999', 'NOT_FOUND'],
  [passport, '12345678', 'INVALID_NUMBER'],
  [criminalRecord, 'RC-2026-000412', 'VALID'],
  [criminalRecord, 'RC-2026-000127', 'EXPIRED'],
  [criminalRecord, 'RC-2026-000295', 'REVOKED'],
  [criminalRecord, 'RC-2026-999999', 'NOT_FOUND'],
  [criminalRecord, 'RC-26-1', 'INVALID_NUMBER'],
];

for (const [svc, number, expected] of cases) {
  test(`${svc.xroadServiceCode} ${number} -> ${expected}`, () => {
    const r = svc.validate(number);
    assert.equal(r.status, expected);
    assert.equal(r.valid, expected === 'VALID');
    assert.match(r.transactionId, /^DNRN-[0-9A-F]{12}$/);
  });
}

test('responses never carry personal data fields', () => {
  for (const svc of [identityCard, passport, criminalRecord]) {
    const r = svc.validate(svc.samples[0]);
    for (const field of ['name', 'fullName', 'address', 'birthDate', 'photo']) assert.ok(!(field in r));
  }
});
