function validRoot(value) {
  try {
    const url = new URL(value || '');
    return url.protocol === 'https:' && !url.username && !url.password && !url.port &&
      (url.pathname === '/' || url.pathname === '') && !url.search && !url.hash ? url.origin : null;
  } catch { return null; }
}

module.exports = async (req, res) => {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const apiboxConfigured = Boolean(process.env.API_BOX_API_KEY);
  const freeEndpoint = validRoot(process.env.FREE_MUSIC_API_URL);
  const freeConfigured = Boolean(freeEndpoint);

  let spaceUrl = null;
  try {
    const parsed = new URL(process.env.ACESTEP_API_URL || '');
    const host = parsed.hostname.toLowerCase();
    const valid = parsed.protocol === 'https:' && host.endsWith('.hf.space') && host !== 'hf.space' &&
      !parsed.username && !parsed.password && !parsed.port &&
      (parsed.pathname === '/' || parsed.pathname === '') && !parsed.search && !parsed.hash;
    if (valid) spaceUrl = parsed.origin;
  } catch {}
  const gradioConfigured = Boolean(spaceUrl && process.env.HF_TOKEN);
  let spaceReachable = null, gradioApiAvailable = null, endpointCount = 0, diagnostic = null;
  if (!apiboxConfigured && gradioConfigured) {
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
  const musicProvider = apiboxConfigured ? 'apibox' : (freeConfigured ? 'acestep-rest' : (gradioConfigured ? 'gradio' : 'not-configured'));
  return res.status(200).json({
    ok: true,
    app: 'Suno Like Studio V2',
    musicConfigured: apiboxConfigured || freeConfigured || gradioConfigured,
    musicProvider,
    musicProtocol: apiboxConfigured ? 'apibox' : (freeConfigured ? 'acestep-rest' : (gradioConfigured ? 'gradio' : 'not-configured')),
    apiboxConfigured,
    freeMusicConfigured: freeConfigured,
    freeMusicProvider: freeConfigured ? 'acestep-rest' : 'not-configured',
    freeMusic: freeConfigured ? 'self-host-ready' : 'missing-free-music-api-url',
    freeMonthlyQuota: Math.max(1, Number(process.env.FREE_MONTHLY_QUOTA) || 10),
    freeMaxDurationSec: Math.max(10, Math.min(180, Number(process.env.FREE_MAX_DURATION_SEC) || 120)),
    spaceReachable,
    gradioApiAvailable,
    gradioEndpointCount: endpointCount,
    diagnostic,
    music: apiboxConfigured ? 'apibox-ready' : (freeConfigured ? 'free-self-host-ready' : (!gradioConfigured ? 'missing-provider-configuration' : (gradioApiAvailable ? 'gradio-api-ready' : 'gradio-space-not-ready'))),
    message: apiboxConfigured
      ? 'Đã cấu hình API.box (Suno V6/V6_MINI) cho gói Premium; model ACE-Step miễn phí dùng endpoint tự host.'
      : (freeConfigured
        ? 'Đã cấu hình ACE-Step REST tự host cho tài khoản miễn phí. Cần chạy thử một job để xác minh MP3.'
        : 'Đặt FREE_MUSIC_API_URL cho model miễn phí và/hoặc API_BOX_API_KEY cho Suno V6.')
  });
};
