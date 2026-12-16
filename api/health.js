module.exports = async (req, res) => {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  let spaceUrl = null;
  try {
    const parsed = new URL(process.env.ACESTEP_API_URL || '');
    const host = parsed.hostname.toLowerCase();
    const valid = parsed.protocol === 'https:' &&
      host.endsWith('.hf.space') &&
      host !== 'hf.space' &&
      !parsed.username && !parsed.password &&
      !parsed.port &&
      (parsed.pathname === '/' || parsed.pathname === '') &&
      !parsed.search && !parsed.hash;
    if (valid) spaceUrl = parsed.origin;
  } catch {}

  const hfTokenConfigured = Boolean(process.env.HF_TOKEN);
  const musicConfigured = Boolean(spaceUrl && hfTokenConfigured);
  const videoConfigured = Boolean(process.env.WAN_API_URL);
  const videoStatusConfigured = Boolean(process.env.WAN_STATUS_URL);
  let spaceReachable = null;
  let gradioApiAvailable = null;

  if (musicConfigured) {
    try {
      const headers = { Accept: 'application/json' };
      headers['X-HF-Authorization'] = 'Bearer ' + process.env.HF_TOKEN;
      const response = await fetch(spaceUrl + '/gradio_api/info', {
        method: 'GET',
        headers,
        signal: AbortSignal.timeout(5000),
        cache: 'no-store'
      });
      spaceReachable = response.ok;
      if (response.ok) {
        const info = await response.json();
        gradioApiAvailable = Boolean(info && info.named_endpoints && Object.keys(info.named_endpoints).length);
      }
    } catch {
      spaceReachable = false;
      gradioApiAvailable = false;
    }
  }

  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json({
    ok: true,
    app: 'Suno Like Studio V2',
    mode: 'free-first',
    musicConfigured,
    videoConfigured,
    musicStatusConfigured: musicConfigured,
    videoStatusConfigured,
    musicProtocol: musicConfigured ? 'gradio' : 'not-configured',
    spaceReachable,
    gradioApiAvailable,
    music: !musicConfigured
      ? (!spaceUrl ? 'invalid-or-missing-private-hf-space-url' : 'missing-hf-read-token')
      : (gradioApiAvailable ? 'private-gradio-api-ready' : 'private-gradio-space-not-ready'),
    video: videoConfigured
      ? (videoStatusConfigured ? 'ready-for-async-or-sync' : 'sync-or-async-status-not-configured')
      : 'not-configured',
    message: !musicConfigured
      ? (!spaceUrl
        ? 'ACESTEP_API_URL phải là URL gốc HTTPS dạng https://<owner>-<space>.hf.space.'
        : 'Thiếu HF_TOKEN trong môi trường máy chủ Vercel Preview.')
      : (spaceReachable === false
        ? 'Không truy cập được Space. Kiểm tra Space đang Running, quyền private và HF_TOKEN.'
        : (gradioApiAvailable
          ? 'Đã kết nối Gradio API của ACE-Step Space. Cần chạy thử một job tiếng Việt để xác minh MP3.'
          : 'Space truy cập được nhưng chưa tìm thấy endpoint Gradio; kiểm tra build và API của Space.'))
  });
};
