'use strict';
// X-Road service Passport: validity of a Timor-Leste passport.
//
// Passport numbers in this mock are one letter followed by 7 digits,
// for example P1000017. There is no check digit.

const express = require('express');
const { ISSUER, checkHandler, holderMatches, loadDataset, nowIso, today, transactionId } = require('../lib/documents');

const { records: PASSPORTS, samples } = loadDataset('passports.json', 'passportNumber');

const STATUS_TEXT = {
  VALID: 'The passport is valid.',
  EXPIRED: 'The passport has expired.',
  CANCELLED: 'The passport has been canceled.',
  HOLDER_MISMATCH: 'The name or date of birth does not match the holder of this document.',
  NOT_FOUND: 'No passport with this number exists in the register.',
  INVALID_NUMBER: 'The number is not a valid passport number (one letter and 7 digits).',
};

function validate(rawNumber, holder, steps = []) {
  const passportNumber = rawNumber.toUpperCase();
  const result = {
    passportNumber,
    documentType: 'PASSAPORTE',
    valid: false,
    status: null,
    statusDescription: null,
    holderMatches: null, // null: not checked
    passportType: null,
    expiryDate: null,
    issuer: ISSUER,
    checkedAt: nowIso(),
    transactionId: transactionId(),
  };
  let status;
  const passport = PASSPORTS.get(passportNumber);
  const formatOk = /^[A-Z]\d{7}$/.test(passportNumber);
  steps.push({ rule: 'Format: one letter and 7 digits', ok: formatOk });
  if (!formatOk) {
    status = 'INVALID_NUMBER';
  } else if (!passport) {
    steps.push({ rule: 'Look up in the passport register', ok: false, detail: 'not found' });
    status = 'NOT_FOUND';
  } else if (!holderMatches(passport, holder)) {
    steps.push({ rule: 'Look up in the passport register', ok: true, detail: 'found' });
    steps.push({ rule: 'Name and date of birth match the holder', ok: false });
    status = 'HOLDER_MISMATCH';
    result.holderMatches = false;
  } else {
    steps.push({ rule: 'Look up in the passport register', ok: true, detail: 'found' });
    steps.push({ rule: 'Name and date of birth match the holder', ok: true });
    result.holderMatches = true;
    result.passportType = passport.passportType;
    result.expiryDate = passport.expiryDate;
    steps.push({ rule: 'Not canceled', ok: !passport.cancelled, detail: passport.reason });
    if (passport.cancelled) {
      status = 'CANCELLED';
      result.reason = passport.reason || null;
    } else {
      const notExpired = passport.expiryDate >= today();
      steps.push({ rule: 'Not expired', ok: notExpired, detail: 'expires ' + passport.expiryDate });
      status = notExpired ? 'VALID' : 'EXPIRED';
      result.valid = notExpired;
    }
  }
  result.status = status;
  result.statusDescription = STATUS_TEXT[status];
  return result;
}

const router = express.Router();
router.post('/v2/passports/validity', checkHandler('passportNumber', validate));

module.exports = {
  id: 'passport',
  xroadServiceCode: 'Passport',
  title: 'Passport validation (Passaporte)',
  openapi: 'passport.yaml',
  path: '/v2/passports/validity',
  summary: 'Is this passport valid, and does it belong to this person?',
  numberField: 'passportNumber',
  records: PASSPORTS.size,
  samples,
  router,
  validate,
};
