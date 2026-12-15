'use strict';
// X-Road service CriminalRecord: verification of a criminal record
// certificate (Certificado de Registo Criminal).
//
// A citizen hands a certificate to an institution (for example DNTT for a
// professional driver's license). The institution confirms with DNRN that
// the certificate is genuine, still within its validity period and what it
// states. It sends the holder's name and date of birth with the number: what
// the certificate states is returned only when they match, so nobody can look
// up another person's record with a number alone.

const express = require('express');
const { ISSUER, checkHandler, holderMatches, loadDataset, nowIso, today, transactionId } = require('../lib/documents');

const { records: CERTIFICATES, samples } = loadDataset('criminal-record-certificates.json', 'certificateNumber');

const STATUS_TEXT = {
  VALID: 'The certificate is genuine and within its validity period.',
  EXPIRED: 'The certificate is genuine but its validity period has ended.',
  REVOKED: 'The certificate has been revoked.',
  HOLDER_MISMATCH: 'The name or date of birth does not match the holder of this document.',
  NOT_FOUND: 'No certificate with this number was issued.',
  INVALID_NUMBER: 'The number is not a valid certificate number (RC-YYYY-NNNNNN).',
};

const CONTENT_TEXT = {
  NO_RECORD: 'Nada consta: no criminal record.',
  HAS_RECORD: 'The certificate lists one or more entries.',
};

function verify(rawNumber, holder, steps = []) {
  const certificateNumber = rawNumber.toUpperCase();
  const result = {
    certificateNumber,
    documentType: 'CERTIFICADO_REGISTO_CRIMINAL',
    valid: false,
    status: null,
    statusDescription: null,
    holderMatches: null, // null: not checked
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
  } else if (!holderMatches(cert, holder)) {
    steps.push({ rule: 'Look up in the criminal record register', ok: true, detail: 'found' });
    steps.push({ rule: 'Name and date of birth match the holder', ok: false });
    status = 'HOLDER_MISMATCH';
    result.holderMatches = false;
  } else {
    steps.push({ rule: 'Look up in the criminal record register', ok: true, detail: 'found' });
    steps.push({ rule: 'Name and date of birth match the holder', ok: true });
    result.holderMatches = true;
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
router.post('/v2/criminal-record-certificates/verification', checkHandler('certificateNumber', verify));

module.exports = {
  id: 'criminal-record',
  xroadServiceCode: 'CriminalRecord',
  title: 'Criminal record certificate verification (Registo Criminal)',
  openapi: 'criminal-record.yaml',
  path: '/v2/criminal-record-certificates/verification',
  summary: 'Is this certificate genuine, still valid, and does it belong to this person?',
  numberField: 'certificateNumber',
  records: CERTIFICATES.size,
  samples,
  router,
  validate: verify,
};
