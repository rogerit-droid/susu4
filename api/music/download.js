const { getUser } = require('../_lib/auth');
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
    if (url.pathname !== '/v1/audio' || !url.searchParams.get('path')) return null;
    if (url.username || url.password || url.hash) return null;
    return url;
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

module.exports = async (req, res) => {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const user = await getUser(req).catch(() => null);
  if (!user) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });

  const url = validateAudioUrl(req.query?.url);
  if (!url) return res.status(400).json({ error: 'Audio URL không hợp lệ hoặc không thuộc ACE-Step provider đã cấu hình.' });

  try {
    const headers = {};
    const isPremium = process.env.ACESTEP_PREMIUM_API_URL &&
      url.origin === new URL(process.env.ACESTEP_PREMIUM_API_URL).origin;
    const key = isPremium
      ? process.env.ACESTEP_PREMIUM_API_KEY
      : (process.env.ACESTEP_API_KEY || process.env.HF_TOKEN);
    if (key) headers.Authorization = 'Bearer ' + key;
    const upstream = await fetch(url.toString(), { headers, signal: AbortSignal.timeout(30000) });
    if (!upstream.ok) {
      return res.status(upstream.status).json({ error: 'Provider không thể tải file audio (HTTP ' + upstream.status + ').' });
    }

    const type = upstream.headers.get('content-type') || 'audio/mpeg';
    if (!/^audio\/|^application\/octet-stream/i.test(type)) {
      return res.status(502).json({ error: 'Provider không trả về dữ liệu audio.' });
    }
    const declared = Number(upstream.headers.get('content-length') || 0);
    if (declared > 100 * 1024 * 1024) {
      return res.status(413).json({ error: 'File audio vượt quá 100 MB.' });
    }
    const data = Buffer.from(await upstream.arrayBuffer());
    if (!data.length) return res.status(502).json({ error: 'File audio rỗng.' });
    if (data.length > 100 * 1024 * 1024) return res.status(413).json({ error: 'File audio vượt quá 100 MB.' });

    res.setHeader('Content-Type', type);
    res.setHeader('Content-Length', String(data.length));
    res.setHeader('Content-Disposition', 'attachment; filename="' + safeFilename(req.query?.name) + '"');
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
