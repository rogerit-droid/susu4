const { proxyGenerate } = require('../_lib/provider');
const { getUser, getPlan, sign } = require('../_lib/auth');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  let user, plan;
  try {
    user = await getUser(req);
    if (user) plan = await getPlan(user.id);
  } catch {
    return res.status(500).json({ error: 'Không kiểm tra được tài khoản.' });
  }
  if (!user) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });

  const premium = req.body?.tier === 'premium';
  if (premium && !['trial', 'premium'].includes(plan.tier)) {
    return res.status(403).json({ error: 'Model Video Premium cần gói Premium hoặc đang dùng thử.' });
  }

  const prefix = premium ? 'WAN_PREMIUM_' : 'WAN_';
  const tier = premium ? 'p' : 'f';
  return proxyGenerate(req, res, 'video', {
    env: {
      url: process.env[prefix + 'API_URL'],
      key: process.env[prefix + 'API_KEY'],
      model: process.env[prefix + 'MODEL']
    },
    wrapJob: id => `${id}~${tier}~${sign(`${user.id}|video|${tier}|${id}`)}`
  });
};
