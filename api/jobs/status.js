const { proxyGradioStatus } = require('../_lib/gradio');
const { proxyRestStatus } = require('../_lib/acestep-rest');
const { status: apiBoxStatus } = require('../_lib/apibox');
const { proxyStatus } = require('../_lib/provider');
const { getUser, sign, safeEqual } = require('../_lib/auth');

let finish = null;
try { ({ finish } = require('../_lib/credits')); } catch { finish = null; }

module.exports = async (req, res) => {
  const user = await getUser(req).catch(() => null);
  if (!user) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });

  // Preserve the existing Wan/video status adapter unchanged.
  if (req.query?.kind === 'video') return proxyStatus(req, res);

  const parts = String(req.query?.jobId || '').split('~');
  const [encoded, tier] = parts;
  const legacy = parts.length === 3;
  const reservationId = legacy ? '' : (parts[2] === '-' ? '' : parts[2]);
  const mac = legacy ? parts[2] : parts[3];
  const expected = legacy ? sign(user.id + '|' + tier + '|' + encoded) : sign(user.id + '|' + tier + '|' + encoded + '|' + (parts[2] || ''));
  if (!encoded || !mac || (!legacy && parts.length !== 4) || !['f', 'p'].includes(tier) || !safeEqual(mac, expected)) {
    return res.status(403).json({ error: 'Job không thuộc tài khoản này.' });
  }
  let job;
  try { job = Buffer.from(encoded, 'base64url').toString('utf8'); JSON.parse(job); }
  catch { return res.status(400).json({ error: 'Job ID không hợp lệ.' }); }

  let parsed;
  try { parsed = JSON.parse(job); } catch { parsed = null; }
  if (parsed && parsed.provider === 'apibox') {
    if (!process.env.API_BOX_API_KEY) return res.status(503).json({ status: 'failed', error: 'Thiếu API_BOX_API_KEY trong môi trường máy chủ Vercel.' });
    return apiBoxStatus(req, res, {
      apiKey: process.env.API_BOX_API_KEY,
      taskId: parsed.taskId,
      model: parsed.model,
      onTerminal: (reservationId && finish) ? success => finish(user.id, reservationId, success) : null
    });
  }
  if (parsed && parsed.provider === 'acestep-rest') {
    const baseUrl = process.env.FREE_MUSIC_API_URL;
    if (!baseUrl) return res.status(503).json({ status: 'failed', error: 'Thiếu FREE_MUSIC_API_URL trong môi trường máy chủ Vercel.' });
    return proxyRestStatus(req, res, {
      baseUrl,
      token: process.env.FREE_MUSIC_API_TOKEN || process.env.HF_TOKEN || '',
      upstreamJobId: job,
      jobId: encoded,
      userId: user.id
    });
  }

  const prefix = tier === 'p' ? 'ACESTEP_PREMIUM_' : 'ACESTEP_';
  return proxyGradioStatus(req, res, {
    baseUrl: process.env[prefix + 'API_URL'] || process.env.ACESTEP_API_URL,
    token: process.env.HF_TOKEN,
    upstreamJobId: job,
    jobId: encoded,
    userId: user.id
  });
};
