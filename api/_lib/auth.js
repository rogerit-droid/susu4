const crypto = require('node:crypto');
const env = k => process.env[k] || '';
async function db(path, opts = {}) {
  const key = env('SUPABASE_SERVICE_ROLE_KEY');
  const r = await fetch(`${env('SUPABASE_URL')}/rest/v1/${path}`, { ...opts, headers: { apikey: key, ...(key.startsWith('eyJ') && { Authorization: `Bearer ${key}` }), 'Content-Type': 'application/json' } });
  if (!r.ok) throw new Error('Lỗi cơ sở dữ liệu');
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}
async function getUser(req) {
  const auth = req.headers?.authorization || '';
  if (!auth.startsWith('Bearer ') || !env('SUPABASE_URL')) return null;
  const r = await fetch(`${env('SUPABASE_URL')}/auth/v1/user`, { headers: { apikey: env('SUPABASE_ANON_KEY'), Authorization: auth } });
  return r.ok ? r.json() : null;
}
async function getPlan(userId) {
  const [p] = await db(`profiles?user_id=eq.${encodeURIComponent(userId)}&select=*`);
  const now = Date.now();
  if (p?.premium_until && Date.parse(p.premium_until) > now) return { tier: 'premium', until: p.premium_until };
  if (p?.trial_ends_at && Date.parse(p.trial_ends_at) > now) return { tier: 'trial', until: p.trial_ends_at };
  return { tier: 'free', until: null };
}
const sign = s => crypto.createHmac('sha256', env('SUPABASE_SERVICE_ROLE_KEY')).update(s).digest('hex').slice(0, 24);
function safeEqual(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
module.exports = { db, getUser, getPlan, sign, safeEqual };
