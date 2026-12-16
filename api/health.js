module.exports = (req, res) => {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const musicConfigured = Boolean(process.env.ACESTEP_API_URL && process.env.HF_TOKEN);
  const videoConfigured = Boolean(process.env.WAN_API_URL);
  const musicStatusConfigured = musicConfigured;
  const videoStatusConfigured = Boolean(process.env.WAN_STATUS_URL);
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    ok: true,
    app: 'Suno Like Studio V2',
    mode: 'free-first',
    musicConfigured, videoConfigured, musicStatusConfigured, videoStatusConfigured,
    music: musicConfigured ? 'gradio-queue-configured-schema-and-generation-not-yet-verified' : 'missing-space-url-or-hf-token',
    video: videoConfigured ? (videoStatusConfigured ? 'ready-for-async-or-sync' : 'sync-or-async-status-not-configured') : 'not-configured',
    message: musicConfigured
      ? 'Đã có URL Space và HF_TOKEN; cần kiểm tra schema Gradio và tạo MP3 thực tế.'
      : 'Backend hoạt động. ACE-Step Gradio cần ACESTEP_API_URL (URL gốc Space) và HF_TOKEN.'
  });
};
