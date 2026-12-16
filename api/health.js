module.exports = async (req, res) => {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  let spaceUrl = null;
  try {
    const parsed = new URL(process.env.ACESTEP_API_URL || '');
    const host = parsed.hostname.toLowerCase();
    const valid = parsed.protocol === 'https:' && host.endsWith('.hf.space') &&
      host !== 'hf.space' && !parsed.username && !parsed.password && !parsed.port &&
      (parsed.pathname === '/' || parsed.pathname === '') && !parsed.search && !parsed.hash;
    if (valid) spaceUrl = parsed.origin;
  } catch {}

  const hfTokenConfigured = Boolean(process.env.HF_TOKEN);
  const musicConfigured = Boolean(spaceUrl && hfTokenConfigured);
  const videoConfigured = Boolean(process.env.WAN_API_URL);
  const videoStatusConfigured = Boolean(process.env.WAN_STATUS_URL);
  let spaceReachable = null;
  let restApiAvailable = null;
  let modelsAvailable = null;

  if (musicConfigured) {
    const headers = {
      Accept: 'application/json',
      Authorization: 'Bearer ' + process.env.HF_TOKEN,
      'X-HF-Authorization': 'Bearer ' + process.env.HF_TOKEN
    };
    try {
      const health = await fetch(spaceUrl + '/health', {
        headers, signal: AbortSignal.timeout(5000), cache: 'no-store'
      });
      spaceReachable = health.ok;
      if (health.ok) {
        const models = await fetch(spaceUrl + '/v1/models', {
          headers, signal: AbortSignal.timeout(7000), cache: 'no-store'
        });
        if (models.ok) {
          const data = await models.json();
          modelsAvailable = Array.isArray(data.models) && data.models.length > 0;
          restApiAvailable = modelsAvailable;
        } else {
          restApiAvailable = false;
          modelsAvailable = false;
        }
      } else {
        restApiAvailable = false;
        modelsAvailable = false;
      }
    } catch {
      spaceReachable = false;
      restApiAvailable = false;
      modelsAvailable = false;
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
    musicProtocol: musicConfigured ? 'rest' : 'not-configured',
    spaceReachable,
    restApiAvailable,
    modelsAvailable,
    music: !musicConfigured
      ? (!spaceUrl ? 'invalid-or-missing-hf-space-url' : 'missing-hf-token')
      : (restApiAvailable ? 'ace-step-rest-api-ready' : 'ace-step-rest-api-not-ready'),
    video: videoConfigured
      ? (videoStatusConfigured ? 'ready-for-async-or-sync' : 'sync-or-async-status-not-configured')
      : 'not-configured',
    message: !musicConfigured
      ? (!spaceUrl
        ? 'ACESTEP_API_URL phải là URL gốc HTTPS dạng https://<owner>-<space>.hf.space.'
        : 'Thiếu HF_TOKEN trong môi trường máy chủ Vercel.')
      : (spaceReachable === false
        ? 'Không truy cập được ACE-Step Space. Kiểm tra Space đang Running, quyền truy cập và HF_TOKEN.'
        : (restApiAvailable
          ? 'Đã kết nối ACE-Step REST API và đọc được danh sách model. Cần chạy thử một job để xác minh MP3.'
          : 'Space truy cập được nhưng REST API hoặc danh sách model chưa sẵn sàng; kiểm tra API/model trên Space.'))
  });
};
