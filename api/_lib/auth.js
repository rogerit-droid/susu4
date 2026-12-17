const crypto = require('node:crypto');
const env = k => process.env[k] || '';

function httpError(message, fields = {}) {
  const error = new Error(message);
  Object.assign(error, fields);
  return error;
}

async function db(path, opts = {}) {
  const baseUrl = env('SUPABASE_URL').replace(/\/+$/, '');
  const key = env('SUPABASE_SERVICE_ROLE_KEY');
  if (!baseUrl || !key) {
    throw httpError('Supabase server credentials are not configured', {
      code: 'SUPABASE_SERVER_CONFIG_MISSING',
      endpoint: `/rest/v1/${String(path).split('?')[0]}`
    });
  }

  const headers = {
    ...(opts.headers || {}),
    apikey: key,
    ...(key.startsWith('eyJ') ? { Authorization: `Bearer ${key}` } : {}),
    'Content-Type': 'application/json'
  };
  const response = await fetch(`${baseUrl}/rest/v1/${path}`, { ...opts, headers });
  if (!response.ok) {
    const raw = await response.text();
    let payload = {};
    try { payload = raw ? JSON.parse(raw) : {}; } catch {}
    throw httpError(`Supabase REST request failed (HTTP ${response.status})`, {
      code: payload.code || 'SUPABASE_REST_ERROR',
      status: response.status,
      details: String(payload.message || payload.details || raw || '').slice(0, 500),
      endpoint: `/rest/v1/${String(path).split('?')[0]}`
    });
  }
  const body = await response.text();
  return body ? JSON.parse(body) : null;
}

async function getUser(req) {
  const auth = req.headers?.authorization || '';
  if (!auth.startsWith('Bearer ')) return null;
  const baseUrl = env('SUPABASE_URL').replace(/\/+$/, '');
  const anonKey = env('SUPABASE_ANON_KEY');
  if (!baseUrl || !anonKey) {
    throw httpError('Supabase Auth configuration is missing', {
      code: 'SUPABASE_AUTH_CONFIG_MISSING',
      endpoint: '/auth/v1/user'
    });
  }
  const response = await fetch(`${baseUrl}/auth/v1/user`, {
    headers: { apikey: anonKey, Authorization: auth }
  });
  if (response.status === 401 || response.status === 403) return null;
  if (!response.ok) {
    throw httpError(`Supabase Auth user lookup failed (HTTP ${response.status})`, {
      code: 'SUPABASE_AUTH_ERROR',
      status: response.status,
      endpoint: '/auth/v1/user'
    });
  }
  return response.json();
}

async function getPlan(userId) {
  const [profile] = await db(`profiles?user_id=eq.${encodeURIComponent(userId)}&select=*`);
  const now = Date.now();
  if (profile?.premium_until && Date.parse(profile.premium_until) > now) {
    return { tier: 'premium', until: profile.premium_until };
  }
  if (profile?.trial_ends_at && Date.parse(profile.trial_ends_at) > now) {
    return { tier: 'trial', until: profile.trial_ends_at };
  }
  return { tier: 'free', until: null };
}

const sign = value => crypto.createHmac('sha256', env('SUPABASE_SERVICE_ROLE_KEY')).update(value).digest('hex').slice(0, 24);

function safeEqual(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

module.exports = { db, getUser, getPlan, sign, safeEqual };
