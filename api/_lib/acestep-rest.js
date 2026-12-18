const { downloadAndStoreAudio } = require('./gradio');

function send(res, status, body) {
  return res.status(status).setHeader('Content-Type', 'application/json; charset=utf-8').send(JSON.stringify(body));
}
function headers(token, extra = {}) {
  const result = { Accept: 'application/json', ...extra };
  if (token) result.Authorization = 'Bearer ' + token;
  return result;
}
function safeText(value, fallback) {
  if (typeof value !== 'string' || !value.trim()) return fallback;
  return value.replace(/[\r\n\t]+/g, ' ').slice(0, 500);
}
function validateEndpoint(value) {
  const base = new URL(value || '');
  if (
    base.protocol !== 'https:' ||
    base.username || base.password || base.port ||
    (base.pathname !== '/' && base.pathname !== '') ||
    base.search || base.hash
  ) {
    throw new Error('FREE_MUSIC_API_URL phải là URL gốc HTTPS, ví dụ https://ace-step-cua-ban.onrender.com');
  }
  return base;
}
async function jsonResponse(response, label) {
  const raw = await response.text();
  let data;
  try { data = JSON.parse(raw); }
  catch { throw new Error(label + ': server không trả JSON hợp lệ (HTTP ' + response.status + ').'); }
  if (!response.ok) {
    throw new Error(safeText(data.detail || data.error || data.message, label + ' HTTP ' + response.status));
  }
  return data;
}
function buildPayload(payload, model) {
  const body = {
    caption: [String(payload.prompt || '').trim(), String(payload.style || payload.tags || '').trim()].filter(Boolean).join(', '),
    lyrics: String(payload.lyrics || ''),
    thinking: true,
    vocal_language: String(payload.vocal_language || payload.language || 'vi'),
    audio_format: 'mp3',
    audio_duration: Math.max(10, Math.min(180, Number(payload.duration) || 30)),
    batch_size: 1,
    inference_steps: 8,
    use_random_seed: true
  };
  if (model) body.model = model;
  if (payload.bpm || payload.tempo) body.bpm = Number(payload.bpm || payload.tempo);
  if (payload.instrumental || String(payload.vocal || '').toLowerCase() === 'instrumental') {
    body.caption = [body.caption, 'instrumental, no vocals'].filter(Boolean).join(', ');
    body.lyrics = '';
  }
  const vocal = String(payload.vocal || '').toLowerCase();
  if (vocal === 'female' || vocal === 'male' || vocal === 'duet') {
    body.caption = [body.caption, ({ female: 'female lead vocal', male: 'male lead vocal', duet: 'male and female duet vocals' })[vocal]].filter(Boolean).join(', ');
  }
  return body;
}
function extractAudioPath(data, baseUrl, allowExternal = false) {
  const result = data && data.result;
  const candidate = result && (
    result.first_audio_path ||
    (Array.isArray(result.audio_paths) && result.audio_paths[0]) ||
    result.audio_url || result.url
  );
  if (typeof candidate !== 'string' || !candidate.trim()) return null;
  try {
    const url = new URL(candidate, baseUrl);
    if (url.protocol !== 'https:') return null;
    if (!allowExternal && url.hostname !== new URL(baseUrl).hostname) return null;
    if (url.pathname !== '/v1/audio' && !/\.(mp3|wav|flac)(?:$|[?#])/i.test(url.pathname)) return null;
    return url.toString();
  } catch { return null; }
}
async function proxyRestGenerate(req, res, options) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  if (!options.baseUrl) return send(res, 503, { error: 'Thiếu FREE_MUSIC_API_URL trong môi trường máy chủ Vercel.' });
  let base;
  try { base = validateEndpoint(options.baseUrl); }
  catch (error) { return send(res, 500, { error: error.message }); }
  const payload = req.body || {};
  if (typeof payload.prompt !== 'string' || !payload.prompt.trim()) return send(res, 400, { error: 'Thiếu prompt.' });
  try {
    const response = await fetch(new URL('/v1/music/generate', base), {
      method: 'POST',
      headers: headers(options.token, { 'Content-Type': 'application/json' }),
      body: JSON.stringify(buildPayload(payload, options.model)),
      signal: AbortSignal.timeout(25000)
    });
    const data = await jsonResponse(response, 'ACE-Step generate');
    const jobId = data.job_id || data.task_id || data.id;
    if (!jobId) throw new Error('ACE-Step không trả job_id. Kiểm tra endpoint tự host.');
    return send(res, 202, {
      job_id: options.wrapJob(JSON.stringify({ provider: 'acestep-rest', jobId: String(jobId), model: options.model || null })),
      status: data.status || 'queued',
      provider: 'ACE-Step (self-host)',
      model: options.model || null
    });
  } catch (error) {
    return send(res, 502, { error: safeText(error.message, 'Không thể gửi tác vụ đến ACE-Step REST API.') });
  }
}
async function proxyRestStatus(req, res, options) {
  if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed' });
  try {
    const job = JSON.parse(options.upstreamJobId || '{}');
    if (!job.jobId) throw new Error('ACE-Step job ID không hợp lệ.');
    const base = validateEndpoint(options.baseUrl);
    const response = await fetch(new URL('/v1/jobs/' + encodeURIComponent(job.jobId), base), {
      headers: headers(options.token),
      signal: AbortSignal.timeout(20000)
    });
    const data = await jsonResponse(response, 'ACE-Step status');
    const status = String(data.status || 'processing').toLowerCase();
    if (status === 'failed' || status === 'error') {
      const detail = data.error && (data.error.message || data.error.detail || data.error);
      throw new Error(safeText(detail, safeText(data.status_message, 'ACE-Step báo tác vụ thất bại nhưng không cung cấp nội dung lỗi. Kiểm tra log server tự host.')));
    }
    if (status !== 'succeeded' && status !== 'completed') {
      return send(res, 200, { status: status === 'queued' ? 'queued' : 'processing', queue_position: data.queue_position, eta_seconds: data.eta_seconds });
    }
    const audioUrl = extractAudioPath(data, base, true);
    if (!audioUrl) throw new Error('ACE-Step báo thành công nhưng không trả audio path hợp lệ.');
    const stored = await downloadAndStoreAudio(audioUrl, {
      ...options,
      baseUrl: base.origin,
      allowAnyAudioHost: true,
      jobId: options.jobId,
      userId: options.userId
    });
    return send(res, 200, { status: 'completed', url: stored.url, audio_url: stored.url, storage_path: stored.storagePath, provider: 'ACE-Step (self-host)' });
  } catch (error) {
    return send(res, 502, { status: 'failed', error: safeText(error.message, 'Không thể kiểm tra trạng thái ACE-Step.') });
  }
}
module.exports = { validateEndpoint, buildPayload, extractAudioPath, proxyRestGenerate, proxyRestStatus };
