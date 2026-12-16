const { proxyRestStatus } = require('../_lib/acestep-rest');
const { proxyStatus } = require('../_lib/provider');
const { getUser, sign, safeEqual } = require('../_lib/auth');

module.exports = async (req, res) => {
  const user = await getUser(req).catch(() => null);
  if (!user) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });

  // Preserve the existing Wan/video status adapter unchanged.
  if (req.query?.kind === 'video') return proxyStatus(req, res);

  const [encoded, tier, mac] = String(req.query?.jobId || '').split('~');
  if (!encoded || !mac || !['f', 'p'].includes(tier) || !safeEqual(mac, sign(user.id + '|' + tier + '|' + encoded))) {
    return res.status(403).json({ error: 'Job không thuộc tài khoản này.' });
  }
  let job;
  try { job = Buffer.from(encoded, 'base64url').toString('utf8'); JSON.parse(job); }
  catch { return res.status(400).json({ error: 'Gradio job ID không hợp lệ.' }); }

  const prefix = tier === 'p' ? 'ACESTEP_PREMIUM_' : 'ACESTEP_';
  return proxyRestStatus(req, res, {
    baseUrl: process.env[prefix + 'API_URL'] || process.env.ACESTEP_API_URL,
    token: process.env.HF_TOKEN,
    upstreamJobId: job,
    jobId: encoded,
    userId: user.id
  });
};
