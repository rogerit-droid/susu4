const crypto = require('node:crypto');
const { db, getUser, getPlan } = require('./_lib/auth');
const PLANS = {
  BASIC: { code: 'BASIC', name: 'Premium Basic', amount: 199000, credits: 1000, days: 30 },
  PLUS: { code: 'PLUS', name: 'Premium Plus', amount: 1625000, credits: 10000, days: 30 },
  PRO: { code: 'PRO', name: 'Premium Pro', amount: 16275000, credits: 105000, days: 30 }
};
module.exports = async (req, res) => {
  const e = process.env;
  try {
    const user = await getUser(req);
    if (!user) return res.status(200).json({ config: { url: e.SUPABASE_URL || null, anonKey: e.SUPABASE_ANON_KEY || null } });
    if (req.method === 'POST') {
      const planCode = String(req.body?.planCode || 'BASIC').toUpperCase();
      const selected = PLANS[planCode];
      if (!selected) return res.status(400).json({ error: 'Gói Premium không hợp lệ.' });
      if (!(e.SEPAY_ACCOUNT && e.SEPAY_BANK && e.SEPAY_WEBHOOK_API_KEY)) return res.status(503).json({ error: 'Thanh toán chưa được cấu hình.' });
      const code = 'SLS' + crypto.randomBytes(5).toString('hex').toUpperCase();
      await db('orders', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ code, user_id: user.id, amount: selected.amount, plan_code: selected.code, credits: selected.credits, duration_days: selected.days }) });
      const qr = `https://qr.sepay.vn/img?${new URLSearchParams({ acc: e.SEPAY_ACCOUNT, bank: e.SEPAY_BANK, amount: selected.amount, des: code })}`;
      return res.status(200).json({ code, amount: selected.amount, credits: selected.credits, plan: selected.name, qr });
    }
    const orders = await db(`orders?user_id=eq.${user.id}&status=eq.paid&select=code,amount,plan_code,credits,created_at&order=created_at.desc&limit=10`);
    const lots = await db(`credit_lots?user_id=eq.${user.id}&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&select=credits_remaining,expires_at&credits_remaining=gt.0`);
    const wallet = lots.reduce((sum, lot) => sum + Number(lot.credits_remaining || 0), 0);
    res.status(200).json({ email: user.email, plan: await getPlan(user.id), wallet, creditLots: lots, plans: Object.values(PLANS), orders });
  } catch { res.status(500).json({ error: 'Không xử lý được yêu cầu.' }); }
};
