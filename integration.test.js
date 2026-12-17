const assert = require('node:assert/strict');
const { test } = require('node:test');
const { randomBytes } = require('node:crypto');
const { createServer } = require('node:http');
process.env.BRIEFREADY_DB = ':memory:';
const handler = require('./api/handler');

test('audit, private session, client feedback, immutable versions and stale writes', async t => {
  const server = createServer(handler);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const origin = 'http://127.0.0.1:' + server.address().port;
  async function request(path, body, cookie, headers = {}) {
    const response = await fetch(origin + '/api/' + path, {
      method: body ? 'POST' : 'GET',
      headers: { ...(body && { 'Content-Type': 'application/json' }), ...(cookie && { Cookie: cookie }), ...headers },
      body: body && JSON.stringify(body)
    });
    return { code: response.status, ...(await response.json()), cookie: response.headers.get('set-cookie')?.split(';')[0] };
  }

  const analysis = await request('analyze', { message: 'Build a website. Deliver Monday. Deliver Friday.' });
  assert.equal(analysis.code, 200);
  const conflict = analysis.items.find(item => item.contradiction);
  assert.deepEqual(conflict.quotes, ['Monday', 'Friday']);
  assert.equal((await request('analyze', { message: ' ' })).code, 400);
  assert.equal((await request('analyze', { message: 'test' }, null, { Origin: 'https://unrelated.example' })).code, 403);

  const signup = await request('auth/signup', { email: 'test@example.com', fullName: 'Test', password: 'Test-Pass9', role: 'freelancer' });
  assert.equal(signup.code, 200);
  assert.equal((await request('auth/me', null, signup.cookie)).user.email, 'test@example.com');
  assert.equal((await request('auth/me')).authenticated, false);

  const clientAccount = await request('auth/signup', { email: 'client@example.com', fullName: 'Client', password: 'Test-Pass9', role: 'client' });
  assert.equal(clientAccount.user.role, 'client');
  assert.equal((await request('auth/login', { email: 'client@example.com', password: 'incorrect' })).code, 401);
  const login = await request('auth/login', { email: 'client@example.com', password: 'Test-Pass9' });
  assert.equal(login.user.role, 'client');
  assert.equal((await request('auth/me', null, login.cookie)).authenticated, true);
  assert.equal((await request('auth/logout', {}, login.cookie)).code, 200);
  assert.equal((await request('auth/me', null, login.cookie)).authenticated, false);

  const id = randomBytes(24).toString('hex').toUpperCase();
  const draft = { project: { id, title: 'Demo', message: 'Build a website. Deliver Monday. Deliver Friday.', approved_version: 0 },
    items: analysis.items, snapshots: [], changeRequests: [], activity: [], versions: [], attachments: [] };
  assert.equal((await request('brief-projects', draft)).code, 401);
  const saved = await request('brief-projects', draft, signup.cookie);
  assert.equal(saved.code, 200);
  assert.equal((await request('brief-projects', null, signup.cookie)).bundle.project.id, id);
  const client = await request('brief-projects/' + id);
  assert.equal(client.code, 200);
  client.bundle.items.find(item => item.id === conflict.id).client_answer = 'Friday is the final date.';
  client.bundle.changeRequests.push({ id: 'test-change', addition: 'Add order tracking', reason: 'Customers need status', by: 'client', status: 'Pending' });
  const feedback = await request('brief-projects', client.bundle);
  assert.equal(feedback.bundle.changeRequests.length, 1);
  assert.equal((await request('brief-projects', client.bundle)).code, 409);

  const next = (await request('brief-projects/' + id, null, signup.cookie)).bundle;
  next.snapshots = [{ version: 1, title: next.project.title, source: next.project.message, items: structuredClone(next.items) }];
  const published = await request('brief-projects', next, signup.cookie);
  assert.equal(published.bundle.snapshots.length, 1);
  assert.ok(Number.isFinite(Date.parse(published.bundle.snapshots[0].at)));
  published.bundle.project.approved_version = 1;
  const approved = await request('brief-projects', published.bundle);
  assert.equal(approved.bundle.project.approved_version, 1);
  approved.bundle = (await request('brief-projects/' + id, null, signup.cookie)).bundle;
  approved.bundle.snapshots[0].title = 'Rewrite attempt';
  approved.bundle.project.title = 'A new draft';
  const edited = await request('brief-projects', approved.bundle, signup.cookie);
  assert.equal(edited.bundle.snapshots[0].title, 'Demo');
  assert.equal(edited.bundle.project.approved_version, 1);
});
