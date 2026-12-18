'use strict';
// Security Server log: the operational records of DNRN's own Security Server
// (ss-moj), read through X-Road itself with the metaservice
// getSecurityServerOperationalData. DNRN sends the query as its subsystem, so
// X-Road returns only the exchanges DNRN took part in. ss-moj must accept
// HTTP from DNRN (Clients > DNRN > Internal servers > Connection type: HTTP).

const crypto = require('node:crypto');
const zlib = require('node:zlib');

const SECURITY_SERVER = process.env.XROAD_SECURITY_SERVER || 'http://ss-moj:8080';
const CLIENT = process.env.XROAD_OPMON_CLIENT || 'TEST/GOV/1234/DNRN';
// The Security Server: its owner's member code and its server code.
const SERVER_OWNER = process.env.XROAD_SERVER_OWNER || '1234';
const SERVER_CODE = process.env.XROAD_SERVER_CODE || 'ss-moj';
const DEFAULT_MINUTES = 60;
const MAX_RECORDS = 200;
// Reading the log is itself an exchange: leave those records out.
const OWN_QUERIES = new Set(['getSecurityServerOperationalData', 'getSecurityServerHealthData']);
const GZIP = Buffer.from([0x1f, 0x8b, 0x08]);

function envelope(from, to) {
  const [instance, memberClass, memberCode, subsystem] = CLIENT.split('/');
  const idp = `<id:xRoadInstance>${instance}</id:xRoadInstance><id:memberClass>${memberClass}</id:memberClass>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<SOAP-ENV:Envelope xmlns:SOAP-ENV="http://schemas.xmlsoap.org/soap/envelope/" xmlns:id="http://x-road.eu/xsd/identifiers" xmlns:xrd="http://x-road.eu/xsd/xroad.xsd" xmlns:om="http://x-road.eu/xsd/op-monitoring.xsd">
<SOAP-ENV:Header>
<xrd:client id:objectType="SUBSYSTEM">${idp}<id:memberCode>${memberCode}</id:memberCode><id:subsystemCode>${subsystem}</id:subsystemCode></xrd:client>
<xrd:service id:objectType="SERVICE">${idp}<id:memberCode>${SERVER_OWNER}</id:memberCode><id:serviceCode>getSecurityServerOperationalData</id:serviceCode></xrd:service>
<xrd:securityServer id:objectType="SERVER">${idp}<id:memberCode>${SERVER_OWNER}</id:memberCode><id:serverCode>${SERVER_CODE}</id:serverCode></xrd:securityServer>
<xrd:id>${crypto.randomUUID()}</xrd:id><xrd:userId>dnrn-app</xrd:userId><xrd:protocolVersion>4.0</xrd:protocolVersion>
</SOAP-ENV:Header>
<SOAP-ENV:Body><om:getSecurityServerOperationalData><om:searchCriteria><om:recordsFrom>${from}</om:recordsFrom><om:recordsTo>${to}</om:recordsTo></om:searchCriteria></om:getSecurityServerOperationalData></SOAP-ENV:Body>
</SOAP-ENV:Envelope>`;
}

// The answer is multipart: a SOAP part, then the records as gzipped JSON.
// A refusal is a SOAP fault without records.
function parseAnswer(body, contentType, status) {
  const start = body.indexOf(GZIP);
  if (start < 0) {
    const fault = /<faultstring>([^<]*)/.exec(body.toString('utf8'));
    throw new Error(fault ? fault[1] : `HTTP ${status}, no records`);
  }
  const boundary = /boundary="?([^";]+)/.exec(contentType || '');
  let end = boundary ? body.lastIndexOf(Buffer.from('\r\n--' + boundary[1])) : -1;
  if (end <= start) end = body.length;
  return JSON.parse(zlib.gunzipSync(body.subarray(start, end)).toString('utf8')).records || [];
}

// Newest first, without the log queries themselves and without empty fields.
function tidy(records) {
  return records
    .filter((r) => !OWN_QUERIES.has(r.serviceCode))
    .sort((a, b) => (b.requestInTs || 0) - (a.requestInTs || 0))
    .slice(0, MAX_RECORDS)
    .map((r) => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== null && v !== '')));
}

async function recent(minutes = DEFAULT_MINUTES) {
  const to = Math.floor(Date.now() / 1000);
  const data = { server: SERVER_CODE, client: CLIENT, minutes, records: [] };
  try {
    const resp = await fetch(SECURITY_SERVER, {
      method: 'POST',
      headers: { 'Content-Type': 'text/xml; charset=utf-8' },
      body: envelope(to - minutes * 60, to),
      signal: AbortSignal.timeout(15000),
    });
    const body = Buffer.from(await resp.arrayBuffer());
    data.records = tidy(parseAnswer(body, resp.headers.get('content-type'), resp.status));
  } catch (err) {
    let msg = String(err.message || err).slice(0, 300);
    if (/specifies HTTPS/.test(msg)) {
      msg += '. In the ss-moj user interface, open Clients > DNRN > Internal servers and set the connection type to HTTP.';
    }
    data.error = `${SERVER_CODE} did not return its records: ${msg}`;
  }
  return data;
}

module.exports = { recent, parseAnswer, tidy, DEFAULT_MINUTES };
