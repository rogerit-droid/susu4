module.exports = async (req, res) => {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const musicUrl = process.env.ACESTEP_API_URL;
  const musicProtocol = process.env.ACESTEP_API_PROTOCOL || 'gradio';
  const musicConfigured = Boolean(musicUrl);
  const videoConfigured = Boolean(process.env.WAN_API_URL);
  const musicStatusConfigured = Boolean(musicConfigured);
  const videoStatusConfigured = Boolean(process.env.WAN_STATUS_URL);
  let spaceReachable = null;

  if (musicConfigured && musicProtocol === 'gradio') {
    try {
      const base = new URL(musicUrl);
      const headers = {};
      const token = process.env.HF_TOKEN;
      if (token) {
        headers.Authorization = 'Bearer ' + token;
        headers['X-HF-Authorization'] = 'Bearer ' + token;
      }
      const response = await fetch(base.origin + '/gradio_api/openapi.json', {
        headers,
        signal: AbortSignal.timeout(5000),
        cache: 'no-store'
      });
      spaceReachable = response.ok;
    } catch {
      spaceReachable = false;
    }
  }

  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json({
    ok: true,
    app: 'Suno Like Studio V2',
    mode: 'free-first',
    musicConfigured,
    videoConfigured,
    musicStatusConfigured,
    videoStatusConfigured,
    musicProtocol: musicConfigured ? musicProtocol : 'not-configured',
    spaceReachable,
    music: musicConfigured ? (musicProtocol === 'gradio' ? 'private-gradio-space' : 'custom-ace-step-endpoint') : 'not-configured',
    video: videoConfigured ? (videoStatusConfigured ? 'ready-for-async-or-sync' : 'sync-or-async-status-not-configured') : 'not-configured',
    message: !musicConfigured
      ? 'Chưa cấu hình ACESTEP_API_URL. Hãy kết nối Space riêng trong Vercel Preview.'
      : (spaceReachable === false
        ? 'Đã có ACESTEP_API_URL nhưng chưa kết nối được Gradio Space. Kiểm tra Space build, quyền riêng tư và HF_TOKEN.'
        : (spaceReachable === true
          ? 'Đã kết nối Gradio Space. Có thể thử tạo một clip nhạc ngắn.'
          : 'Đã cấu hình ACE-Step provider. Hãy thử một tác vụ ngắn để xác nhận.'))
  });
};
