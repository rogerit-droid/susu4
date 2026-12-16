// Proxy image generation from Pollinations (free, no key). Returns the image bytes.
// GET /api/cover?prompt=...&w=1024&h=1024&seed=123
module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const prompt = String(req.query.prompt || 'music album cover, cinematic, 4k').slice(0, 600);
    const w = clamp(req.query.w, 256, 1536, 1024);
    const h = clamp(req.query.h, 256, 1536, 1024);
    const seed = clamp(req.query.seed, 0, 999999, Math.floor(Math.random() * 999999));
    const model = String(req.query.model || 'flux');

    const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=${w}&height=${h}&seed=${seed}&nologo=true&model=${encodeURIComponent(model)}`;

    const upstream = await fetch(url);
    if (!upstream.ok) {
      const t = await upstream.text();
      return res.status(502).json({ error: 'Image generation failed', detail: t.slice(0, 200) });
    }
    const buf = Buffer.from(await upstream.arrayBuffer());
    res.setHeader('Content-Type', upstream.headers.get('content-type') || 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.status(200).send(buf);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error', detail: String(err && err.message || err) });
  }
}

function clamp(v, min, max, def) {
  const n = Number(v);
  if (!Number.isFinite(n)) return def;
  return Math.max(min, Math.min(max, Math.round(n)));
}
