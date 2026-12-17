module.exports = async (req, res) => {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const apiBoxConfigured = Boolean(process.env.API_BOX_API_KEY);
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
  if (!apiBoxConfigured && configured) {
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
  const provider = apiBoxConfigured ? 'api-box' : (configured ? 'gradio' : 'not-configured');
  return res.status(200).json({
    ok: true,
    app: 'Suno Like Studio V2',
    musicConfigured: apiBoxConfigured || configured,
    musicProtocol: provider,
    apiBoxConfigured,
    spaceReachable,
    gradioApiAvailable,
    gradioEndpointCount: endpointCount,
    diagnostic,
    music: apiBoxConfigured ? 'api-box-ready' : (!configured ? 'missing-provider-configuration' : (gradioApiAvailable ? 'gradio-api-ready' : 'gradio-space-not-ready')),
    message: apiBoxConfigured
      ? 'Đã cấu hình API.box phía máy chủ. Cần chạy thử một job để xác minh MP3.'
      : (!configured
        ? 'Cấu hình API_BOX_API_KEY hoặc ACESTEP_API_URL và HF_TOKEN trong Vercel.'
        : (gradioApiAvailable
          ? 'Đã kết nối Gradio API của ACE-Step Space. Cần chạy thử một job để xác minh MP3.'
          : 'Không đọc được Gradio API info. Kiểm tra Space đang Running, quyền truy cập và HF_TOKEN.'))
  });
};
