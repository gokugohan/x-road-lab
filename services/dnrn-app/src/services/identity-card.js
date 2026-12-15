'use strict';
// X-Road service IdentityCard: validity of an identity card (Bilhete de Identidade).
//
// The response shape is the same as the earlier Python mock, so the
// IdentityCard service already published on ss-moj keeps working.

const express = require('express');
const { ISSUER, checkHandler, holderMatches, loadDataset, luhnOk, nowIso, today, transactionId } = require('../lib/documents');

const { records: CARDS, samples } = loadDataset('identity-cards.json', 'cardNumber');

const STATUS_TEXT = {
  VALID: 'The identity card is valid.',
  EXPIRED: 'The identity card has expired.',
  CANCELLED: 'The identity card has been canceled.',
  HOLDER_MISMATCH: 'The name or date of birth does not match the holder of this document.',
  NOT_FOUND: 'No identity card with this number exists in the register.',
  INVALID_NUMBER: 'The number is not a valid identity card number (format or check digit).',
};

// steps (optional) receives each rule the register applied, for the live view.
function validate(cardNumber, holder, steps = []) {
  const result = {
    cardNumber,
    documentType: 'BILHETE_DE_IDENTIDADE',
    valid: false,
    status: null,
    statusDescription: null,
    holderMatches: null, // null: not checked
    expiryDate: null,
    issuer: ISSUER,
    checkedAt: nowIso(),
    transactionId: transactionId(),
  };
  let status;
  const card = CARDS.get(cardNumber);
  const formatOk = /^\d{10}$/.test(cardNumber);
  const checkDigitOk = formatOk && luhnOk(cardNumber);
  steps.push({ rule: 'Format: 10 digits', ok: formatOk });
  if (formatOk) steps.push({ rule: 'Check digit (Luhn)', ok: checkDigitOk });
  if (!checkDigitOk) {
    status = 'INVALID_NUMBER';
  } else if (!card) {
    steps.push({ rule: 'Look up in the identity card register', ok: false, detail: 'not found' });
    status = 'NOT_FOUND';
  } else if (!holderMatches(card, holder)) {
    steps.push({ rule: 'Look up in the identity card register', ok: true, detail: 'found' });
    steps.push({ rule: 'Name and date of birth match the holder', ok: false });
    status = 'HOLDER_MISMATCH';
    result.holderMatches = false;
  } else {
    steps.push({ rule: 'Look up in the identity card register', ok: true, detail: 'found' });
    steps.push({ rule: 'Name and date of birth match the holder', ok: true });
    result.holderMatches = true;
    result.expiryDate = card.expiryDate;
    steps.push({ rule: 'Not canceled', ok: !card.cancelled, detail: card.reason });
    if (card.cancelled) {
      status = 'CANCELLED';
      result.reason = card.reason || null;
    } else {
      const notExpired = card.expiryDate >= today();
      steps.push({ rule: 'Not expired', ok: notExpired, detail: 'expires ' + card.expiryDate });
      status = notExpired ? 'VALID' : 'EXPIRED';
      result.valid = notExpired;
    }
  }
  result.status = status;
  result.statusDescription = STATUS_TEXT[status];
  return result;
}

const router = express.Router();
router.post('/v2/identity-cards/validity', checkHandler('cardNumber', validate));

module.exports = {
  id: 'identity-card',
  xroadServiceCode: 'IdentityCard',
  title: 'Identity card validation (Bilhete de Identidade)',
  openapi: 'identity-card.yaml',
  path: '/v2/identity-cards/validity',
  summary: 'Is this identity card valid, and does it belong to this person?',
  numberField: 'cardNumber',
  records: CARDS.size,
  samples,
  router,
  validate,
};
