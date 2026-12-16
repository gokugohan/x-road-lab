'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const YAML = require('yaml');

// The institution is chosen when the server is loaded, so each one gets its own copy.
function load(id) {
  process.env.INSTITUTION = id;
  for (const k of Object.keys(require.cache)) if (k.includes(path.sep + 'src' + path.sep)) delete require.cache[k];
  return { ...require('../src/server'), institution: require('../src/institutions/' + id) };
}

for (const id of ['serve', 'tax']) {
  test(`${id}: answers what its OpenAPI description says`, async () => {
    const { createApi, institution: { service } } = load(id);
    const spec = YAML.parse(fs.readFileSync(path.join(__dirname, '..', 'openapi', service.openapi), 'utf8'));
    const op = spec.paths[service.path].post;
    const media = op.responses['200'].content['application/json'];
    const schema = spec.components.schemas[media.schema.$ref.split('/').pop()];
    const check = (body, where) => {
      for (const f of schema.required) assert.ok(f in body, `${where}: ${f} is missing`);
      for (const [k, v] of Object.entries(body)) {
        const p = schema.properties[k];
        assert.ok(p, `${where}: ${k} is not described`);
        assert.equal(typeof v, p.type, `${where}: ${k}`);
        if (p.enum) assert.ok(p.enum.includes(v), `${where}: ${v}`);
      }
    };
    const server = createApi().listen(0);
    const post = (body, headers = { 'X-Road-UserId': 'TL-officer-17' }) => fetch(`http://127.0.0.1:${server.address().port}/api${service.path}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Road-Id': 'msg-1', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body),
    });
    try {
      for (const e of Object.values(media.examples)) check(e.value, e.summary);
      for (const s of service.samples) {
        const r = await post(s.request);
        assert.equal(r.status, 200);
        check(await r.json(), JSON.stringify(s.request));
      }
      const example = op.requestBody.content['application/json'].example;
      const [first] = Object.values(media.examples);
      assert.equal((await (await post(example)).json()).status, first.value.status);

      for (const r of [await post({}), await post('{'), await post({ ...example, tin: '12' }), await post({ ...example, tin: 1000011 }), await post(example, {})]) {
        assert.equal(r.status, 400);
        assert.match(r.headers.get('content-type'), /^application\/problem\+json/);
        assert.equal((await r.json()).instance, 'msg-1');
      }
    } finally { server.close(); }
  });
}

test('serve: a person who is not a representative is not authorized', () => {
  const { service } = load('serve').institution;
  const ask = (tin, fullName, dateOfBirth) => service.answer({ tin, representative: { fullName, dateOfBirth } });
  assert.equal(ask('1000011', 'MARIA exemplo  da costa', '1990-04-12').representativeAuthorized, true);
  assert.equal(ask('1000011', 'Maria Exemplo da Costa', '1990-04-13').representativeAuthorized, false);
  assert.equal(ask('1000037', 'Maria Exemplo da Costa', '1990-04-12').status, 'SUSPENDED');
  assert.ok(!JSON.stringify(ask('1000011', 'Maria Exemplo da Costa', '1990-04-12')).includes('1990'));
});

test('serve: the list of requests masks the person', () => {
  const { service } = load('serve').institution;
  assert.deepEqual(service.masked({ tin: '1000011', representative: { fullName: 'Maria Exemplo', dateOfBirth: '1990-04-12' } }),
    { tin: '1000011', representative: { fullName: 'M*** E***', dateOfBirth: '****-**-**' } });
});
