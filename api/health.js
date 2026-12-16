const { DEFAULT_ACESTEP_API_URL } = require('./_lib/provider');

module.exports = (req, res) => {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const publicSpaceEnabled = process.env.ACESTEP_ALLOW_PUBLIC_SPACE === 'true';
  const musicConfigured = Boolean(process.env.ACESTEP_API_URL || publicSpaceEnabled);
  const videoConfigured = Boolean(process.env.WAN_API_URL);
  const musicStatusConfigured = Boolean(process.env.ACESTEP_STATUS_URL || musicConfigured);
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
    music: musicConfigured ? (process.env.ACESTEP_API_URL ? 'custom-ace-step-endpoint' : 'public-space-explicit-test-only') : 'not-configured',
    video: videoConfigured ? (videoStatusConfigured ? 'ready-for-async-or-sync' : 'sync-or-async-status-not-configured') : 'not-configured',
    message: musicConfigured
      ? (process.env.ACESTEP_API_URL ? 'Backend hoạt động; ACE-Step endpoint tùy chỉnh đã cấu hình. Hãy thử một tác vụ ngắn để xác nhận.' : 'Backend đang bật ACE-Step public Space ở chế độ test có điều kiện. Không dùng cho dịch vụ thương mại nếu chưa được cấp quyền.')
      : 'Backend hoạt động. Chưa cấu hình ACE-Step provider; không có nội dung demo giả và không tự gọi dịch vụ trả phí.'
  });
};
