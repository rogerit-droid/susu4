const { proxyStatus } = require('../_lib/provider');
const { getUser, sign, safeEqual } = require('../_lib/auth');
module.exports = async (req, res) => {
  const user = await getUser(req).catch(() => null);
  if (!user) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });
  if (req.query?.kind !== 'video') {
    const [id, t, mac] = String(req.query?.jobId || '').split('~');
    if (!mac || !safeEqual(mac, sign(`${user.id}|${t}|${id}`))) return res.status(403).json({ error: 'Job không thuộc tài khoản này.' });
    req.upstreamJobId = id;
    req.premium = t === 'p';
  }
  return proxyStatus(req, res);
};
