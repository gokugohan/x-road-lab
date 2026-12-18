'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const { parseAnswer, tidy } = require('../src/lib/opmon');

// An answer of getSecurityServerOperationalData: SOAP part, then gzipped JSON.
function answer(records) {
  const soap = Buffer.from('--b1\r\nContent-Type: text/xml\r\n\r\n<SOAP-ENV:Envelope/>\r\n--b1\r\nContent-Type: application/octet-stream\r\n\r\n');
  return Buffer.concat([soap, zlib.gzipSync(JSON.stringify({ records })), Buffer.from('\r\n--b1--\r\n')]);
}

test('reads the gzipped records of a multipart answer', () => {
  const recs = parseAnswer(answer([{ messageId: 'a' }]), 'multipart/related; boundary="b1"; type="text/xml"', 200);
  assert.deepEqual(recs, [{ messageId: 'a' }]);
});

test('a SOAP fault becomes the error message', () => {
  const fault = Buffer.from('<SOAP-ENV:Fault><faultstring>Client specifies HTTPS but did not supply TLS certificate</faultstring></SOAP-ENV:Fault>');
  assert.throws(() => parseAnswer(fault, 'text/xml', 200), /specifies HTTPS/);
});

test('newest first, without the log queries and empty fields', () => {
  const out = tidy([
    { messageId: 'old', serviceCode: 'IdentityCard', requestInTs: 1, faultCode: null },
    { messageId: 'self', serviceCode: 'getSecurityServerOperationalData', requestInTs: 3 },
    { messageId: 'new', serviceCode: 'Passport', requestInTs: 2, restPath: '' },
  ]);
  assert.deepEqual(out, [
    { messageId: 'new', serviceCode: 'Passport', requestInTs: 2 },
    { messageId: 'old', serviceCode: 'IdentityCard', requestInTs: 1 },
  ]);
});
