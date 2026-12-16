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

function providerBaseUrl(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error('Hugging Face Space URL phải là HTTPS hợp lệ.');
  }
  return url.origin;
}

function gradioAuthHeaders(token) {
  const headers = { Accept: 'application/json, text/event-stream' };
  if (token) {
    headers.Authorization = 'Bearer ' + token;
    headers['X-HF-Authorization'] = 'Bearer ' + token;
  }
  return headers;
}

function parseSse(raw) {
  const events = [];
  for (const block of String(raw || '').split(/\r?\n\r?\n/)) {
    let event = 'message';
    const dataLines = [];
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
    }
    if (!dataLines.length) continue;
    const value = dataLines.join('\n');
    let data = value;
    try { data = JSON.parse(value); } catch { /* provider may send plain text */ }
    events.push({ event, data });
  }
  return events;
}

function gradioFileFromResult(data) {
  const outputs = Array.isArray(data) ? data : (Array.isArray(data?.data) ? data.data : []);
  const file = outputs.find(item =>
    item && typeof item === 'object' &&
    (typeof item.url === 'string' || typeof item.path === 'string') &&
    (item.mime_type?.startsWith('audio/') || /\.mp3(?:$|\?)/i.test(item.orig_name || item.path || item.url))
  ) || outputs.find(item => item && typeof item === 'object' && typeof item.url === 'string');
  const metadata = outputs.find(item => item && typeof item === 'object' && item !== file && !item.url && !item.path) || null;
  return { file, metadata };
}

function makeGradioInput(payload) {
  let prompt = String(payload.prompt || '').trim();
  let lyrics = String(payload.lyrics || '').trim();
  const style = String(payload.style || payload.tags || '').trim();
  const voiceLabel = ({ female: 'female lead vocal', male: 'male lead vocal', duet: 'male and female duet vocals' })[String(payload.vocal || '').toLowerCase()] || '';
  const styleWithVoice = [style, voiceLabel].filter(Boolean).join(', ');
  let promptRoutedToLyrics = false;

  // ACE-Step's native caption field is limited to 512 chars. Studio users
  // sometimes paste a complete Vietnamese lyric into the prompt field.
  if (!lyrics && prompt.length > 500) {
    lyrics = prompt;
    prompt = styleWithVoice || 'Vietnamese acoustic ballad with expressive lead vocal';
    promptRoutedToLyrics = true;
  }
  if (prompt.length > 500) throw new Error('Mô tả nhạc vượt giới hạn 500 ký tự của ACE-Step.');
  if (style.length > 300) throw new Error('Phong cách / Tags vượt giới hạn 300 ký tự.');
  if (lyrics.length > 4096) throw new Error('Lời bài hát vượt giới hạn 4096 ký tự của ACE-Step.');

  return {
    data: [
      prompt,
      promptRoutedToLyrics ? '' : styleWithVoice,
      lyrics,
      Math.max(10, Math.min(180, Number(payload.duration) || 20)),
      payload.vocal_language || 'vi',
      Boolean(payload.instrumental)
    ],
    promptRoutedToLyrics
  };
}

async function proxyGradioGenerate(req, res, env, payload, opts = {}) {
  let base;
  try { base = providerBaseUrl(env.url); }
  catch (error) { return send(res, 500, { error: error.message }); }

  let input;
  try { input = makeGradioInput(payload); }
  catch (error) { return send(res, 400, { error: error.message }); }

  const token = env.token || env.key;
  const headers = { ...gradioAuthHeaders(token), 'Content-Type': 'application/json' };
  try {
    const response = await fetch(base + '/gradio_api/call/generate', {
      method: 'POST',
      headers,
      body: JSON.stringify({ data: input.data }),
      signal: AbortSignal.timeout(20000)
    });
    const raw = await response.text();
    let data;
    try { data = JSON.parse(raw); } catch { data = { detail: raw.slice(0, 800) }; }
    if (!response.ok) {
      return send(res, response.status, {
        error: safeProviderError(data, 'Hugging Face Space trả HTTP ' + response.status)
      });
    }

    const eventId = data.event_id || data.eventId;
    if (typeof eventId !== 'string' || !eventId || eventId.length > 200) {
      return send(res, 502, { error: 'Gradio Space không trả event_id hợp lệ.' });
    }
    return send(res, 202, {
      job_id: opts.wrapJob ? opts.wrapJob(eventId) : eventId,
      status: 'queued',
      provider: 'ACE-Step 1.5',
      protocol: 'gradio',
      prompt_routed_to_lyrics: input.promptRoutedToLyrics
    });
  } catch (error) {
    return send(res, 502, {
      error: error.name === 'TimeoutError' || error.name === 'AbortError'
        ? 'Không thể gửi yêu cầu đến ACE-Step Space trong thời gian cho phép.'
        : 'Không thể kết nối ACE-Step Space.'
    });
  }
}

