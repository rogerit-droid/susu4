const { proxyRestGenerate } = require('../_lib/acestep-rest');
const { getUser, getPlan, sign } = require('../_lib/auth');

module.exports = async (req, res) => {
  let user, plan;
  try { user = await getUser(req); if (user) plan = await getPlan(user.id); }
  catch { return res.status(500).json({ error: 'Không kiểm tra được tài khoản.' }); }
  if (!user) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });

  const premium = req.body?.tier === 'premium';
  if (premium && plan.tier === 'free') return res.status(403).json({ error: 'Model Premium cần gói Premium hoặc đang dùng thử.' });

  const prefix = premium ? 'ACESTEP_PREMIUM_' : 'ACESTEP_';
  const baseUrl = process.env[prefix + 'API_URL'] || process.env.ACESTEP_API_URL;
  const token = process.env.HF_TOKEN;
  const model = process.env[prefix + 'MODEL'] || process.env.ACESTEP_MODEL;
  return proxyRestGenerate(req, res, {
    baseUrl, token, model,
    wrapJob: raw => {
      const encoded = Buffer.from(raw).toString('base64url');
      const tier = premium ? 'p' : 'f';
      return encoded + '~' + tier + '~' + sign(user.id + '|' + tier + '|' + encoded);
    }
  });
};
