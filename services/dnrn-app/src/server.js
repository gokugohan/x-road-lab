'use strict';
// DNRN app (fictional data): the service provider information system of the workshop.
//
// Two listeners, on purpose:
//   :8080  REST API for X-Road. Only ss-moj calls it, at http://dnrn-app:8080/api.
//          Not published on the host, so other systems must go through X-Road.
//   :8081  Landing page for people: the services DNRN offers, their test
//          data and the X-Road requests the API received. Published on the
//          host at http://localhost:8200, with a live view of incoming
//          requests (GET /ui/events). It never answers document queries.

const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const services = require('./services');

const API_PORT = Number(process.env.API_PORT || 8080);
const UI_PORT = Number(process.env.UI_PORT || 8081);
const PROVIDER = process.env.XROAD_PROVIDER || 'TEST:GOV:1234:DNRN';
const API_BASE = process.env.API_BASE_URL || 'http://dnrn-app:8080';
// How a consumer reaches the services from the host: through its own
// Security Server (ss-mtc, port 2080 on the host), naming itself in a header.
const XROAD_BASE = process.env.XROAD_CONSUMER_BASE_URL || 'http://localhost:2080/r1/TEST/GOV/1234/DNRN';
const XROAD_CLIENT = process.env.XROAD_DEMO_CLIENT || 'TEST/GOV/4321/DNTT';
const OPENAPI_DIR = path.join(__dirname, '..', 'openapi');
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const STARTED_AT = new Date().toISOString();

// --- Request log: the last requests the API received ----------------------
const RECENT = [];
const MAX_RECENT = 50;
const counters = Object.fromEntries(services.map((s) => [s.id, { total: 0, viaXRoad: 0 }]));

function serviceForPath(urlPath) {
  return services.find((s) => urlPath === '/api' + s.path) || null;
}

// A request body that gets the answer VALID, from the test data.
const exampleBody = (s) => ({ [s.numberField]: s.samples[0].number, holder: s.samples[0].holder });

// Browsers watching the landing page (Server-Sent Events, GET /ui/events).
const WATCHERS = new Set();

function broadcast(entry) {
  const data = `event: request\ndata: ${JSON.stringify(entry)}\n\n`;
  for (const res of WATCHERS) res.write(data);
}

// Records every API request: when it arrived, the X-Road headers ss-moj
// added, the rules the register applied and the answer it returned. Names and
// dates of birth are masked (see lib/documents.js).
function recordRequests(req, res, next) {
  const receivedAt = new Date();
  const started = process.hrtime.bigint();
  res.on('finish', () => {
    const headers = {};
    for (const [k, v] of Object.entries(req.headers)) {
      if (k.startsWith('x-road-') || ['host', 'user-agent', 'accept', 'content-type', 'content-length', 'x-dntt-sent-at'].includes(k)) headers[k] = v;
    }
    const urlPath = req.originalUrl.split('?')[0];
    // X-DNTT-Sent-At: epoch ms from the DNTT app, or seconds with a decimal
    // point from the portal (nginx $msec).
    const sentRaw = Number(headers['x-dntt-sent-at']);
    const sentAt = sentRaw > 0 ? (sentRaw < 1e11 ? Math.round(sentRaw * 1000) : sentRaw) : null;
    const service = serviceForPath(urlPath);
    const viaXRoad = 'x-road-id' in headers;
    if (service) {
      counters[service.id].total += 1;
      if (viaXRoad) counters[service.id].viaXRoad += 1;
    }
    const entry = {
      id: (res.locals.transactionId || 'REQ-' + receivedAt.getTime()),
      receivedAt: receivedAt.toISOString(),
      durationMs: Number(process.hrtime.bigint() - started) / 1e6,
      method: req.method,
      path: urlPath,
      httpVersion: req.httpVersion,
      service: service ? service.xroadServiceCode : null,
      client: headers['x-road-client'] || null,
      status: res.statusCode,
      viaXRoad,
      // Time from the DNTT app to here, when the DNTT app said when it sent the request.
      deliveryMs: sentAt ? receivedAt.getTime() - sentAt : null,
      transactionId: res.locals.transactionId || null,
      headers,
      request: res.locals.request || null,
      steps: res.locals.steps || [],
      response: res.locals.result || null,
    };
    RECENT.unshift(entry);
    RECENT.length = Math.min(RECENT.length, MAX_RECENT);
    broadcast(entry);
  });
  next();
}

function readOpenapi(file) {
  // Only the files in openapi/, never a path given by the caller.
  const known = fs.readdirSync(OPENAPI_DIR).filter((f) => f.endsWith('.yaml'));
  return known.includes(file) ? fs.readFileSync(path.join(OPENAPI_DIR, file), 'utf8') : null;
}

function sendOpenapi(res, file) {
  const text = readOpenapi(file);
  if (!text) return res.status(404).json({ error: 'NOT_FOUND', message: 'Unknown OpenAPI file' });
  res.type('application/yaml; charset=utf-8').send(text);
}

function catalog() {
  return services.map((s) => ({
    id: s.id,
    xroadServiceCode: s.xroadServiceCode,
    title: s.title,
    xroadServiceId: `${PROVIDER}:${s.xroadServiceCode}`,
    serviceUrl: `${API_BASE}/api`,
    openapiUrl: `${API_BASE}/openapi/${s.openapi}`,
    exampleBody: exampleBody(s),
    records: s.records,
    requests: counters[s.id],
  }));
}

