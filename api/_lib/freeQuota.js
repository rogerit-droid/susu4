const env = key => process.env[key] || '';

function rpcUrl() {
  return new URL('/rest/v1/rpc/consume_free_generation', env('SUPABASE_URL')).toString();
}

async function consume(userId) {
  if (!env('SUPABASE_URL') || !env('SUPABASE_SERVICE_ROLE_KEY')) return null;
  const limit = Math.max(1, Number(env('FREE_MONTHLY_QUOTA')) || 10);
  const response = await fetch(rpcUrl(), {
    method: 'POST',
    headers: {
      apikey: env('SUPABASE_SERVICE_ROLE_KEY'),
      Authorization: 'Bearer ' + env('SUPABASE_SERVICE_ROLE_KEY'),
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ p_user_id: userId, p_limit: limit }),
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) {
    const raw = await response.text();
    const message = raw.slice(0, 300) || ('Supabase HTTP ' + response.status);
    if (response.status === 404 || /does not exist|schema|PGRST|relation/i.test(message)) {
      console.warn('[free-quota] chưa cài RPC, bỏ qua giới hạn:', message);
      return null;
    }
    throw new Error(message);
  }
  const text = await response.text();
  let result = null;
  try { result = text ? JSON.parse(text) : null; } catch { result = null; }
  if (result && result.allowed === false) {
    const error = new Error('Bạn đã dùng ' + (result.used || limit) + '/' + (result.limit || limit) +
      ' bài miễn phí trong tháng này. Quay lại tháng sau hoặc dùng gói Premium.');
    error.code = 'FREE_QUOTA_EXCEEDED';
    throw error;
  }
  return result || { allowed: true, used: 1, limit, remaining: Math.max(0, limit - 1) };
}

module.exports = { consume };
