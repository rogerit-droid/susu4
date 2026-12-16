const test=require('node:test');
const assert=require('node:assert/strict');
const { sign }=require('../api/_lib/auth');
const {validateAudioUrl,safeFilename,hasValidSignedAccess}=require('../api/music/download');

const original={
  url:process.env.ACESTEP_API_URL,
  allow:process.env.ACESTEP_ALLOW_PUBLIC_SPACE,
  serviceKey:process.env.SUPABASE_SERVICE_ROLE_KEY
};
test.after(()=>{
  if(original.url===undefined)delete process.env.ACESTEP_API_URL;else process.env.ACESTEP_API_URL=original.url;
  if(original.allow===undefined)delete process.env.ACESTEP_ALLOW_PUBLIC_SPACE;else process.env.ACESTEP_ALLOW_PUBLIC_SPACE=original.allow;
  if(original.serviceKey===undefined)delete process.env.SUPABASE_SERVICE_ROLE_KEY;else process.env.SUPABASE_SERVICE_ROLE_KEY=original.serviceKey;
});

test('audio download accepts only configured ACE-Step REST and private Gradio file URLs',()=>{
  process.env.ACESTEP_API_URL='https://private-ace.hf.space';
  assert.ok(validateAudioUrl('https://private-ace.hf.space/gradio_api/file=%2Ftmp%2Fgradio%2Fsong.mp3'));
  assert.equal(validateAudioUrl('https://evil.example/gradio_api/file=%2Ftmp%2Fgradio%2Fsong.mp3'),null);
  assert.equal(validateAudioUrl('https://private-ace.hf.space/gradio_api/file=%2Fetc%2Fpasswd'),null);
  assert.equal(validateAudioUrl('https://private-ace.hf.space/gradio_api/file=%2Ftmp%2F..%2Fsecret'),null);
  assert.equal(validateAudioUrl('http://private-ace.hf.space/gradio_api/file=%2Ftmp%2Fsong.mp3'),null);
  assert.equal(validateAudioUrl('https://private-ace.hf.space/v1/audio?path=%2Ftmp%2Fa.mp3'),null);
});

test('legacy REST audio URL is allowed only on its explicitly configured provider origin',()=>{
  process.env.ACESTEP_API_URL='https://legacy-ace.hf.space/v1/music/generate';
  assert.ok(validateAudioUrl('https://legacy-ace.hf.space/v1/audio?path=%2Ftmp%2Fa.mp3'));
  assert.equal(validateAudioUrl('https://evil.example/v1/audio?path=%2Ftmp%2Fa.mp3'),null);
});

test('signed MP3 URLs require a valid HMAC and expire within 24 hours',()=>{
  process.env.SUPABASE_SERVICE_ROLE_KEY='ci-test-service-role-key';
  const media='https://private-ace.hf.space/gradio_api/file=%2Ftmp%2Fgradio%2Fsong.mp3';
  const exp=Math.floor(Date.now()/1000)+3600;
  const uid='test-user';
  const sig=sign(uid+'|music-audio|'+new URL(media).toString()+'|'+exp);
  const req={query:{uid,exp:String(exp),sig}};
  assert.equal(hasValidSignedAccess(req,new URL(media)),true);
  assert.equal(hasValidSignedAccess({query:{uid,exp:String(exp),sig:'bad-signature'}},new URL(media)),false);
  assert.equal(hasValidSignedAccess({query:{uid,exp:String(exp-90000),sig}},new URL(media)),false);
});

test('audio download filename is sanitized',()=>{
  assert.equal(safeFilename('../../my song?'), 'my-song.mp3');
  assert.equal(safeFilename(''), 'suno-like-studio-track.mp3');
});
