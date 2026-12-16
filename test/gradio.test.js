const test = require('node:test');
const assert = require('node:assert/strict');
const {
  proxyGradioGenerate,
  validateBaseUrl,
  chooseEndpoint,
  buildArguments,
  parseSse,
  findAudio
} = require('../api/_lib/gradio');

const SPACE = 'https://ace-music-ace-step-v1-5.hf.space';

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

test('rejects the obsolete Fly.io REST URL and accepts only the Space root', () => {
  assert.throws(() => validateBaseUrl('https://my-ace-step.fly.dev/generate'), /URL gốc/i);
  assert.equal(validateBaseUrl(SPACE).hostname, 'ace-music-ace-step-v1-5.hf.space');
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
  const events = parseSse('event: heartbeat\\n\\ndata: ping\\n\\nevent: complete\\ndata: {"path":"/tmp/song.mp3","mime_type":"audio/mpeg"}\\n\\n');
  assert.equal(events.length, 2);
  assert.equal(events[1].event, 'complete');
  assert.match(events[1].data, /song\\.mp3/);
});

test('finds a Gradio audio file and converts its local path to a Space file URL', () => {
  const url = findAudio({ path: '/tmp/gradio/song.mp3', mime_type: 'audio/mpeg' }, SPACE);
  assert.equal(url, SPACE + '/gradio_api/file=%2Ftmp%2Fgradio%2Fsong.mp3');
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
