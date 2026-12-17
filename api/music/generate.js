const { proxyGradioGenerate } = require('../_lib/gradio');
const { submit: submitApiBox } = require('../_lib/apibox');
const { getUser, getPlan, sign } = require('../_lib/auth');

module.exports = async (req, res) => {
  let user, plan;
  try { user = await getUser(req); if (user) plan = await getPlan(user.id); }
  catch { return res.status(500).json({ error: 'Không kiểm tra được tài khoản.' }); }
  if (!user) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });

  const premium = req.body?.tier === 'premium' || ['V6', 'V6_WILD'].includes(String(req.body?.model || '').toUpperCase());
  if (premium && plan.tier === 'free') return res.status(403).json({ error: 'Model Premium cần gói Premium hoặc đang dùng thử.' });

  const wrapJob = raw => {
    const encoded = Buffer.from(raw).toString('base64url');
    const tier = premium ? 'p' : 'f';
    return encoded + '~' + tier + '~' + sign(user.id + '|' + tier + '|' + encoded);
  };

  // API.box is the primary music provider when its server-side key is configured.
  // Keep the existing ACE-Step/Gradio path as a backwards-compatible fallback.
  if (process.env.API_BOX_API_KEY) {
    const deploymentHost = process.env.VERCEL_URL;
    const callbackOrigin = deploymentHost ? 'https://' + deploymentHost : (process.env.PUBLIC_APP_URL || 'https://susofive.vercel.app');
    const callbackBase = callbackOrigin.endsWith('/') ? callbackOrigin.slice(0, -1) : callbackOrigin;
    return submitApiBox(req, res, {
      apiKey: process.env.API_BOX_API_KEY,
      premium,
      wrapJob,
      callbackUrl: callbackBase + '/api/music/callback'
    });
  }

  const prefix = premium ? 'ACESTEP_PREMIUM_' : 'ACESTEP_';
  const baseUrl = process.env[prefix + 'API_URL'] || process.env.ACESTEP_API_URL;
  const token = process.env.HF_TOKEN;
  const model = process.env[prefix + 'MODEL'] || process.env.ACESTEP_MODEL;
  return proxyGradioGenerate(req, res, { baseUrl, token, model, wrapJob });
};
