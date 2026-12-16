module.exports = (req, res) => {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  let spaceUrlValid = false;
  try {
    const space = new URL(process.env.ACESTEP_API_URL || '');
    spaceUrlValid = space.protocol === 'https:' &&
      space.hostname === 'ace-music-ace-step-v1-5.hf.space' &&
      (space.pathname === '/' || space.pathname === '');
  } catch {}

  const hfTokenConfigured = Boolean(process.env.HF_TOKEN);
  const musicConfigured = spaceUrlValid && hfTokenConfigured;
  const videoConfigured = Boolean(process.env.WAN_API_URL);
  const musicStatusConfigured = musicConfigured;
  const videoStatusConfigured = Boolean(process.env.WAN_STATUS_URL);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    ok: true,
    app: 'Suno Like Studio V2',
    mode: 'free-first',
    musicConfigured,
    videoConfigured,
    musicStatusConfigured,
    videoStatusConfigured,
    music: musicConfigured
      ? 'gradio-queue-configured-live-generation-not-yet-verified'
      : (!spaceUrlValid ? 'invalid-or-missing-ace-step-space-url' : 'missing-hf-token'),
    video: videoConfigured
      ? (videoStatusConfigured ? 'ready-for-async-or-sync' : 'sync-or-async-status-not-configured')
      : 'not-configured',
    message: musicConfigured
      ? 'Đã cấu hình đúng URL gốc ACE-Step Hugging Face và HF_TOKEN. Cần tạo thử một job để xác nhận Space, quota và MP3.'
      : (!spaceUrlValid
        ? 'ACESTEP_API_URL chưa đúng. Hãy dùng URL gốc https://ace-music-ace-step-v1-5.hf.space, không dùng endpoint Fly.io hoặc thêm /generate.'
        : 'Thiếu HF_TOKEN trong môi trường máy chủ Vercel.')
  });
};
