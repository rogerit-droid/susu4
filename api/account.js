const crypto = require('node:crypto');
const { db, getUser, getPlan } = require('./_lib/auth');
module.exports = async (req, res) => {
  const e = process.env;
  try {
    const user = await getUser(req);
    if (!user) return res.status(200).json({ config: { url: e.SUPABASE_URL || null, anonKey: e.SUPABASE_ANON_KEY || null } });
    const price = Number(e.PREMIUM_PRICE_VND);
    if (req.method === 'POST') {
      if (!(price > 0 && e.SEPAY_ACCOUNT && e.SEPAY_BANK && e.SEPAY_WEBHOOK_API_KEY)) return res.status(503).json({ error: 'Thanh toán chưa được cấu hình.' });
      const code = 'SLS' + crypto.randomBytes(5).toString('hex').toUpperCase();
      await db('orders', { method: 'POST', body: JSON.stringify({ code, user_id: user.id, amount: price }) });
      const qr = `https://qr.sepay.vn/img?${new URLSearchParams({ acc: e.SEPAY_ACCOUNT, bank: e.SEPAY_BANK, amount: price, des: code })}`;
      return res.status(200).json({ code, amount: price, qr });
    }
    const orders = await db(`orders?user_id=eq.${user.id}&status=eq.paid&select=code,amount,created_at&order=created_at.desc&limit=10`);
    res.status(200).json({ email: user.email, plan: await getPlan(user.id), price: price || null, orders });
  } catch { res.status(500).json({ error: 'Không xử lý được yêu cầu.' }); }
};
