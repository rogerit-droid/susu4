module.exports = async (req, res) => {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const apiboxConfigured = Boolean(process.env.API_BOX_API_KEY);
  let spaceUrl = null;
  try {
    const parsed = new URL(process.env.ACESTEP_API_URL || '');
    const host = parsed.hostname.toLowerCase();
    const valid = parsed.protocol === 'https:' && host.endsWith('.hf.space') && host !== 'hf.space' &&
      !parsed.username && !parsed.password && !parsed.port &&
      (parsed.pathname === '/' || parsed.pathname === '') && !parsed.search && !parsed.hash;
    if (valid) spaceUrl = parsed.origin;
  } catch {}
  const configured = Boolean(spaceUrl && process.env.HF_TOKEN);
  let spaceReachable = null, gradioApiAvailable = null, endpointCount = 0, diagnostic = null;
  if (!apiboxConfigured && configured) {
    try {
      const headers = {
        Accept: 'application/json',
        Authorization: 'Bearer ' + process.env.HF_TOKEN,
        'X-HF-Authorization': 'Bearer ' + process.env.HF_TOKEN
      };
      const response = await fetch(spaceUrl + '/gradio_api/info', {
        headers, signal: AbortSignal.timeout(8000), cache: 'no-store'
      });
      spaceReachable = response.ok;
      if (response.ok) {
        const info = await response.json();
        endpointCount = info && info.named_endpoints ? Object.keys(info.named_endpoints).length : 0;
        gradioApiAvailable = endpointCount > 0;
      } else {
        diagnostic = 'Gradio info HTTP ' + response.status;
        gradioApiAvailable = false;
      }
    } catch (error) {
      spaceReachable = false;
      gradioApiAvailable = false;
      diagnostic = error && error.name === 'AbortError' ? 'Gradio info timeout' : 'Không kết nối được Gradio Space';
    }
  }
  res.setHeader('Cache-Control', 'no-store');
  const musicProvider = apiboxConfigured ? 'apibox' : (configured ? 'gradio' : 'not-configured');
  return res.status(200).json({
    ok: true,
    app: 'Suno Like Studio V2',
    musicConfigured: apiboxConfigured || configured,
    musicProvider,
    musicProtocol: apiboxConfigured ? 'apibox' : (configured ? 'gradio' : 'not-configured'),
    apiboxConfigured,
    spaceReachable,
    gradioApiAvailable,
    gradioEndpointCount: endpointCount,
    diagnostic,
    music: apiboxConfigured ? 'apibox-ready' : (!configured ? 'missing-space-url-or-hf-token' : (gradioApiAvailable ? 'gradio-api-ready' : 'gradio-space-not-ready')),
    message: apiboxConfigured
      ? 'Đã cấu hình API.box (Suno V6/V6_MINI). Tạo nhạc dùng API.box; ACE-Step Gradio là phương án dự phòng.'
      : (!configured
        ? 'Kiểm tra ACESTEP_API_URL và HF_TOKEN trong Vercel Production. Để dùng Suno v6-mini thật, hãy đặt API_BOX_API_KEY.'
        : (gradioApiAvailable
          ? 'Đã kết nối Gradio API của ACE-Step Space. Cần chạy thử một job để xác minh MP3.'
          : 'Không đọc được Gradio API info. Kiểm tra Space đang Running, quyền truy cập và HF_TOKEN.'))
  });
};
