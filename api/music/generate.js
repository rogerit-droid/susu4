const { proxyGradioGenerate } = require('../_lib/gradio');
const { submit: submitApiBox } = require('../_lib/apibox');
const { getUser, getPlan, sign } = require('../_lib/auth');
const { reserve, finish } = require('../_lib/credits');
const { modelFor } = require('../_lib/apibox');

module.exports = async (req, res) => {
  let user, plan;
  try { user = await getUser(req); if (user) plan = await getPlan(user.id); }
  catch { return res.status(500).json({ error: 'Không kiểm tra được tài khoản.' }); }
  if (!user) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });

  const premium = req.body?.tier === 'premium' || ['V6', 'V6_WILD'].includes(String(req.body?.model || '').toUpperCase());
  if (premium && plan.tier === 'free') return res.status(403).json({ error: 'Model Premium cần gói Premium hoặc đang dùng thử.' });

  const wrapJob = (raw, reservationId = '') => {
    const encoded = Buffer.from(raw).toString('base64url');
    const tier = premium ? 'p' : 'f';
    const reservation = reservationId || '-';
    return encoded + '~' + tier + '~' + reservation + '~' + sign(user.id + '|' + tier + '|' + encoded + '|' + reservation);
  };

  // API.box is the primary music provider when its server-side key is configured.
  // Validate before reserving credits; keep ACE-Step/Gradio fallback unchanged.
  if (process.env.API_BOX_API_KEY) {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    if (!String(req.body?.prompt || '').trim()) return res.status(400).json({ error: 'Vui lòng nhập mô tả bài hát.' });
    const deploymentHost = process.env.VERCEL_URL;
    const callbackOrigin = deploymentHost ? 'https://' + deploymentHost : (process.env.PUBLIC_APP_URL || 'https://susofive.vercel.app');
    const callbackBase = callbackOrigin.endsWith('/') ? callbackOrigin.slice(0, -1) : callbackOrigin;
    const model = modelFor(req.body || {}, premium);
    const duration = Math.max(10, Math.min(360, Number(req.body?.duration) || 120));
    let reservation;
    try { reservation = await reserve(user.id, model, duration); }
    catch (error) {
      const message = String(error.message || '');
      if (message.includes('CREDIT_RATE_NOT_CONFIGURED')) return res.status(409).json({ error: 'Chưa cấu hình mức Credits cho model và thời lượng này. Vui lòng liên hệ quản trị viên.' });
      if (message.includes('INSUFFICIENT_CREDITS')) return res.status(402).json({ error: 'Credits không đủ hoặc đã hết hạn. Vui lòng mua thêm gói Credits.' });
      return res.status(503).json({ error: 'Không thể giữ Credits cho tác vụ tạo nhạc.' });
    }
    return submitApiBox(req, res, {
      apiKey: process.env.API_BOX_API_KEY,
      premium,
      wrapJob: raw => wrapJob(raw, reservation.id),
      refundCredits: () => finish(user.id, reservation.id, false),
      callbackUrl: callbackBase + '/api/music/callback'
    });
  }

  const prefix = premium ? 'ACESTEP_PREMIUM_' : 'ACESTEP_';
  const baseUrl = process.env[prefix + 'API_URL'] || process.env.ACESTEP_API_URL;
  const token = process.env.HF_TOKEN;
  const model = process.env[prefix + 'MODEL'] || process.env.ACESTEP_MODEL;
  return proxyGradioGenerate(req, res, { baseUrl, token, model, wrapJob });
};
