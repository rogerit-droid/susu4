const { proxyStatus } = require('../_lib/provider');
const { getUser, sign, safeEqual } = require('../_lib/auth');

module.exports = async (req, res) => {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const user = await getUser(req).catch(() => null);
  if (!user) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });

  const kind = req.query?.kind === 'video' ? 'video' : 'music';
  const [id, tier, mac] = String(req.query?.jobId || '').split('~');
  if (!id || !['f', 'p'].includes(tier) || !mac || id.length > 200) {
    return res.status(400).json({ error: 'jobId không hợp lệ.' });
  }
  const expected = kind === 'video'
    ? sign(user.id + '|video|' + tier + '|' + id)
    : sign(user.id + '|' + tier + '|' + id);
  if (!safeEqual(mac, expected)) return res.status(403).json({ error: 'Job không thuộc tài khoản này.' });

  if (tier === 'p') {
    const plan = await require('../_lib/auth').getPlan(user.id).catch(() => ({ tier: 'free' }));
    if (!['trial', 'premium'].includes(plan.tier)) {
      return res.status(403).json({ error: 'Quyền Premium đã hết hạn; không thể tiếp tục truy vấn job Premium.' });
    }
  }
  req.upstreamJobId = id;
  req.premium = tier === 'p';
  req.query.kind = kind;

  const wrapMediaUrl = kind === 'music' ? (mediaUrl => {
    const exp = Math.floor(Date.now() / 1000) + 24 * 60 * 60;
    const sig = sign(user.id + '|music-audio|' + mediaUrl + '|' + exp);
    const query = new URLSearchParams({ url: mediaUrl, uid: user.id, exp: String(exp), sig });
    return '/api/music/download?' + query.toString();
  }) : undefined;

  return proxyStatus(req, res, { wrapMediaUrl });
};
