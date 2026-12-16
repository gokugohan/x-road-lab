'use strict';
// SERVE, the business registration service (simulation).
// Is this company registered and active, and may this person represent it?
const { maskName, normalizeName, nowIso, transactionId } = require('../lib');

// Fictional. Every name has "Exemplo"; the numbers are invented.
const MARIA = { fullName: 'Maria Exemplo da Costa', dateOfBirth: '1990-04-12' };
const JOAO = { fullName: 'João Exemplo Soares', dateOfBirth: '1985-09-30' };
const ANA = { fullName: 'Ana Exemplo Pereira', dateOfBirth: '1978-01-22' };
const COMPANIES = {
  1000011: { companyName: 'Exemplo Transportes, Lda', status: 'ACTIVE', representatives: [MARIA] },
  1000029: { companyName: 'Kareta Exemplo, Lda', status: 'ACTIVE', representatives: [JOAO] },
  1000037: { companyName: 'Exemplo Logística, S.A.', status: 'SUSPENDED', representatives: [MARIA] },
  1000045: { companyName: 'Exemplo Carga, Unipessoal Lda', status: 'ACTIVE', representatives: [ANA] },
};
const TEXT = {
  ACTIVE: 'The company is registered and active.',
  SUSPENDED: 'The registration of the company is suspended.',
  CLOSED: 'The company is closed.',
  NOT_FOUND: 'No company with this TIN is registered.',
};

const samePerson = (a, b) => normalizeName(a.fullName) === normalizeName(b.fullName) && a.dateOfBirth === b.dateOfBirth;

function answer({ tin, representative }) {
  const company = COMPANIES[tin];
  const status = company ? company.status : 'NOT_FOUND';
  return {
    tin,
    status,
    statusDescription: TEXT[status],
    ...(company && {
      companyName: company.companyName,
      representativeAuthorized: company.representatives.some((r) => samePerson(r, representative)),
    }),
    checkedAt: nowIso(),
    transactionId: transactionId('SERVE'),
  };
}

module.exports = {
  id: 'serve',
  host: 'serve-app',
  mark: 'SERVE',
  name: 'SERVE',
  fullName: 'Business registration',
  subsystem: process.env.XROAD_PROVIDER || 'TEST/GOV/3001/SERVE',
  service: {
    code: 'business-registration',
    path: '/v1/business-registrations/verification',
    openapi: 'business-registration.yaml',
    summary: 'Is this company registered and active, and may this person represent it?',
    fields: { tin: 'tin', 'representative.fullName': 'name', 'representative.dateOfBirth': 'date' },
    masked: (v) => ({ tin: v.tin, ...(v.representative && { representative: { fullName: maskName(v.representative.fullName), dateOfBirth: '****-**-**' } }) }),
    answer,
    // What was checked, for the access log.
    rules: (r) => [
      { rule: 'The company is in the register', ok: r.status !== 'NOT_FOUND' },
      ...(r.status === 'NOT_FOUND' ? [] : [
        { rule: 'The registration is active', ok: r.status === 'ACTIVE', detail: r.status },
        { rule: 'The person may represent the company', ok: r.representativeAuthorized },
      ]),
    ],
    columns: [['TIN', 'request.tin'], ['Company', 'response.companyName'], ['Representative', 'request.representative.fullName'],
      ['Date of birth', 'request.representative.dateOfBirth'], ['Status', 'response.status'], ['May represent it', 'response.representativeAuthorized']],
    samples: [['1000011', MARIA], ['1000011', JOAO], ['1000029', JOAO], ['1000037', MARIA], ['1000045', ANA], ['1000052', MARIA]]
      .map(([tin, representative]) => ({ request: { tin, representative } })),
  },
};
