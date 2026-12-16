const test = require('node:test');
const assert = require('node:assert/strict');
const { proxyGenerate } = require('../api/_lib/provider');

function responseMock() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    status(code) { this.statusCode = code; return this; },
    setHeader(name, value) { this.headers[name] = value; return this; },
    send(value) { this.body = JSON.parse(value); return this; }
  };
}

function request(body, method = 'POST') {
  return { method, body };
}

const original = {
  url: process.env.ACESTEP_API_URL,
  key: process.env.ACESTEP_API_KEY,
  fetch: global.fetch,
  nodeEnv: process.env.NODE_ENV
};

test.afterEach(() => {
  if (original.url === undefined) delete process.env.ACESTEP_API_URL; else process.env.ACESTEP_API_URL = original.url;
  if (original.key === undefined) delete process.env.ACESTEP_API_KEY; else process.env.ACESTEP_API_KEY = original.key;
  if (original.nodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = original.nodeEnv;
  global.fetch = original.fetch;
});

test('returns clear 503 when no music provider is configured', async () => {
  delete process.env.ACESTEP_API_URL;
  const res = responseMock();
  await proxyGenerate(request({ prompt: 'test' }), res, 'music');
  assert.equal(res.statusCode, 503);
  assert.match(res.body.error, /chưa được cấu hình/i);
});

test('rejects empty prompt before contacting provider', async () => {
  process.env.ACESTEP_API_URL = 'https://provider.example/generate';
  const res = responseMock();
  await proxyGenerate(request({ prompt: '   ' }), res, 'music');
  assert.equal(res.statusCode, 400);
  assert.match(res.body.error, /prompt/i);
});

test('normalizes an immediate ACE-Step audio_url response', async () => {
  process.env.ACESTEP_API_URL = 'https://provider.example/generate';
  global.fetch = async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ audio_url: 'https://cdn.example/song.mp3' }) });
  const res = responseMock();
  await proxyGenerate(request({ prompt: 'test song' }), res, 'music');
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.url, 'https://cdn.example/song.mp3');
  assert.equal(res.body.status, 'completed');
});

test('normalizes an asynchronous task response', async () => {
  process.env.ACESTEP_API_URL = 'https://provider.example/generate';
  global.fetch = async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ task_id: 'task-123', status: 'queued' }) });
  const res = responseMock();
  await proxyGenerate(request({ prompt: 'test song' }), res, 'music');
  assert.equal(res.statusCode, 202);
  assert.equal(res.body.job_id, 'task-123');
});

test('does not expose raw provider payload on incompatible response', async () => {
  process.env.ACESTEP_API_URL = 'https://provider.example/generate';
  global.fetch = async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ internal_token: 'do-not-leak', debug: 'private' }) });
  const res = responseMock();
  await proxyGenerate(request({ prompt: 'test song' }), res, 'music');
  assert.equal(res.statusCode, 502);
  assert.equal('provider_response' in res.body, false);
  assert.equal(JSON.stringify(res.body).includes('do-not-leak'), false);
});
