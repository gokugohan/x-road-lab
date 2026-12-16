'use strict';
// Registry app: simulates the information system of one institution, chosen
// with INSTITUTION=serve or INSTITUTION=tax. Fictional data, no connection to
// the real institutions.
//
//   :8080  REST API for X-Road. Only the Security Server calls it.
//   :8081  Page for people: requests received, API specification, test data.

const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const YAML = require('yaml');
const { problem, checkRequest } = require('./lib');

const institution = require('./institutions/' + ({ serve: 'serve', tax: 'tax' }[process.env.INSTITUTION || 'serve']));
const { service } = institution;

const API_BASE = process.env.API_BASE_URL || `http://${institution.host}:8080`;
const XROAD_BASE = `${process.env.XROAD_CONSUMER_SERVER || 'http://localhost:2080'}/r1/${institution.subsystem}`;
const XROAD_CLIENT = process.env.XROAD_DEMO_CLIENT || 'TEST/GOV/4321/DNTT';
const ROOT = path.join(__dirname, '..');
const openapi = fs.readFileSync(path.join(ROOT, 'openapi', service.openapi), 'utf8');

// The last requests, for the page. The person is masked.
const recent = [];
const KEPT_HEADERS = ['host', 'user-agent', 'accept', 'content-type', 'content-length'];

function createApi() {
  const api = express();
  api.disable('x-powered-by');
  api.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  api.use('/api', express.json({ limit: '4kb' }));

  api.post('/api' + service.path, (req, res) => {
    const started = process.hrtime.bigint();
    const { problems, value } = checkRequest(service.fields, req);
    const entry = {
      receivedAt: new Date().toISOString(),
      client: req.get('x-road-client') || null,
      userId: req.get('x-road-userid') || null,
      messageId: req.get('x-road-id') || null,
      method: req.method,
      path: req.originalUrl,
      httpVersion: req.httpVersion,
      headers: Object.fromEntries(Object.entries(req.headers).filter(([k]) => k.startsWith('x-road-') || KEPT_HEADERS.includes(k))),
      request: service.masked(value),
      steps: [],
    };
    if (problems.length) {
      Object.assign(entry, { httpStatus: 400, result: problems.join('; ') });
      problem(req, res, institution.id, 400, 'invalid-request', 'Invalid request', problems.join('; '));
    } else {
      const result = service.answer(value);
      Object.assign(entry, { httpStatus: 200, status: result.status, response: result, steps: service.rules(result) });
      res.json(result);
    }
    entry.durationMs = Number(process.hrtime.bigint() - started) / 1e6;
    recent.unshift(entry);
    recent.length = Math.min(recent.length, 50);
  });

  api.get('/openapi/:file', (req, res, next) => (req.params.file === service.openapi
    ? res.type('application/yaml; charset=utf-8').send(openapi) : next()));
  // Access log for the demonstration: DNTT shows it next to the records of the
  // Security Servers. Internal network only, the person is masked.
  api.get('/debug/requests', (req, res) => res.json({ requests: recent }));
  api.get('/health', (req, res) => res.json({ status: 'UP' }));
  api.use((req, res) => problem(req, res, institution.id, 404, 'not-found', 'Not found', 'Unknown path ' + req.path));
  api.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
    if (err.status >= 400 && err.status < 500) {
      return problem(req, res, institution.id, 400, 'invalid-request', 'Invalid request', 'The body must be JSON, 4 KB at most');
    }
    console.error(err);
    return problem(req, res, institution.id, 500, 'internal-error', 'Internal error', `Unexpected error at ${institution.name}`);
  });
  return api;
}

function endpointIndex() {
  return {
    app: `${institution.name} (simulation)`,
    provider: institution.subsystem.replaceAll('/', ':'),
    baseUrl: `${API_BASE}/api`,
    access: 'Only through X-Road. Call the X-Road URL with the header X-Road-Client.',
    xroadBaseUrl: `${XROAD_BASE}/{serviceCode}`,
    xroadClientHeader: `X-Road-Client: ${XROAD_CLIENT}`,
    endpoints: [{
      serviceCode: service.code,
      method: 'POST',
      path: '/api' + service.path,
      summary: service.summary,
      xroadUrl: `${XROAD_BASE}/${service.code}${service.path}`,
      exampleBody: service.samples[0].request,
      openapi: `${API_BASE}/openapi/${service.openapi}`,
      openapiFile: service.openapi,
      getOpenApiUrl: `${XROAD_BASE}/getOpenAPI?serviceCode=${service.code}`,
    }],
  };
}

function createUi() {
  const ui = express();
  ui.disable('x-powered-by');
  ui.set('json spaces', 2);
  ui.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  ui.use(express.static(path.join(ROOT, 'public')));
  ui.use('/assets', express.static(path.join(ROOT, 'shared'))); // from the DNRN app, see Dockerfile
  ui.get('/api/v1', (req, res) => res.json(endpointIndex()));
  ui.get('/ui/institution', (req, res) => res.json({
    mark: institution.mark, name: institution.name, fullName: institution.fullName,
    columns: service.columns,
    samples: service.samples.map((s) => ({ request: s.request, response: service.answer(s.request) })),
  }));
  ui.get('/ui/requests', (req, res) => res.json({ requests: recent }));
  ui.get('/ui/openapi/:file', (req, res, next) => (req.params.file === service.openapi
    ? res.type('application/yaml; charset=utf-8').send(openapi) : next()));
  ui.get('/ui/openapi/:file/json', (req, res, next) => (req.params.file === service.openapi ? res.json(YAML.parse(openapi)) : next()));
  ui.use((req, res) => problem(req, res, institution.id, 404, 'not-found', 'Not found', 'Unknown path ' + req.path));
  return ui;
}

if (require.main === module) {
  createApi().listen(8080, '0.0.0.0', () => console.log(`${institution.name} (simulation): ${service.code} on :8080`));
  createUi().listen(8081, '0.0.0.0', () => console.log('Page on :8081'));
}

module.exports = { createApi, createUi };
