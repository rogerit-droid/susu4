const { getUser, sign, safeEqual } = require('../_lib/auth');
const { DEFAULT_ACESTEP_API_URL } = require('../_lib/provider');

function allowedOrigins() {
  const values = [
    process.env.ACESTEP_API_URL,
    process.env.ACESTEP_ALLOW_PUBLIC_SPACE === 'true' ? DEFAULT_ACESTEP_API_URL : undefined,
    process.env.ACESTEP_PREMIUM_API_URL
  ].filter(Boolean);
  return new Set(values.map(value => {
    try { return new URL(value).origin; } catch { return ''; }
  }).filter(Boolean));
}

function validateAudioUrl(value) {
  try {
    const url = new URL(String(value || ''));
    if (url.protocol !== 'https:' || !allowedOrigins().has(url.origin)) return null;
    if (url.username || url.password || url.hash) return null;
    if (url.pathname === '/v1/audio') {
      const configured = process.env.ACESTEP_API_URL || '';
      let legacyRestOrigin = false;
      try {
        const endpoint = new URL(configured);
        legacyRestOrigin = /\/v1\/music\/generate\/?$/.test(endpoint.pathname);
      } catch { /* Gradio Space base URLs are not legacy REST endpoints. */ }
      return legacyRestOrigin && url.searchParams.get('path') ? url : null;
    }
    if (url.pathname.startsWith('/gradio_api/file=') || url.pathname.startsWith('/file=')) {
      const filePath = decodeURIComponent(url.pathname.slice(url.pathname.indexOf('=') + 1));
      if (!filePath.startsWith('/tmp/') || filePath.includes('..')) return null;
      return url;
    }
    return null;
  } catch { return null; }
}

function safeFilename(value) {
  const base = String(value || 'suno-like-studio-track')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 70) || 'suno-like-studio-track';
  return base + '.mp3';
}

function hasValidSignedAccess(req, url) {
  const uid = String(req.query?.uid || '');
  const exp = Number(req.query?.exp || 0);
  const mac = String(req.query?.sig || '');
  if (!uid || !Number.isSafeInteger(exp) || !mac) return false;
  const now = Math.floor(Date.now() / 1000);
  if (exp < now || exp > now + 24 * 60 * 60) return false;
  const expected = sign(uid + '|music-audio|' + url.toString() + '|' + exp);
  return safeEqual(mac, expected);
}

module.exports = async (req, res) => {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const url = validateAudioUrl(req.query?.url);
  if (!url) return res.status(400).json({ error: 'Audio URL không hợp lệ hoặc không thuộc ACE-Step Space đã cấu hình.' });

  const signedAccess = hasValidSignedAccess(req, url);
  const user = signedAccess ? null : await getUser(req).catch(() => null);
  if (!signedAccess && !user) return res.status(401).json({ error: 'Vui lòng đăng nhập hoặc dùng liên kết MP3 còn hạn.' });

  try {
    const headers = {};
    const isPremium = process.env.ACESTEP_PREMIUM_API_URL &&
      url.origin === new URL(process.env.ACESTEP_PREMIUM_API_URL).origin;
    const token = isPremium
      ? (process.env.ACESTEP_PREMIUM_HF_TOKEN || process.env.ACESTEP_PREMIUM_API_KEY)
      : (process.env.HF_TOKEN || process.env.ACESTEP_API_KEY);
    if (token) {
      headers['X-HF-Authorization'] = 'Bearer ' + token;
    }
    const upstream = await fetch(url.toString(), { headers, signal: AbortSignal.timeout(30000) });
    if (!upstream.ok) {
      return res.status(upstream.status).json({ error: 'Provider không thể tải file audio (HTTP ' + upstream.status + ').' });
    }

    const type = upstream.headers.get('content-type') || 'audio/mpeg';
    if (!/^audio\//i.test(type) && !/^application\/octet-stream/i.test(type)) {
      return res.status(502).json({ error: 'Provider không trả về dữ liệu audio.' });
    }
    const declared = Number(upstream.headers.get('content-length') || 0);
    if (declared > 100 * 1024 * 1024) return res.status(413).json({ error: 'File audio vượt quá 100 MB.' });
    const data = Buffer.from(await upstream.arrayBuffer());
    if (!data.length) return res.status(502).json({ error: 'File audio rỗng.' });
    if (data.length > 100 * 1024 * 1024) return res.status(413).json({ error: 'File audio vượt quá 100 MB.' });

    res.setHeader('Content-Type', type);
    res.setHeader('Content-Length', String(data.length));
    const disposition = req.query?.download === '1' ? 'attachment' : 'inline';
    res.setHeader('Content-Disposition', disposition + '; filename="' + safeFilename(req.query?.name) + '"');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.status(200).send(data);
  } catch (error) {
    return res.status(502).json({
      error: error.name === 'TimeoutError' || error.name === 'AbortError'
        ? 'Tải audio quá thời gian chờ.'
        : 'Không thể tải file audio từ provider.'
    });
  }
};

module.exports.validateAudioUrl = validateAudioUrl;
module.exports.safeFilename = safeFilename;
module.exports.hasValidSignedAccess = hasValidSignedAccess;
