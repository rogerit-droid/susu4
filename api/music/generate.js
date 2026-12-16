const { proxyGenerate, DEFAULT_ACESTEP_API_URL } = require('../_lib/provider');
const { getUser, getPlan, sign } = require('../_lib/auth');
module.exports = async (req, res) => {
  let user, plan;
  try { user = await getUser(req); if (user) plan = await getPlan(user.id); }
  catch { return res.status(500).json({ error: 'Không kiểm tra được tài khoản.' }); }
  if (!user) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });
  const premium = req.body?.tier === 'premium';
  if (premium && plan.tier === 'free') return res.status(403).json({ error: 'Model Premium cần gói Premium hoặc đang dùng thử.' });
  const p = premium ? 'ACESTEP_PREMIUM_' : 'ACESTEP_';
  const t = premium ? 'p' : 'f';
  return proxyGenerate(req, res, 'music', {
    env: { url: process.env[p + 'API_URL'] || (premium || process.env.ACESTEP_ALLOW_PUBLIC_SPACE !== 'true' ? undefined : DEFAULT_ACESTEP_API_URL), key: process.env[p + 'API_KEY'] || (premium ? undefined : process.env.HF_TOKEN), model: process.env[p + 'MODEL'] },
    wrapJob: id => `${id}~${t}~${sign(`${user.id}|${t}|${id}`)}`
  });
};
