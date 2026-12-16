const { db, safeEqual } = require('../_lib/auth');
module.exports = async (req, res) => {
  const key = process.env.SEPAY_WEBHOOK_API_KEY;
  if (req.method !== 'POST') return res.status(405).json({ success: false });
  if (!key || !safeEqual(req.headers.authorization || '', `Apikey ${key}`)) return res.status(401).json({ success: false });
  const t = req.body || {};
  const code = String(`${t.code || ''} ${t.content || ''}`).toUpperCase().match(/SLS[0-9A-F]{10}/)?.[0];
  if (t.transferType !== 'in' || !code || !t.id || !Number.isInteger(Number(t.transferAmount)) || String(t.accountNumber) !== process.env.SEPAY_ACCOUNT) return res.status(200).json({ success: true, result: 'ignored' });
  try {
    const result = await db('rpc/apply_payment', { method: 'POST', body: JSON.stringify({ p_txid: String(t.id), p_code: code, p_amount: Number(t.transferAmount) }) });
    res.status(200).json({ success: true, result });
  } catch { res.status(500).json({ success: false }); }
};
