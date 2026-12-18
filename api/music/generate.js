const { proxyGradioGenerate } = require('../_lib/gradio');
const { proxyRestGenerate } = require('../_lib/acestep-rest');
const { submit: submitApiBox, modelFor } = require('../_lib/apibox');
const { getUser, getPlan, sign } = require('../_lib/auth');
const { consume: consumeFreeQuota } = require('../_lib/freeQuota');
const { isFreeModel, requiresPremiumPlan } = require('../_lib/musicModels');

let reserve, finish;
try { ({ reserve, finish } = require('../_lib/credits')); } catch { reserve = null; finish = null; }

module.exports = async (req, res) => {
  let user, plan;
  try { user = await getUser(req); if (user) plan = await getPlan(user.id); }
  catch { return res.status(500).json({ error: 'Không kiểm tra được tài khoản.' }); }
  if (!user) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });

  const body = req.body || {};
  const requestedModel = String(body.model || '').toUpperCase();
  const freeModel = isFreeModel(requestedModel);
  const premium = !freeModel && (body.tier === 'premium' || requiresPremiumPlan(requestedModel));
  if (premium && plan.tier === 'free') return res.status(403).json({ error: 'Model Premium cần gói Premium hoặc đang dùng thử.' });

  const wrapJob = (raw, reservationId = '') => {
    const encoded = Buffer.from(raw).toString('base64url');
    const tier = premium ? 'p' : 'f';
    const reservation = reservationId || '-';
    return encoded + '~' + tier + '~' + reservation + '~' + sign(user.id + '|' + tier + '|' + encoded + '|' + reservation);
  };

  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!String(body.prompt || '').trim()) return res.status(400).json({ error: 'Vui lòng nhập mô tả bài hát.' });

  // Free tier: self-hosted open-source model (ACE-Step REST). No API.box credits are spent.
  if (freeModel) {
    const baseUrl = process.env.FREE_MUSIC_API_URL;
    if (!baseUrl) return res.status(503).json({ error: 'Chưa cấu hình FREE_MUSIC_API_URL cho model miễn phí. Vui lòng liên hệ quản trị viên.' });
    try { await consumeFreeQuota(user.id); }
    catch (error) {
      if (error.code === 'FREE_QUOTA_EXCEEDED') return res.status(429).json({ error: error.message });
      return res.status(503).json({ error: 'Không kiểm tra được hạn ngạch miễn phí. Vui lòng thử lại.' });
    }
    const maxDuration = Math.max(10, Math.min(180, Number(process.env.FREE_MAX_DURATION_SEC) || 120));
    body.duration = Math.max(10, Math.min(maxDuration, Number(body.duration) || 120));
    return proxyRestGenerate(req, res, {
      baseUrl,
      token: process.env.FREE_MUSIC_API_TOKEN || process.env.HF_TOKEN || '',
      model: process.env.FREE_MUSIC_MODEL || '',
      wrapJob: raw => wrapJob(raw)
    });
  }

  // Paid tier: real Suno V6/V6_MINI through API.box when its server-side key is configured.
  if (process.env.API_BOX_API_KEY) {
    const deploymentHost = process.env.VERCEL_URL;
    const callbackOrigin = deploymentHost ? 'https://' + deploymentHost : (process.env.PUBLIC_APP_URL || 'https://susofive.vercel.app');
    const callbackBase = callbackOrigin.endsWith('/') ? callbackOrigin.slice(0, -1) : callbackOrigin;
    const model = modelFor(body, premium);
    const duration = Math.max(10, Math.min(360, Number(body.duration) || 120));
    let reservation = null;
    if (reserve) {
      try { reservation = await reserve(user.id, model, duration); }
      catch (error) {
        const message = String(error.message || '');
        if (message.includes('CREDIT_RATE_NOT_CONFIGURED')) return res.status(409).json({ error: 'Chưa cấu hình mức Credits cho model và thời lượng này. Vui lòng liên hệ quản trị viên.' });
        if (message.includes('INSUFFICIENT_CREDITS')) return res.status(402).json({ error: 'Credits không đủ hoặc đã hết hạn. Vui lòng mua thêm gói Credits.' });
        const notConfigured = /reserve_generation_credits|function .* does not exist|schema|relation|PGRST|404/i.test(message);
        if (!notConfigured) return res.status(503).json({ error: 'Không thể giữ Credits cho tác vụ tạo nhạc.' });
        console.warn('[credits] wallet not configured, skipping reservation:', message);
        reservation = null;
      }
    }
    return submitApiBox(req, res, {
      apiKey: process.env.API_BOX_API_KEY,
      premium,
      wrapJob: raw => wrapJob(raw, reservation ? reservation.id : ''),
      refundCredits: (reservation && finish) ? () => finish(user.id, reservation.id, false) : null,
      callbackUrl: callbackBase + '/api/music/callback'
    });
  }

  // Legacy fallback: hosted ACE-Step Gradio Space.
  const prefix = premium ? 'ACESTEP_PREMIUM_' : 'ACESTEP_';
  const baseUrl = process.env[prefix + 'API_URL'] || process.env.ACESTEP_API_URL;
  const token = process.env.HF_TOKEN;
  const model = process.env[prefix + 'MODEL'] || process.env.ACESTEP_MODEL;
  return proxyGradioGenerate(req, res, { baseUrl, token, model, wrapJob: raw => wrapJob(raw) });
};
