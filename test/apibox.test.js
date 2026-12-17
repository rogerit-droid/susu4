const test = require('node:test');
const assert = require('node:assert/strict');
const { modelFor, audioFrom } = require('../api/_lib/apibox');

test('limits free users to V6_MINI and assigns V6 to Premium', () => {
  assert.equal(modelFor({}, false), 'V6_MINI');
  assert.equal(modelFor({ model: 'V6_WILD' }, false), 'V6_MINI');
  assert.equal(modelFor({}, true), 'V6');
  assert.equal(modelFor({ model: 'V6_WILD' }, true), 'V6_WILD');
});

test('extracts the HTTPS MP3 URL from API.box successful record payload', () => {
  const audio = audioFrom({ data: { response: { sunoData: [
    { id: 'audio-1', title: 'Test Song', audio_url: 'https://cdn.example.com/song.mp3', duration: 32 }
  ] } } });
  assert.equal(audio.url, 'https://cdn.example.com/song.mp3');
  assert.equal(audio.title, 'Test Song');
  assert.equal(audio.audioId, 'audio-1');
  assert.equal(audio.duration, 32);
});

test('rejects non-HTTPS audio URLs', () => {
  assert.equal(audioFrom({ data: { response: { sunoData: [
    { audio_url: 'http://example.com/song.mp3' }
  ] } } }), null);
});
