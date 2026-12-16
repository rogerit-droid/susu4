const test = require('node:test');
const assert = require('node:assert/strict');
const { proxyGenerate, DEFAULT_ACESTEP_API_URL } = require('../api/_lib/provider');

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
function request(body, method = 'POST') { return { method, body }; }

const original = {
  url: process.env.ACESTEP_API_URL,
  key: process.env.ACESTEP_API_KEY,
  hfToken: process.env.HF_TOKEN,
  allowPublicSpace: process.env.ACESTEP_ALLOW_PUBLIC_SPACE,
  nodeEnv: process.env.NODE_ENV,
  fetch: global.fetch
};
test.afterEach(() => {
  if (original.url === undefined) delete process.env.ACESTEP_API_URL; else process.env.ACESTEP_API_URL = original.url;
  if (original.key === undefined) delete process.env.ACESTEP_API_KEY; else process.env.ACESTEP_API_KEY = original.key;
  if (original.hfToken === undefined) delete process.env.HF_TOKEN; else process.env.HF_TOKEN = original.hfToken;
  if (original.allowPublicSpace === undefined) delete process.env.ACESTEP_ALLOW_PUBLIC_SPACE; else process.env.ACESTEP_ALLOW_PUBLIC_SPACE = original.allowPublicSpace;
  if (original.nodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = original.nodeEnv;
  global.fetch = original.fetch;
});

test('uses the public ACE-Step Space only with explicit test opt-in', async () => {
  delete process.env.ACESTEP_API_URL;
  delete process.env.ACESTEP_API_KEY;
  process.env.ACESTEP_ALLOW_PUBLIC_SPACE = 'true';
  let calledUrl = '', sentBody = null;
  global.fetch = async (url, options) => {
    calledUrl = String(url);
    sentBody = JSON.parse(options.body);
    return { ok: true, status: 200, text: async () => JSON.stringify({ job_id: 'public-space-job', status: 'queued' }) };
  };
  const res = responseMock();
  await proxyGenerate(request({ prompt: 'Vietnamese pop ballad', lyrics: 'Mưa rơi trên phố', duration: 20, style: 'piano pop' }), res, 'music');
  assert.equal(calledUrl, DEFAULT_ACESTEP_API_URL);
  assert.equal(sentBody.caption, 'Vietnamese pop ballad, piano pop');
  assert.equal(sentBody.lyrics, 'Mưa rơi trên phố');
  assert.equal(sentBody.audio_duration, 20);
  assert.equal(sentBody.vocal_language, 'vi');
  assert.equal(sentBody.audio_format, 'mp3');
  assert.equal(sentBody.thinking, false);
  assert.equal(sentBody.use_format, false);
  assert.equal(sentBody.instrumental, false);
  assert.equal(res.statusCode, 202);
  assert.equal(res.body.job_id, 'public-space-job');
});


test('keeps the public ACE-Step Space disabled when the explicit test flag is absent', async () => {
  delete process.env.ACESTEP_API_URL;
  delete process.env.ACESTEP_ALLOW_PUBLIC_SPACE;
  const res = responseMock();
  await proxyGenerate(request({ prompt: 'Vietnamese pop ballad' }), res, 'music');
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
