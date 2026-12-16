const test = require('node:test');
const assert = require('node:assert/strict');
const {
  proxyGradioGenerate,
  proxyGradioStatus,
  validateBaseUrl,
  chooseEndpoint,
  buildArguments,
  parseSse,
  findAudio
} = require('../api/_lib/gradio');

const SPACE = 'https://ace-music-ace-step-v1-5.hf.space';
const PRIVATE_SPACE = 'https://my-account-suno-like-studio-acestep.hf.space';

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

test('accepts the official Space and a private account Space, but rejects non-Space hosts and endpoint paths', () => {
  assert.throws(() => validateBaseUrl('https://my-ace-step.fly.dev/generate'), /URL gốc/i);
  assert.equal(validateBaseUrl(SPACE).hostname, 'ace-music-ace-step-v1-5.hf.space');
  assert.equal(validateBaseUrl(PRIVATE_SPACE).hostname, 'my-account-suno-like-studio-acestep.hf.space');
  assert.throws(() => validateBaseUrl('https://evil-hf.space.example.com'), /URL gốc/i);
  assert.throws(() => validateBaseUrl('https://user:pass@my-account-suno-like-studio-acestep.hf.space'), /URL gốc/i);
  assert.throws(() => validateBaseUrl(PRIVATE_SPACE + '/generate'), /URL gốc/i);
});

test('discovers a Gradio generation endpoint with a prompt parameter', () => {
  const endpoint = chooseEndpoint({
    named_endpoints: {
      '/generate_music': {
        parameters: [
          { parameter_name: 'caption' },
          { parameter_name: 'lyrics' },
          { parameter_name: 'audio_duration' }
        ]
      }
    }
  });
  assert.equal(endpoint.name, '/generate_music');
  assert.equal(endpoint.parameters.length, 3);
});

test('maps UI prompt, style, lyrics and duration to Gradio parameter order', () => {
  const endpoint = {
    parameters: [
      { parameter_name: 'caption' },
      { parameter_name: 'lyrics' },
      { parameter_name: 'audio_duration' },
      { parameter_name: 'instrumental' },
      { parameter_name: 'audio_format' }
    ]
  };
  const args = buildArguments(endpoint, {
    prompt: 'A Vietnamese pop song',
    style: 'warm piano',
    lyrics: '[Verse] hello',
    duration: 95,
    vocal_language: 'vi',
    instrumental: true
  }, 'acestep-v15-xl-turbo');
  assert.deepEqual(endpoint.parameters.map(p => args[p.parameter_name]), [
    'A Vietnamese pop song, warm piano',
    '[Verse] hello',
    95,
    true,
    'mp3'
  ]);
});

test('parses Gradio SSE completion events', () => {
  const events = parseSse('event: heartbeat\n\ndata: ping\n\nevent: complete\ndata: {"path":"/tmp/song.mp3","mime_type":"audio/mpeg"}\n\n');
  assert.equal(events.length, 2);
  assert.equal(events[1].event, 'complete');
  assert.match(events[1].data, /song\.mp3/);
});

test('finds a Gradio audio file and converts its local path to a Space file URL', () => {
  const url = findAudio({ path: '/tmp/gradio/song.mp3', mime_type: 'audio/mpeg' }, SPACE);
  assert.equal(url, SPACE + '/gradio_api/file=%2Ftmp%2Fgradio%2Fsong.mp3');
});

test('finds Gradio audio URLs without filename extensions when MIME type identifies audio', () => {
  const url = findAudio({
    url: 'https://ace-music-ace-step-v1-5.hf.space/gradio_api/file=abc123',
    mime_type: 'audio/mpeg',
    orig_name: 'generated-song.mp3'
  }, SPACE);
  assert.equal(url, 'https://ace-music-ace-step-v1-5.hf.space/gradio_api/file=abc123');
  assert.equal(findAudio({
    url: 'https://attacker.example/file.mp3',
    mime_type: 'audio/mpeg',
    orig_name: 'generated-song.mp3'
  }, SPACE), null);
  assert.equal(findAudio({
    path: '/gradio_api/file=opaque-id',
    mime_type: 'audio/mpeg',
    orig_name: 'generated-song.mp3'
  }, SPACE), SPACE + '/gradio_api/file=opaque-id');
});

test('finds audio paths returned as Gradio FileData value strings', () => {
  const url = findAudio({ value: '/tmp/gradio/generated-track.mp3', orig_name: 'generated-track.mp3' }, SPACE);
  assert.equal(url, SPACE + '/gradio_api/file=%2Ftmp%2Fgradio%2Fgenerated-track.mp3');
  const nested = findAudio({ data: [{ value: '/tmp/gradio/second-track.mp3' }] }, SPACE);
  assert.equal(nested, SPACE + '/gradio_api/file=%2Ftmp%2Fgradio%2Fsecond-track.mp3');
});

