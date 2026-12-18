const test = require('node:test');
const assert = require('node:assert/strict');
const { isFreeModel, requiresPremiumPlan } = require('../api/_lib/musicModels');
const { buildPayload, extractAudioPath, validateEndpoint } = require('../api/_lib/acestep-rest');

test('classifies free and premium models', () => {
  assert.equal(isFreeModel('ACE_STEP'), true);
  assert.equal(isFreeModel('free'), true);
  assert.equal(isFreeModel('V6_MINI'), false);
  assert.equal(requiresPremiumPlan('V6'), true);
  assert.equal(requiresPremiumPlan('V6_MINI'), false);
});

test('builds ACE-Step payload with instrumental and duration cap', () => {
  const payload = buildPayload({ prompt: 'lofi', style: 'chill', duration: 999, vocal: 'instrumental' }, 'ace');
  assert.equal(payload.audio_duration, 180);
  assert.equal(payload.audio_format, 'mp3');
  assert.equal(payload.lyrics, '');
  assert.match(payload.caption, /instrumental, no vocals/);
  assert.equal(payload.model, 'ace');
});

test('extracts https audio from any host and rejects bad paths', () => {
  assert.equal(
    extractAudioPath({ result: { audio_url: 'https://cdn.example.com/audio/track.mp3' } }, 'https://ace.example.com', true),
    'https://cdn.example.com/audio/track.mp3'
  );
  assert.equal(extractAudioPath({ result: { audio_url: 'https://cdn.example.com/index.html' } }, 'https://ace.example.com'), null);
  assert.equal(extractAudioPath({ result: { audio_url: 'http://cdn.example.com/a.mp3' } }, 'https://ace.example.com'), null);
});

test('accepts only root https endpoints', () => {
  assert.equal(validateEndpoint('https://ace.example.com').origin, 'https://ace.example.com');
  assert.throws(() => validateEndpoint('https://ace.example.com/v1'));
  assert.throws(() => validateEndpoint('http://ace.example.com'));
});
