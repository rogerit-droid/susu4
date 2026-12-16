// Allow long lyrics and style descriptions while retaining a defensive request-size ceiling.
const MAX_BODY = 4 * 1024 * 1024;
const DEFAULT_ACESTEP_API_URL = 'https://ace-music-ace-step-v1-5.hf.space/v1/music/generate';

function send(res, status, body) {
  res.status(status).setHeader('Content-Type', 'application/json; charset=utf-8').send(JSON.stringify(body));
}
function isAllowedUrl(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' || (process.env.NODE_ENV !== 'production' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1'));
  } catch { return false; }
}
async function readJson(req) {
  if (req.body && typeof req.body === 'object') {
    const size = Buffer.byteLength(JSON.stringify(req.body), 'utf8');
    if (size > MAX_BODY) throw new Error('Request body quá lớn (tối đa 4 MB).');
    return req.body;
  }
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > MAX_BODY) throw new Error('Request body quá lớn.');
  }
  return raw ? JSON.parse(raw) : {};
}
function mediaUrl(data) {
  // Accept common wrapper/ACE-Step response shapes without trusting arbitrary values.
  const candidates = [
    typeof data === 'string' ? data : null,
    data?.url, data?.audio_url, data?.audioUrl, data?.video_url, data?.videoUrl,
    data?.output_url, data?.file_url, data?.file,
    data?.data?.url, data?.data?.audio_url, data?.data?.audioUrl,
    data?.data?.video_url, data?.data?.file_url,
    data?.result?.url, data?.result?.audio_url, data?.result?.audioUrl, data?.result?.first_audio_path, data?.result?.audio_paths?.[0], data?.result?.second_audio_path,
    data?.result?.video_url, data?.output?.url, data?.output?.audio_url,
    data?.output?.[0], data?.data?.[0]?.url, data?.data?.[0]?.audio_url,
    data?.outputs?.[0]?.url, data?.outputs?.[0]?.audio_url,
    data?.audios?.[0]?.url, data?.files?.[0]?.url
  ];
  return candidates.find(v => typeof v === 'string' && (/^https:\/\//i.test(v) || v.startsWith('/v1/audio?'))) || null;
}
function safeProviderError(data, fallback) {
  const value = data?.detail || data?.message || data?.error || data?.errors?.[0]?.message;
  if (typeof value !== 'string') return fallback;
  // Avoid returning arbitrarily large provider payloads or stack traces to the browser.
  return value.replace(/[\r\n\t]+/g, ' ').slice(0, 500) || fallback;
}
async function proxyGenerate(req, res, kind, opts = {}) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  const env = opts.env || (kind === 'music'
    ? { url: process.env.ACESTEP_API_URL || (process.env.ACESTEP_ALLOW_PUBLIC_SPACE === 'true' ? DEFAULT_ACESTEP_API_URL : undefined), key: process.env.ACESTEP_API_KEY || process.env.HF_TOKEN }
    : { url: process.env.WAN_API_URL, key: process.env.WAN_API_KEY });
  if (!env.url) return send(res, 503, {
    error: kind === 'music'
      ? 'ACE-Step chưa được cấu hình. V2 không có endpoint AI cloud miễn phí mặc định; hãy thêm ACESTEP_API_URL trong Vercel.'
      : 'Wan video chưa được cấu hình. Không có provider video AI miễn phí ổn định được bật mặc định; hãy thêm WAN_API_URL khi có endpoint hợp lệ.'
  });
  if (!isAllowedUrl(env.url)) return send(res, 500, { error: 'Provider URL phải là HTTPS hợp lệ.' });
  let payload;
  try { payload = await readJson(req); }
  catch (e) { return send(res, 400, { error: e.message || 'JSON không hợp lệ.' }); }
  if (!payload || typeof payload.prompt !== 'string' || !payload.prompt.trim()) return send(res, 400, { error: 'Thiếu prompt.' });
  // Translate the Studio's neutral payload into ACE-Step 1.5's native REST contract.
  if (kind === 'music' && opts.nativeAceStep !== false) {
    payload = {
      caption: [payload.prompt, payload.style || payload.tags].filter(Boolean).join(', '),
      lyrics: payload.instrumental ? '[Instrumental]' : (payload.lyrics || ''),
      instrumental: Boolean(payload.instrumental),
      audio_duration: Math.max(10, Math.min(600, Number(payload.duration) || 180)),
      vocal_language: payload.vocal_language || 'vi',
      audio_format: 'mp3',
      thinking: false,
      use_format: false,
      batch_size: 1,
      inference_steps: 8
    };
  }
  // Server decides model; never trust a model name sent by the browser.
  if (opts.env) { payload = { ...payload }; for (const k of ['model', 'model_name', 'model_path', 'tier']) delete payload[k]; if (env.model) payload.model = env.model; }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 55000);
  try {
    const headers = { 'Content-Type': 'application/json', 'Accept': 'application/json' };
    if (env.key) headers.Authorization = `Bearer ${env.key}`;
    const upstream = await fetch(env.url, { method: 'POST', headers, body: JSON.stringify(payload), signal: controller.signal });
    const raw = await upstream.text();
    let data;
    try { data = JSON.parse(raw); } catch { data = { raw: raw.slice(0, 1500) }; }
    if (!upstream.ok) return send(res, upstream.status >= 400 && upstream.status < 600 ? upstream.status : 502, { error: safeProviderError(data, `Provider trả HTTP ${upstream.status}`) });
    const url = mediaUrl(data);
    if (url) return send(res, 200, { url: url.startsWith('/') ? new URL(url, env.url).toString() : url, status: 'completed', provider: kind === 'music' ? 'ACE-Step' : 'Wan' });
    const jobId = data?.job_id || data?.task_id || data?.id || data?.data?.job_id || data?.data?.task_id;
    if (jobId && String(jobId).length <= 200) return send(res, 202, { job_id: opts.wrapJob ? opts.wrapJob(String(jobId)) : String(jobId), status: data.status || 'queued', provider: kind === 'music' ? 'ACE-Step' : 'Wan' });
    return send(res, 502, { error: 'Provider đã phản hồi nhưng định dạng chưa tương thích. Adapter cần trả URL audio/video hoặc job_id/task_id.' });
  } catch (e) {
    const message = e.name === 'AbortError' ? 'Provider quá thời gian chờ. Hãy dùng provider hỗ trợ job bất đồng bộ hoặc tăng timeout ở dịch vụ inference.' : (e.message || 'Không thể kết nối provider.');
    return send(res, 502, { error: message });
  } finally { clearTimeout(timer); }
}
async function proxyStatus(req, res) {
  if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed' });
  const kind = req.query?.kind === 'video' ? 'video' : 'music';
  const jobId = String(req.query?.jobId || '');
  if (!jobId || jobId.length > 200) return send(res, 400, { error: 'jobId không hợp lệ.' });
  let statusUrl = kind === 'music' ? process.env.ACESTEP_STATUS_URL : process.env.WAN_STATUS_URL;
  // ACE-Step's documented native status route is GET /v1/jobs/{job_id}.
  const musicApiUrl = process.env.ACESTEP_API_URL || (process.env.ACESTEP_ALLOW_PUBLIC_SPACE === 'true' ? DEFAULT_ACESTEP_API_URL : undefined);
  if (!statusUrl && kind === 'music' && musicApiUrl) {
    const base = new URL(musicApiUrl);
    base.pathname = base.pathname.replace(/\/v1\/music\/generate\/?$/, '').replace(/\/$/, '');
    statusUrl = base.toString().replace(/\/$/, '') + '/v1/jobs/{job_id}';
  }
  let key = kind === 'music' ? (process.env.ACESTEP_API_KEY || process.env.HF_TOKEN) : process.env.WAN_API_KEY;
  if (req.premium && kind === 'music') {
    statusUrl = process.env.ACESTEP_PREMIUM_STATUS_URL;
    key = process.env.ACESTEP_PREMIUM_API_KEY;
  } else if (req.premium && kind === 'video') {
    statusUrl = process.env.WAN_PREMIUM_STATUS_URL;
    key = process.env.WAN_PREMIUM_API_KEY;
  }
  if (!statusUrl || !isAllowedUrl(statusUrl)) return send(res, 503, { error: 'Provider chưa cấu hình status endpoint HTTPS.' });
  const upstreamId = req.upstreamJobId || jobId;
  const u = new URL(statusUrl.replace('{job_id}', encodeURIComponent(upstreamId)));
  if (!statusUrl.includes('{job_id}')) u.searchParams.set('job_id', upstreamId);
  try {
    const headers = { Accept: 'application/json' }; if (key) headers.Authorization = `Bearer ${key}`;
    const r = await fetch(u.toString(), { headers, signal: AbortSignal.timeout(15000) });
    const raw = await r.text(); let data; try { data = JSON.parse(raw); } catch { data = { raw: raw.slice(0,1000) }; }
    if (!r.ok) return send(res, r.status, { error: safeProviderError(data, `Status provider HTTP ${r.status}`) });
    const url = mediaUrl(data);
    const status = String(data.status || data.state || (url ? 'completed' : 'processing')).toLowerCase();
    const resolved = url ? (url.startsWith('/') ? new URL(url, statusUrl.replace('{job_id}', encodeURIComponent(upstreamId))).toString() : url) : null;
    return send(res, 200, { status, url: resolved, error: data.error || data.message || null });
  } catch (e) { return send(res, 502, { error: e.message || 'Không thể kiểm tra trạng thái job.' }); }
}
module.exports = { send, proxyGenerate, proxyStatus, isAllowedUrl, DEFAULT_ACESTEP_API_URL };
