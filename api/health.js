module.exports = (req, res) => {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const musicConfigured = Boolean(process.env.ACESTEP_API_URL);
  const videoConfigured = Boolean(process.env.WAN_API_URL);
  const musicStatusConfigured = Boolean(process.env.ACESTEP_STATUS_URL);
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
    music: musicConfigured ? (musicStatusConfigured ? 'ready-for-async-or-sync' : 'sync-or-async-status-not-configured') : 'not-configured',
    video: videoConfigured ? (videoStatusConfigured ? 'ready-for-async-or-sync' : 'sync-or-async-status-not-configured') : 'not-configured',
    message: musicConfigured
      ? 'Backend hoạt động; đã có cấu hình provider nhạc. Hãy thử một tác vụ ngắn để xác nhận endpoint/model.'
      : 'Backend hoạt động. Chưa cấu hình ACE-Step provider; không có nội dung demo giả và không tự gọi dịch vụ trả phí.'
  });
};
