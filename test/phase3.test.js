const test = require('node:test'), assert = require('node:assert');
const hook = require('../api/sepay/webhook');
const gen = require('../api/music/generate');
const res = () => ({ code: 0, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } });
test('webhook từ chối khóa sai', async () => {
  process.env.SEPAY_WEBHOOK_API_KEY = 'k';
  const r = res(); await hook({ method: 'POST', headers: { authorization: 'Apikey x' } }, r);
  assert.equal(r.code, 401);
});
test('tạo nhạc yêu cầu đăng nhập', async () => {
  const r = res(); await gen({ method: 'POST', headers: {}, body: {} }, r);
  assert.equal(r.code, 401);
});
test('khóa sb_secret_ không gửi qua Authorization', async () => {
  const { db } = require('../api/_lib/auth');
  process.env.SUPABASE_URL = 'https://test.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_x';
  const old = global.fetch;
  let headers;
  global.fetch = async (u, o) => { headers = o.headers; return { ok: true, text: async () => '' }; };
  try { await db('profiles'); } finally { global.fetch = old; }
  assert.equal(headers.apikey, 'sb_secret_x');
  assert.equal(headers.Authorization, undefined);
});
