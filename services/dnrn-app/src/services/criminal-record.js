'use strict';
// X-Road service CriminalRecord: verification of a criminal record
// certificate (Certificado de Registo Criminal).
//
// A citizen hands a certificate to an institution (for example DNTT for a
// professional driver's license). The institution confirms with DNRN that
// the certificate is genuine, still within its validity period and what it
// states. The certificate number is the only input; no other personal data
// is returned.

const express = require('express');
const { ISSUER, loadDataset, nowIso, today, transactionId } = require('../lib/documents');

const { records: CERTIFICATES, samples } = loadDataset('criminal-record-certificates.json', 'certificateNumber');

const STATUS_TEXT = {
  VALID: 'The certificate is genuine and within its validity period.',
  EXPIRED: 'The certificate is genuine but its validity period has ended.',
  REVOKED: 'The certificate has been revoked.',
  NOT_FOUND: 'No certificate with this number was issued.',
  INVALID_NUMBER: 'The number is not a valid certificate number (RC-YYYY-NNNNNN).',
};

const CONTENT_TEXT = {
  NO_RECORD: 'Nada consta: no criminal record.',
  HAS_RECORD: 'The certificate lists one or more entries.',
};

function verify(rawNumber, steps = []) {
  const certificateNumber = rawNumber.toUpperCase();
  const result = {
    certificateNumber,
    documentType: 'CERTIFICADO_REGISTO_CRIMINAL',
    valid: false,
    status: null,
    statusDescription: null,
    issueDate: null,
    validUntil: null,
    purpose: null,
    content: null,
    contentDescription: null,
    issuer: ISSUER,
    checkedAt: nowIso(),
    transactionId: transactionId(),
  };
  let status;
  const cert = CERTIFICATES.get(certificateNumber);
  const formatOk = /^RC-\d{4}-\d{6}$/.test(certificateNumber);
  steps.push({ rule: 'Format: RC-YYYY-NNNNNN', ok: formatOk });
  if (!formatOk) {
    status = 'INVALID_NUMBER';
  } else if (!cert) {
    steps.push({ rule: 'Look up in the criminal record register', ok: false, detail: 'not issued' });
    status = 'NOT_FOUND';
  } else {
    steps.push({ rule: 'Look up in the criminal record register', ok: true, detail: 'issued ' + cert.issueDate });
    steps.push({ rule: 'Not revoked', ok: !cert.revoked, detail: cert.reason });
    if (!cert.revoked) steps.push({ rule: 'Within validity period', ok: cert.validUntil >= today(), detail: 'until ' + cert.validUntil });
    Object.assign(result, {
      issueDate: cert.issueDate,
      validUntil: cert.validUntil,
      purpose: cert.purpose,
      content: cert.content,
      contentDescription: CONTENT_TEXT[cert.content],
    });
    if (cert.revoked) {
      status = 'REVOKED';
      result.reason = cert.reason || null;
    } else if (cert.validUntil < today()) {
      status = 'EXPIRED';
    } else {
      status = 'VALID';
      result.valid = true;
    }
  }
  result.status = status;
  result.statusDescription = STATUS_TEXT[status];
  return result;
}

const router = express.Router();
router.get('/v1/criminal-record-certificates/:certificateNumber/verification', (req, res) => {
  const steps = [];
  const result = verify(req.params.certificateNumber, steps);
  Object.assign(res.locals, { transactionId: result.transactionId, steps, result });
  res.json(result);
});

module.exports = {
  id: 'criminal-record',
  xroadServiceCode: 'CriminalRecord',
  title: 'Criminal record certificate verification (Registo Criminal)',
  openapi: 'criminal-record.yaml',
  path: '/v1/criminal-record-certificates/{certificateNumber}/verification',
  summary: 'Is this criminal record certificate genuine and still valid?',
  examplePath: '/v1/criminal-record-certificates/RC-2026-000412/verification',
  records: CERTIFICATES.size,
  samples,
  router,
  validate: verify,
};
