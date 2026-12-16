const { proxyGenerate } = require('../_lib/provider');
const { getUser, getPlan, sign } = require('../_lib/auth');

module.exports = async (req, res) => {
  let user, plan;
  try { user = await getUser(req); if (user) plan = await getPlan(user.id); }
  catch { return res.status(500).json({ error: 'Không kiểm tra được tài khoản.' }); }
  if (!user) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });

  const premium = req.body?.tier === 'premium';
  if (premium && plan.tier === 'free') {
    return res.status(403).json({ error: 'Model Premium cần gói Premium hoặc đang dùng thử.' });
  }

  const p = premium ? 'ACESTEP_PREMIUM_' : 'ACESTEP_';
  const t = premium ? 'p' : 'f';
  const protocol = process.env[p + 'API_PROTOCOL'] || (premium ? 'rest' : (process.env.ACESTEP_API_PROTOCOL || 'gradio'));
  const token = process.env[p + 'HF_TOKEN'] || (premium ? undefined : process.env.HF_TOKEN);

  return proxyGenerate(req, res, 'music', {
    env: {
      url: process.env[p + 'API_URL'],
      key: process.env[p + 'API_KEY'],
      token,
      protocol,
      model: process.env[p + 'MODEL']
    },
    wrapJob: id => id + '~' + t + '~' + sign(user.id + '|' + t + '|' + id)
  });
};
