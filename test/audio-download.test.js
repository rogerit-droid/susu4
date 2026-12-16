const test=require('node:test');
const assert=require('node:assert/strict');
const {validateAudioUrl,safeFilename}=require('../api/music/download');

const original=process.env.ACESTEP_API_URL;
const originalAllow=process.env.ACESTEP_ALLOW_PUBLIC_SPACE;
test.after(()=>{
  if(original===undefined)delete process.env.ACESTEP_API_URL;else process.env.ACESTEP_API_URL=original;
  if(originalAllow===undefined)delete process.env.ACESTEP_ALLOW_PUBLIC_SPACE;else process.env.ACESTEP_ALLOW_PUBLIC_SPACE=originalAllow;
});

test('audio download accepts only the configured ACE-Step /v1/audio origin',()=>{
  delete process.env.ACESTEP_API_URL;
  process.env.ACESTEP_ALLOW_PUBLIC_SPACE='true';
  assert.ok(validateAudioUrl('https://ace-music-ace-step-v1-5.hf.space/v1/audio?path=%2Ftmp%2Fa.mp3'));
  assert.equal(validateAudioUrl('https://evil.example/v1/audio?path=%2Ftmp%2Fa.mp3'),null);
  assert.equal(validateAudioUrl('https://ace-music-ace-step-v1-5.hf.space/file=secret'),null);
  assert.equal(validateAudioUrl('http://ace-music-ace-step-v1-5.hf.space/v1/audio?path=%2Ftmp%2Fa.mp3'),null);
});

test('audio download filename is sanitized',()=>{
  assert.equal(safeFilename('../../my song?'), 'my-song.mp3');
  assert.equal(safeFilename(''), 'suno-like-studio-track.mp3');
});
