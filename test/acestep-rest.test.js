const test = require('node:test');
const assert = require('node:assert/strict');
const { buildPayload, extractAudioPath, proxyRestGenerate, proxyRestStatus } = require('../api/_lib/acestep-rest');

const SPACE = 'https://ace-music-ace-step-v1-5.hf.space';
function responseMock() {
  return {
    statusCode: 200, headers: {}, body: null,
    status(code) { this.statusCode = code; return this; },
    setHeader(name, value) { this.headers[name] = value; return this; },
    send(value) { this.body = JSON.parse(value); return this; }
  };
}

test('maps studio inputs to documented ACE-Step REST fields', () => {
  const body = buildPayload({
    prompt: 'Vietnamese pop',
    style: 'warm piano',
    lyrics: 'Xin chào',
    duration: 75,
    vocal: 'female',
    vocal_language: 'vi'
  }, 'acestep-v15-turbo');
  assert.equal(body.caption, 'Vietnamese pop, warm piano, female lead vocal');
  assert.equal(body.lyrics, 'Xin chào');
  assert.equal(body.audio_duration, 75);
  assert.equal(body.audio_format, 'mp3');
  assert.equal(body.thinking, true);
  assert.equal(body.model, 'acestep-v15-turbo');
});

test('accepts only same-Space ACE-Step audio result paths', () => {
  const result = { result: { first_audio_path: '/v1/audio?path=%2Ftmp%2Ftrack.mp3' } };
  assert.equal(extractAudioPath(result, SPACE), SPACE + '/v1/audio?path=%2Ftmp%2Ftrack.mp3');
  assert.equal(extractAudioPath({ result: { first_audio_path: 'https://evil.example/track.mp3' } }, SPACE), null);
  assert.equal(extractAudioPath({ result: { audio_paths: ['/v1/audio?path=%2Ftmp%2Ftrack.mp3'] } }, SPACE), SPACE + '/v1/audio?path=%2Ftmp%2Ftrack.mp3');
});

test('submits to the documented /v1/music/generate endpoint and wraps job ID', async () => {
  const oldFetch = global.fetch;
  let call;
  global.fetch = async (url, options) => {
    call = { url: String(url), options };
    return { ok: true, status: 202, text: async () => JSON.stringify({ job_id: 'job-123', status: 'queued' }) };
  };
  try {
    const res = responseMock();
    await proxyRestGenerate({ method: 'POST', body: { prompt: 'test song', duration: 40 } }, res, {
      baseUrl: SPACE, token: 'server-token', model: 'acestep-v15-turbo', wrapJob: value => 'signed:' + value
    });
    assert.equal(res.statusCode, 202);
    assert.equal(res.body.status, 'queued');
    assert.equal(res.body.job_id, 'signed:{"provider":"acestep-rest","jobId":"job-123","model":"acestep-v15-turbo"}');
    assert.equal(call.url, SPACE + '/v1/music/generate');
    assert.equal(call.options.headers.Authorization, 'Bearer server-token');
    assert.equal(JSON.parse(call.options.body).caption, 'test song');
  } finally { global.fetch = oldFetch; }
});

test('returns the provider error field when REST job fails', async () => {
  const oldFetch = global.fetch;
  global.fetch = async () => ({
    ok: true, status: 200,
    text: async () => JSON.stringify({ status: 'failed', error: 'model weights unavailable' })
  });
  try {
    const res = responseMock();
    await proxyRestStatus({ method: 'GET' }, res, {
      baseUrl: SPACE, token: 'server-token', upstreamJobId: JSON.stringify({ jobId: 'job-123' }),
      userId: 'user-123', jobId: 'job-123'
    });
    assert.equal(res.statusCode, 502);
    assert.match(res.body.error, /model weights unavailable/);
  } finally { global.fetch = oldFetch; }
});