async function proxyGradioStatus(req, res, baseUrl, token, upstreamId, opts = {}) {
  let base;
  try { base = providerBaseUrl(baseUrl); }
  catch (error) { return send(res, 500, { error: error.message }); }

  try {
    const response = await fetch(
      base + '/gradio_api/call/generate/' + encodeURIComponent(upstreamId),
      {
        headers: gradioAuthHeaders(token),
        signal: AbortSignal.timeout(50000)
      }
    );
    const raw = await response.text();
    if (!response.ok) {
      let body;
      try { body = JSON.parse(raw); } catch { body = { detail: raw }; }
      return send(res, response.status, {
        error: safeProviderError(body, 'Không truy vấn được job ACE-Step (HTTP ' + response.status + ').')
      });
    }

    const events = parseSse(raw);
    const errorEvent = events.find(item => item.event === 'error');
    if (errorEvent) {
      const detail = typeof errorEvent.data === 'string'
        ? errorEvent.data
        : (errorEvent.data?.message || errorEvent.data?.error || 'ACE-Step generation failed.');
      return send(res, 200, { status: 'failed', error: String(detail).slice(0, 500) });
    }

    const complete = [...events].reverse().find(item => item.event === 'complete');
    if (complete) {
      const { file, metadata } = gradioFileFromResult(complete.data);
      if (!file) return send(res, 502, { error: 'ACE-Step hoàn tất nhưng không trả file MP3.' });
      let fileUrl = file.url;
      if (!fileUrl && file.path) {
        fileUrl = '/gradio_api/file=' + encodeURIComponent(file.path);
      }
      const resolved = fileUrl && fileUrl.startsWith('http')
        ? fileUrl
        : (fileUrl ? base + (fileUrl.startsWith('/') ? fileUrl : '/' + fileUrl) : null);
      if (!resolved || new URL(resolved).origin !== base) {
        return send(res, 502, { error: 'URL file MP3 của Gradio không hợp lệ.' });
      }
      const outputUrl = opts.wrapMediaUrl ? opts.wrapMediaUrl(resolved) : resolved;
      return send(res, 200, {
        status: 'completed',
        url: outputUrl,
        metadata: metadata || null,
        format: 'mp3',
        provider: 'ACE-Step 1.5'
      });
    }

    const latestStatus = [...events].reverse().find(item =>
      item.event === 'status' || item.event === 'heartbeat' || item.event === 'progress'
    );
    const state = latestStatus?.data?.status || latestStatus?.data?.msg || 'processing';
    return send(res, 200, { status: String(state).toLowerCase() });
  } catch (error) {
    if (error.name === 'TimeoutError' || error.name === 'AbortError') {
      return send(res, 200, { status: 'processing', message: 'ACE-Step vẫn đang xử lý.' });
    }
    return send(res, 502, { error: 'Không thể kiểm tra tiến trình ACE-Step Space.' });
  }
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
  if (kind === 'music' && env.protocol === 'gradio') {
    let payload;
    try { payload = await readJson(req); }
    catch (error) { return send(res, 400, { error: error.message || 'JSON không hợp lệ.' }); }
    if (!payload || typeof payload.prompt !== 'string' || !payload.prompt.trim()) {
      return send(res, 400, { error: 'Thiếu prompt.' });
    }
    return proxyGradioGenerate(req, res, env, payload, opts);
  }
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
async function proxyStatus(req, res, opts = {}) {
  if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed' });
  const kind = req.query?.kind === 'video' ? 'video' : 'music';
  const jobId = String(req.query?.jobId || '');
  if (!jobId || jobId.length > 200) return send(res, 400, { error: 'jobId không hợp lệ.' });

  if (kind === 'music') {
    const prefix = req.premium ? 'ACESTEP_PREMIUM_' : 'ACESTEP_';
    const apiUrl = process.env[prefix + 'API_URL'];
    const protocol = process.env[prefix + 'API_PROTOCOL'] || (req.premium ? 'rest' : (process.env.ACESTEP_API_PROTOCOL || 'rest'));
    const token = process.env[prefix + 'API_KEY'] || (req.premium ? process.env.ACESTEP_PREMIUM_HF_TOKEN : process.env.HF_TOKEN);
    if (protocol === 'gradio') {
      return proxyGradioStatus(
        req,
        res,
        apiUrl,
        token,
        req.upstreamJobId || jobId,
        opts
      );
    }
  }

  let statusUrl = kind === 'music' ? process.env.ACESTEP_STATUS_URL : process.env.WAN_STATUS_URL;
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
    const headers = { Accept: 'application/json' }; if (key) headers.Authorization = 'Bearer ' + key;
    const r = await fetch(u.toString(), { headers, signal: AbortSignal.timeout(15000) });
    const raw = await r.text(); let data; try { data = JSON.parse(raw); } catch { data = { raw: raw.slice(0,1000) }; }
    if (!r.ok) return send(res, r.status, { error: safeProviderError(data, 'Status provider HTTP ' + r.status) });
    const url = mediaUrl(data);
    const status = String(data.status || data.state || (url ? 'completed' : 'processing')).toLowerCase();
    const resolved = url ? (url.startsWith('/') ? new URL(url, statusUrl.replace('{job_id}', encodeURIComponent(upstreamId))).toString() : url) : null;
    const outputUrl = resolved && opts.wrapMediaUrl ? opts.wrapMediaUrl(resolved) : resolved;
    return send(res, 200, { status, url: outputUrl, error: data.error || data.message || null });
  } catch (e) { return send(res, 502, { error: e.message || 'Không thể kiểm tra trạng thái job.' }); }
}
module.exports = { send, proxyGenerate, proxyStatus, isAllowedUrl, DEFAULT_ACESTEP_API_URL, parseSse, gradioFileFromResult, makeGradioInput };