// The endpoint list served at GET /api/v1/ on both listeners.
function endpointIndex() {
  return {
    app: 'DNRN Register',
    provider: PROVIDER,
    baseUrl: `${API_BASE}/api`,
    access: 'Only through X-Road. Call the X-Road URL with the header X-Road-Client.',
    xroadBaseUrl: `${XROAD_BASE}/{serviceCode}`,
    xroadClientHeader: `X-Road-Client: ${XROAD_CLIENT}`,
    endpoints: services.map((s) => ({
      serviceCode: s.xroadServiceCode,
      method: 'POST',
      path: '/api' + s.path,
      summary: s.summary,
      xroadUrl: XROAD_BASE + '/' + s.xroadServiceCode + s.path,
      exampleBody: exampleBody(s),
      openapi: `${API_BASE}/openapi/${s.openapi}`,
    })),
    other: [
      { method: 'GET', path: '/api/v1/', summary: 'List the API endpoints (this list).' },
      { method: 'GET', path: '/openapi/{file}', summary: 'OpenAPI description of a service, read by ss-moj.' },
      { method: 'GET', path: '/health', summary: 'Liveness check.' },
    ],
  };
}

// --- API listener (:8080), reached by ss-moj ------------------------------
const api = express();
api.disable('x-powered-by');
api.set('json spaces', 2);
api.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

api.use('/api', recordRequests);
api.use('/api', express.json({ limit: '4kb' }));
for (const s of services) api.use('/api', s.router);
api.get('/api/v1', (req, res) => res.json(endpointIndex()));

// OpenAPI descriptions that ss-moj reads when a service is added.
// /openapi.yaml is kept for the IdentityCard service published earlier.
api.get('/openapi.yaml', (req, res) => sendOpenapi(res, 'identity-card.yaml'));
api.get('/openapi/:file', (req, res) => sendOpenapi(res, req.params.file));

api.get('/health', (req, res) => res.json({
  status: 'UP',
  services: services.map((s) => ({ code: s.xroadServiceCode, records: s.records })),
}));
// Used by the workshop portal demo to show the headers ss-moj added.
api.get('/debug/requests', (req, res) => res.json({ requests: RECENT.slice(0, 25) }));

api.use((req, res) => res.status(404).json({ error: 'NOT_FOUND', message: 'Unknown path ' + req.path }));
api.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  if (err.status >= 400 && err.status < 500) {
    return res.status(err.status).json({ error: 'INVALID_REQUEST', message: 'The body must be JSON, 4 KB at most' });
  }
  console.error(err);
  res.status(500).json({ error: 'INTERNAL_ERROR', message: 'Unexpected error in the DNRN register' });
});

// --- Landing page listener (:8081) ----------------------------------------
const ui = express();
ui.disable('x-powered-by');
ui.set('json spaces', 2);
ui.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
ui.use(express.static(PUBLIC_DIR));

ui.get('/api/v1', (req, res) => res.json(endpointIndex()));
ui.get('/ui/overview', (req, res) => {
  res.json({
    provider: PROVIDER,
    startedAt: STARTED_AT,
    services: catalog().map((c) => {
      const s = services.find((x) => x.id === c.id);
      // Expected answers for the test numbers, computed with the service's own logic.
      const samples = s.samples.map(({ number, holder }) => {
        const r = s.validate(number, holder);
        return { number, holder, status: r.status, valid: r.valid, detail: r.reason || r.contentDescription || null };
      });
      return { ...c, samples };
    }),
  });
});
ui.get('/ui/requests', (req, res) => res.json({ requests: RECENT }));
// Live feed of incoming requests for the landing page.
ui.get('/ui/events', (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
  res.flushHeaders();
  res.write('retry: 3000\n\n');
  WATCHERS.add(res);
  const ping = setInterval(() => res.write(': ping\n\n'), 20000);
  req.on('close', () => { clearInterval(ping); WATCHERS.delete(res); });
});
ui.get('/ui/openapi/:file', (req, res) => sendOpenapi(res, req.params.file));

// Source code shown on the API page. Only the files listed here are served.
const APP_DIR = path.join(__dirname, '..');
const SOURCES = [
  { file: 'src/services/identity-card.js', summary: 'IdentityCard service: route and rules' },
  { file: 'src/services/passport.js', summary: 'Passport service: route and rules' },
  { file: 'src/services/criminal-record.js', summary: 'CriminalRecord service: route and rules' },
  { file: 'src/lib/documents.js', summary: 'Shared helpers: test data, check digit' },
  { file: 'src/server.js', summary: 'Express server: API listener, request log, landing page' },
  { file: 'openapi/identity-card.yaml', summary: 'OpenAPI description read by ss-moj' },
  { file: 'openapi/passport.yaml', summary: 'OpenAPI description read by ss-moj' },
  { file: 'openapi/criminal-record.yaml', summary: 'OpenAPI description read by ss-moj' },
];
ui.get('/ui/source', (req, res) => res.json({ files: SOURCES }));
ui.get('/ui/source/:index', (req, res) => {
  const src = SOURCES[Number(req.params.index)];
  if (!src) return res.status(404).json({ error: 'NOT_FOUND' });
  res.type('text/plain; charset=utf-8').send(fs.readFileSync(path.join(APP_DIR, src.file), 'utf8'));
});
ui.use((req, res) => res.status(404).json({ error: 'NOT_FOUND' }));

api.listen(API_PORT, '0.0.0.0', () => {
  console.log(`DNRN register API on :${API_PORT} (${services.map((s) => s.xroadServiceCode).join(', ')})`);
});
ui.listen(UI_PORT, '0.0.0.0', () => console.log(`DNRN landing page on :${UI_PORT}`));