test('submits the Gradio positional data array and returns a wrapped async job ID', async () => {
  const originalFetch = global.fetch;
  const calls = [];
  global.fetch = async (url, options = {}) => {
    calls.push({ url: String(url), options });
    if (calls.length === 1) {
      return { ok: true, status: 200, text: async () => JSON.stringify({
        named_endpoints: {
          '/generate_music': {
            parameters: [
              { parameter_name: 'caption' },
              { parameter_name: 'lyrics' },
              { parameter_name: 'audio_duration' }
            ]
          }
        }
      }) };
    }
    return { ok: true, status: 200, text: async () => JSON.stringify({ event_id: 'event-abc' }) };
  };
  try {
    const res = responseMock();
    await proxyGradioGenerate(
      { method: 'POST', body: { prompt: 'test song', lyrics: 'hello', duration: 90 } },
      res,
      { baseUrl: SPACE, token: 'test-token', model: 'test-model', wrapJob: value => 'signed:' + value }
    );
    assert.equal(res.statusCode, 202);
    assert.equal(res.body.status, 'queued');
    assert.match(res.body.job_id, /^signed:/);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].options.headers['X-HF-Authorization'], 'Bearer test-token');
    assert.deepEqual(JSON.parse(calls[1].options.body).data, ['test song', 'hello', 90]);
  } finally {
    global.fetch = originalFetch;
  }
});

test('returns a clear error for a network fetch failure', async () => {
  const originalFetch = global.fetch;
  global.fetch = async () => { throw new TypeError('fetch failed', { cause: { code: 'ENOTFOUND' } }); };
  try {
    const res = responseMock();
    await proxyGradioGenerate(
      { method: 'POST', body: { prompt: 'test song' } },
      res,
      { baseUrl: SPACE, token: 'test-token', wrapJob: value => value }
    );
    assert.equal(res.statusCode, 502);
    assert.match(res.body.error, /Không phân giải được tên miền ACE-Step/i);
  } finally {
    global.fetch = originalFetch;
  }
});

test('maps separate style and voice fields for a private custom Gradio endpoint', () => {
  const endpoint = {
    parameters: [
      { parameter_name: 'prompt' },
      { parameter_name: 'style' },
      { parameter_name: 'lyrics' },
      { parameter_name: 'duration' },
      { parameter_name: 'vocal_language' },
      { parameter_name: 'instrumental' }
    ]
  };
  const args = buildArguments(endpoint, {
    prompt: 'Vietnamese ballad',
    style: 'acoustic piano',
    vocal: 'female',
    lyrics: 'Mưa bay qua hiên nhà',
    duration: 20,
    vocal_language: 'vi'
  });
  assert.deepEqual(endpoint.parameters.map(p => args[p.parameter_name]), [
    'Vietnamese ballad',
    'acoustic piano, female lead vocal',
    'Mưa bay qua hiên nhà',
    20,
    'vi',
    false
  ]);
});

test('polls the signed Gradio event ID passed through options and stores returned MP3', async () => {
  const oldFetch = global.fetch;
  const oldEnv = {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    SUPABASE_STORAGE_BUCKET: process.env.SUPABASE_STORAGE_BUCKET
  };
  const calls = [];
  const mp3 = Buffer.from([0x49, 0x44, 0x33, 0x04, 0x00, 0x00]);
  global.fetch = async (url, options = {}) => {
    const target = String(url);
    calls.push({ url: target, options });
    if (target.includes('/gradio_api/call/generate_music/event-from-options')) {
      const encoder = new TextEncoder();
      const body = new ReadableStream({
        start(controller) {
          controller.enqueue(encoder.encode(
            'event: complete\ndata: {"path":"/tmp/gradio/song.mp3","mime_type":"audio/mpeg"}\n\n'
          ));
          controller.close();
        }
      });
      return { ok: true, status: 200, body };
    }
    if (target.includes('/gradio_api/file=')) {
      return {
        ok: true, status: 200,
        headers: { get: name => name.toLowerCase() === 'content-type' ? 'audio/mpeg' : null },
        arrayBuffer: async () => mp3
      };
    }
    if (target.endsWith('/storage/v1/bucket/preview-audio')) {
      return { ok: false, status: 404 };
    }
    if (target.endsWith('/storage/v1/bucket')) {
      return { ok: true, status: 201 };
    }
    if (target.includes('/storage/v1/object/preview-audio/user-123/job-123.mp3') && options.method === 'POST') {
      return { ok: true, status: 200 };
    }
    if (target.includes('/storage/v1/object/sign/preview-audio/user-123/job-123.mp3')) {
      return {
        ok: true, status: 200,
        json: async () => ({ signedURL: '/storage/v1/object/sign/preview-audio/user-123/job-123.mp3?token=signed' })
      };
    }
    throw new Error('Unexpected fetch URL in test: ' + target);
  };
  process.env.SUPABASE_URL = 'https://preview-project.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'preview-test-service-key';
  process.env.SUPABASE_STORAGE_BUCKET = 'preview-audio';
  try {
    const res = responseMock();
    await proxyGradioStatus(
      { method: 'GET' },
      res,
      {
        baseUrl: PRIVATE_SPACE,
        token: 'server-only-preview-token',
        upstreamJobId: JSON.stringify({ eventId: 'event-from-options', endpoint: 'generate_music' }),
        userId: 'user-123',
        jobId: 'job-123'
      }
    );
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.status, 'completed');
    assert.match(res.body.url, /^https:\/\/preview-project\.supabase\.co\/storage\/v1\/object\/sign/);
    assert.equal(res.body.storage_path, 'user-123/job-123.mp3');
    assert.ok(calls[0].url.endsWith('/gradio_api/call/generate_music/event-from-options'));
    assert.equal(calls[1].options.headers['X-HF-Authorization'], 'Bearer server-only-preview-token');
    assert.ok(calls.some(call => call.url.includes('/storage/v1/object/preview-audio/user-123/job-123.mp3')));
  } finally {
    global.fetch = oldFetch;
    for (const [key, value] of Object.entries(oldEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
