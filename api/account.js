const crypto = require('node:crypto');
const { db, getUser, getPlan } = require('./_lib/auth');

const PLANS = {
  BASIC: { code: 'BASIC', name: 'Premium Basic', amount: 199000, credits: 1000, days: 30 },
  PLUS: { code: 'PLUS', name: 'Premium Plus', amount: 1625000, credits: 10000, days: 30 },
  PRO: { code: 'PRO', name: 'Premium Pro', amount: 16275000, credits: 105000, days: 30 }
};

module.exports = async (req, res) => {
  const env = process.env;
  const requestId = crypto.randomUUID();
  res.setHeader?.('Cache-Control', 'no-store');

  try {
    if (!['GET', 'POST'].includes(req.method)) {
      return res.status(405).json({ error: 'Method not allowed.' });
    }

    const user = await getUser(req);
    if (!user) {
      return res.status(200).json({
        config: {
          url: env.SUPABASE_URL || null,
          anonKey: env.SUPABASE_ANON_KEY || null
        }
      });
    }

    if (req.method === 'POST') {
      const planCode = String(req.body?.planCode || 'BASIC').toUpperCase();
      const selected = PLANS[planCode];
      if (!selected) return res.status(400).json({ error: 'Gói Premium không hợp lệ.' });
      if (!(env.SEPAY_ACCOUNT && env.SEPAY_BANK && env.SEPAY_WEBHOOK_API_KEY)) {
        return res.status(503).json({ error: 'Thanh toán chưa được cấu hình.' });
      }

      const code = 'SLS' + crypto.randomBytes(5).toString('hex').toUpperCase();
      await db('orders', {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({
          code,
          user_id: user.id,
          amount: selected.amount,
          plan_code: selected.code,
          credits: selected.credits,
          duration_days: selected.days
        })
      });
      const qr = `https://qr.sepay.vn/img?${new URLSearchParams({
        acc: env.SEPAY_ACCOUNT,
        bank: env.SEPAY_BANK,
        amount: selected.amount,
        des: code
      })}`;
      return res.status(200).json({
        code,
        amount: selected.amount,
        credits: selected.credits,
        plan: selected.name,
        qr
      });
    }

    let orders;
    try {
      orders = await db(`orders?user_id=eq.${encodeURIComponent(user.id)}&status=eq.paid&select=code,amount,plan_code,credits,created_at&order=created_at.desc&limit=10`);
    } catch (error) {
      // Keep account access and Premium package display available while an older
      // Preview database is being migrated. Payment creation still requires the
      // wallet columns and will return a clear schema error if they are absent.
      const missingPlanCode = error?.code === '42703'
        && /orders\.plan_code|column .*plan_code/i.test(String(error?.details || error?.message || ''));
      if (!missingPlanCode) throw error;
      console.warn('[api/account] legacy orders schema detected; apply credit wallet migration', {
        code: error.code,
        endpoint: error.endpoint
      });
      const legacyOrders = await db(`orders?user_id=eq.${encodeURIComponent(user.id)}&status=eq.paid&select=code,amount,created_at&order=created_at.desc&limit=10`);
      orders = legacyOrders.map(order => ({ ...order, plan_code: null, credits: 0 }));
    }
    const lots = await db(`credit_lots?user_id=eq.${encodeURIComponent(user.id)}&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&select=credits_remaining,expires_at&credits_remaining=gt.0`);
    if (!Array.isArray(orders) || !Array.isArray(lots)) {
      throw Object.assign(new Error('Supabase returned an unexpected account data shape'), {
        code: 'ACCOUNT_DATA_SHAPE_INVALID',
        endpoint: '/rest/v1/account'
      });
    }

    const plan = await getPlan(user.id);
    const wallet = lots.reduce((sum, lot) => sum + Number(lot.credits_remaining || 0), 0);
    return res.status(200).json({
      email: user.email,
      plan,
      wallet,
      creditLots: lots,
      plans: Object.values(PLANS),
      orders
    });
  } catch (error) {
    // Diagnostic metadata only: never log access tokens, API keys, passwords, or request bodies.
    console.error('[api/account] request failed', {
      requestId,
      method: req.method,
      code: error?.code || 'ACCOUNT_API_ERROR',
      status: error?.status || null,
      endpoint: error?.endpoint || null,
      message: String(error?.message || 'Unknown account API error').slice(0, 300),
      details: String(error?.details || '').slice(0, 500)
    });
    return res.status(500).json({
      error: 'Không xử lý được yêu cầu.',
      requestId
    });
  }
};
