const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const read = p => fs.readFileSync(require('node:path').join(__dirname, '..', p), 'utf8');

test('SePay webhook authenticates before reading or applying payment', () => {
  const src = read('api/sepay/webhook.js');
  assert.ok(src.indexOf('safeEqual') < src.indexOf('const t = req.body'));
  assert.match(src, /Apikey \$\{key\}/);
  assert.match(src, /p_txid: String\(t\.id\)/);
  assert.match(src, /p_amount: Number\(t\.transferAmount\)/);
});

test('SePay webhook only applies incoming transfers for configured receiving account', () => {
  const src = read('api/sepay/webhook.js');
  assert.match(src, /t\.transferType !== 'in'/);
  assert.match(src, /String\(t\.accountNumber\) !== process\.env\.SEPAY_ACCOUNT/);
});

test('Music and video generation require authenticated users and server-side plan checks', () => {
  const music = read('api/music/generate.js');
  const video = read('api/video/generate.js');
  assert.match(music, /if \(!user\).*401/s);
  assert.match(music, /getPlan\(user\.id\)/);
  assert.match(video, /getPlan\(user\.id\)/);
  assert.match(video, /if \(!user\).*401/s);
  assert.match(video, /WAN_PREMIUM_/);
});

test('Async jobs are bound to owner, kind and signed tier token', () => {
  const jobs = read('api/jobs/status.js');
  assert.match(jobs, /sign\(\`\$\{user\.id\}\|video\|\$\{tier\}\|\$\{id\}\`\)/);
  assert.match(jobs, /safeEqual\(mac, expected\)/);
  assert.match(jobs, /req\.premium = tier === 'p'/);
});

test('Trial and payment schema prevent repeated trial and transaction identifiers', () => {
  const sql = read('supabase/schema.sql');
  assert.match(sql, /create table trial_claims\(email text primary key\)/);
  assert.match(sql, /insert into trial_claims values\(lower\(new\.email\)\) on conflict do nothing/);
  assert.match(sql, /create table payments\(txid text primary key/);
  assert.match(sql, /o\.amount<>p_amount/);
  assert.match(sql, /grant execute on function apply_payment\(text,text,bigint\) to service_role/i);
});


test('ACE-Step 1.5 native API receives its documented music fields', () => {
  const provider = read('api/_lib/provider.js');
  assert.match(provider, /caption: \[payload\.prompt, payload\.style \|\| payload\.tags\]/);
  assert.match(provider, /audio_duration:/);
  assert.match(provider, /vocal_language:/);
  assert.match(provider, /thinking: true/);
  assert.match(provider, /batch_size: 1/);
});

test('ACE-Step native async jobs use documented job path and audio result fields', () => {
  const provider = read('api/_lib/provider.js');
  assert.match(provider, /\\/v1\\/jobs\\/\\{job_id\\}/);
  assert.match(provider, /first_audio_path/);
  assert.match(provider, /audio_paths\\?\\.\\[0\\]/);
  assert.match(provider, /url\\.startsWith\\('\\/v1\\/audio\\?'/);
});

test('music prompt is translated to ACE-Step without requiring a third-party adapter', () => {
  const provider = read('api/_lib/provider.js');
  assert.match(provider, /nativeAceStep/);
  assert.match(provider, /ACESTEP_API_URL/);
});
