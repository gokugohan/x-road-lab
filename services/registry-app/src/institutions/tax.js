'use strict';
// The Tax Authority, Ministry of Finance (simulation).
// Does this company have tax debts? Never says how much.
const { inDays, nowIso, transactionId } = require('../lib');

// Fictional. The numbers are invented and match the companies in serve.js.
const TAXPAYERS = { 1000011: 'CLEAR', 1000029: 'NOT_CLEAR', 1000037: 'CLEAR', 1000045: 'CLEAR' };
const TEXT = {
  CLEAR: 'The company has no tax debts.',
  NOT_CLEAR: 'The company has tax debts or missing declarations.',
  NOT_FOUND: 'No taxpayer with this TIN exists.',
};

function answer({ tin }) {
  const status = TAXPAYERS[tin] || 'NOT_FOUND';
  return {
    tin,
    status,
    statusDescription: TEXT[status],
    ...(status === 'CLEAR' && { validUntil: inDays(30) }),
    checkedAt: nowIso(),
    transactionId: transactionId('TAX'),
  };
}

module.exports = {
  id: 'tax-authority',
  host: 'tax-app',
  mark: 'TAX',
  name: 'Tax Authority',
  fullName: 'Ministry of Finance',
  subsystem: process.env.XROAD_PROVIDER || 'TEST/GOV/3002/TaxAuthority',
  service: {
    code: 'tax-clearance',
    path: '/v1/tax-clearances/verification',
    openapi: 'tax-clearance.yaml',
    summary: 'Does this company have tax debts?',
    fields: { tin: 'tin' },
    masked: (v) => ({ tin: v.tin }),
    answer,
    // What was checked, for the access log.
    rules: (r) => [
      { rule: 'The company is a registered taxpayer', ok: r.status !== 'NOT_FOUND' },
      ...(r.status === 'NOT_FOUND' ? [] : [{ rule: 'No tax debts or missing declarations', ok: r.status === 'CLEAR' }]),
    ],
    columns: [['TIN', 'request.tin'], ['Status', 'response.status'], ['Meaning', 'response.statusDescription'], ['Valid until', 'response.validUntil']],
    samples: ['1000011', '1000029', '1000037', '1000045', '1000052'].map((tin) => ({ request: { tin } })),
  },
};
