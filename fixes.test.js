const test = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const { analyze } = require('./public/audit');

const find = (message, title) => analyze(message).find(item => item.title === title);

test('excluded features are not confirmed', () => {
  assert.strictEqual(find('We do not want a blog.', 'Core deliverable').status, 'Missing');
  assert.strictEqual(find('I need a website. No need for UPI.', 'Payment method').status, 'Out of scope');
  assert.strictEqual(find('I need a website but do not want a mobile app.', 'Target platform').status, 'Confirmed');
});
test('budget followed by a comma is read', () => {
  assert.strictEqual(find('budget 20000, delivery in 10 days', 'Budget').quote, 'budget 20000');
});
test('server, sessions, client view, deletion and login limit', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'br-'));
  const port = 4600 + Math.floor(Math.random() * 300);
  const server = spawn(process.execPath, ['server.js'], { cwd: __dirname,
    env: { ...process.env, PORT: String(port), BRIEFREADY_DB: path.join(dir, 'db.sqlite') } });
  t.after(() => server.kill());
  await new Promise(resolve => server.stdout.once('data', resolve));
  const base = 'http://localhost:' + port;
  const call = async (route, data, cookie) => {
    const res = await fetch(base + route, { method: data ? 'POST' : 'GET', body: data && JSON.stringify(data), headers: cookie ? { cookie } : {} });
    return { status: res.status, cookie: res.headers.get('set-cookie')?.split(';')[0], data: await res.json().catch(() => null) };
  };
  assert.strictEqual((await fetch(base + '//')).status, 400);

  const person = { email: 'a@example.com', password: 'Passw0rd!', fullName: 'A' };
  await call('/api/auth/signup', person);
  const first = (await call('/api/auth/login', person)).cookie;
  const stale = (await call('/api/auth/login', person)).cookie;
  await call('/api/auth/change-email', { newEmail: 'b@example.com', password: person.password }, first);
  const owner = (await call('/api/auth/signup', person)).cookie;
  assert.strictEqual((await call('/api/auth/me', null, stale)).data.authenticated, false);

  const id = 'A'.repeat(48);
  const item = (key, status, published) => ({ id: key, title: key, status, published_to_client: published });
  const bundle = { project: { id, approved_version: 0 }, snapshots: [], changeRequests: [],
    items: [item('secret', 'Unclear', false), item('asked', 'Unclear', true), item('done', 'Confirmed', false)] };
  assert.strictEqual((await call('/api/brief-projects', bundle, owner)).status, 200);
  const view = (await call('/api/brief-projects/' + id)).data.bundle;
  assert.deepStrictEqual(view.items.map(i => i.id), ['asked', 'done']);
  assert.strictEqual((await call('/api/brief-projects', view, owner)).status, 409);

  const snapshot = { version: 1, source: '', items: [] };
  const full = (await call('/api/brief-projects/' + id, null, owner)).data.bundle;
  const saved = (await call('/api/brief-projects', { ...full, snapshots: [snapshot] }, owner)).data.bundle;
  await call('/api/brief-projects', { ...saved, project: { ...saved.project, approved_version: 1 } });
  await call('/api/auth/delete-account', { password: person.password }, owner);
  assert.strictEqual((await call('/api/brief-projects/' + id)).status, 200);

  let status;
  for (let i = 0; i < 11; i++) status = (await call('/api/auth/login', { email: 'x@example.com', password: 'wrong' })).status;
  assert.strictEqual(status, 429);
});
