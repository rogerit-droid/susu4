const MAX_AUDIO_BYTES = 100 * 1024 * 1024;
const SPACE_SUFFIX = '.hf.space';

function send(res, status, body) {
  return res.status(status).setHeader('Content-Type', 'application/json; charset=utf-8').send(JSON.stringify(body));
}
function authHeaders(token, extra = {}) {
  const headers = { Accept: 'application/json', ...extra };
  if (token) {
    headers.Authorization = 'Bearer ' + token;
    headers['X-HF-Authorization'] = 'Bearer ' + token;
  }
  return headers;
}
function clean(value, fallback) {
  return typeof value === 'string' ? value.replace(/[\r\n\t]+/g, ' ').slice(0, 400) : fallback;
}
function validateBaseUrl(value) {
  const base = new URL(value);
  const hostname = base.hostname.toLowerCase();
  if (
    base.protocol !== 'https:' ||
    !hostname.endsWith(SPACE_SUFFIX) ||
    hostname === 'hf.space' ||
    base.username || base.password || base.port ||
    (base.pathname !== '/' && base.pathname !== '') ||
    base.search || base.hash
  ) {
    throw new Error('ACESTEP_API_URL phải là URL gốc HTTPS của Space riêng dạng https://<owner>-<space>.hf.space.');
  }
  return base;
}
async function readJson(response, label) {
  const raw = await response.text();
  let data;
  try { data = JSON.parse(raw); }
  catch { throw new Error(label + ': Space không trả JSON hợp lệ; kiểm tra HF_TOKEN, quyền truy cập và trạng thái Space.'); }
  if (!response.ok) throw new Error(clean(data.detail || data.error || data.message, label + ' HTTP ' + response.status));
  return data;
}
function parameterName(parameter) {
  return String(parameter.parameter_name || parameter.name || parameter.label || '').trim();
}
function chooseEndpoint(info) {
  const endpoints = info && info.named_endpoints ? info.named_endpoints : {};
  const ranked = Object.entries(endpoints).map(([name, endpoint]) => {
    const parameters = Array.isArray(endpoint.parameters) ? endpoint.parameters : [];
    const names = parameters.map(parameter => parameterName(parameter).toLowerCase());
    const hasPrompt = names.some(name => ['caption', 'prompt', 'description', 'sample_query'].includes(name));
    const score = (/generate|music|text.?to.?music/i.test(name) ? 10 : 0) + (hasPrompt ? 8 : 0) + (names.includes('lyrics') ? 3 : 0);
    return { name, parameters, score, hasPrompt };
  }).filter(item => item.score >= 8 && item.hasPrompt).sort((a, b) => b.score - a.score);
  if (!ranked.length) throw new Error('Không tìm thấy endpoint Gradio công khai có tham số caption/prompt. Cần xác minh schema của Space.');
  return ranked[0];
}
function buildArguments(endpoint, payload, model) {
  const values = {};
  const prompt = String(payload.prompt || '').trim();
  const baseStyle = String(payload.style || payload.tags || '').trim();
  const voice = String(payload.vocal || '').toLowerCase();
  const voiceLabel = ({
    female: 'female lead vocal',
    male: 'male lead vocal',
    duet: 'male and female duet vocals'
  })[voice] || '';
  const style = [baseStyle, voiceLabel].filter(Boolean).join(', ');
  const hasSeparateStyle = endpoint.parameters.some(parameter =>
    ['style', 'tags', 'music_style'].includes(parameterName(parameter).toLowerCase())
  );
  const caption = [prompt, hasSeparateStyle ? '' : style].filter(Boolean).join(', ');

  for (const parameter of endpoint.parameters) {
    const name = parameterName(parameter);
    const key = name.toLowerCase();
    let value;
    if (['caption', 'prompt', 'description', 'sample_query'].includes(key)) value = caption;
    else if (['lyrics', 'lyric'].includes(key)) value = payload.lyrics || '';
    else if (['style', 'tags', 'music_style'].includes(key)) value = style;
    else if (['audio_duration', 'duration', 'duration_seconds'].includes(key)) value = Math.max(10, Math.min(180, Number(payload.duration) || 30));
    else if (['model', 'model_name', 'dit_model'].includes(key)) value = model || parameter.example_input || parameter.parameter_default;
    else if (['title', 'song_title'].includes(key)) value = payload.title || '';
    else if (['thinking', 'use_format', 'enable_thinking'].includes(key)) value = parameter.parameter_default ?? true;
    else if (['vocal_language', 'language'].includes(key)) value = payload.vocal_language || payload.language || 'vi';
    else if (['instrumental', 'is_instrumental'].includes(key)) value = Boolean(payload.instrumental || voice === 'instrumental');
    else if (['bpm', 'tempo'].includes(key)) value = Number(payload.bpm || payload.tempo) || null;
    else if (['audio_format', 'format'].includes(key)) value = 'mp3';
    else if (['batch_size', 'num_audios'].includes(key)) value = 1;
    else if (['seed', 'manual_seed'].includes(key)) value = -1;
    else if (parameter.parameter_has_default || Object.prototype.hasOwnProperty.call(parameter, 'parameter_default')) value = parameter.parameter_default;
    else if (Object.prototype.hasOwnProperty.call(parameter, 'example_input')) value = parameter.example_input;
    else value = null;
    values[name] = value;
  }
  return values;
}
function parseSse(raw) {
  const events = [];
  let eventName = 'message';
  let data = [];
  for (const line of raw.split(/\r?\n/)) {
    if (line.startsWith('event:')) eventName = line.slice(6).trim();
    else if (line.startsWith('data:')) data.push(line.slice(5).trim());
    else if (!line.trim()) {
      if (data.length) events.push({ event: eventName, data: data.join('\n') });
      eventName = 'message';
      data = [];
    }
  }
  if (data.length) events.push({ event: eventName, data: data.join('\n') });
  return events;
}
function findAudio(value, baseUrl) {
  const base = new URL(baseUrl);
  const audioMime = mime => /^audio\//i.test(String(mime || ''));
  const audioExtension = name => /\.(mp3|wav|flac|ogg|opus)(?:[?#]|$)/i.test(String(name || ''));
  const audioPath = (candidate, mime, filename) => {
    if (typeof candidate !== 'string' || !candidate.trim()) return null;
    const path = candidate.trim();
    if (/^data:audio\//i.test(path)) return null;
    if (/^https:\/\//i.test(path)) {
      try {
        const parsed = new URL(path);
        if (parsed.protocol !== 'https:' || parsed.hostname !== base.hostname) return null;
        return audioMime(mime) || audioExtension(parsed.pathname) || audioExtension(filename)
          ? parsed.toString() : null;
      } catch { return null; }
    }
    if (path.startsWith('/')) {
      if (path.startsWith('/gradio_api/file=') || path.startsWith('/file=')) {
        return audioMime(mime) || audioExtension(path) || audioExtension(filename)
          ? new URL(path, base).toString() : null;
      }
      if (audioExtension(path) || (path.startsWith('/tmp/') && (audioMime(mime) || audioExtension(filename)))) {
        return new URL('/gradio_api/file=' + encodeURIComponent(path), base).toString();
      }
    }
    if (audioExtension(path)) return new URL('/gradio_api/file=' + encodeURIComponent(path), base).toString();
    return null;
  };
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findAudio(item, baseUrl);
      if (found) return found;
    }
  } else if (value && typeof value === 'object') {
    const mime = value.mime_type || value.mimeType || value.content_type || value.contentType;
    const filename = value.orig_name || value.name || value.filename || value.file_name || '';
    const candidates = [value.url, value.path, value.value, value.file, value.audio, value.video];
    for (const candidate of candidates) {
      const found = audioPath(candidate, mime, filename);
      if (found) return found;
    }
    for (const child of Object.values(value)) {
      if (!child || typeof child !== 'object') continue;
      const found = findAudio(child, baseUrl);
      if (found) return found;
    }
  } else if (typeof value === 'string') {
    return audioPath(value, '', '');
  }
  return null;
}
function networkError(error) {
  const code = error && error.cause && error.cause.code;
  if (code === 'ENOTFOUND') return 'Không phân giải được tên miền ACE-Step. Kiểm tra ACESTEP_API_URL.';
  if (code === 'ECONNREFUSED') return 'Máy chủ ACE-Step từ chối kết nối hoặc đang ngủ.';
  if (code === 'ETIMEDOUT') return 'Kết nối đến ACE-Step quá thời gian chờ.';
  if (error && error.message === 'fetch failed') return 'Không kết nối được Hugging Face Space. Kiểm tra URL, trạng thái Space và HF_TOKEN.';
  return null;
}

async function proxyGradioGenerate(req, res, options) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  if (!options.baseUrl || !options.token) return send(res, 503, { error: 'Thiếu ACESTEP_API_URL hoặc HF_TOKEN trong môi trường máy chủ Vercel.' });
  let base;
  try { base = validateBaseUrl(options.baseUrl); }
  catch (error) { return send(res, 500, { error: error.message }); }
  const payload = req.body || {};
  if (typeof payload.prompt !== 'string' || !payload.prompt.trim()) return send(res, 400, { error: 'Thiếu prompt.' });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const infoResponse = await fetch(new URL('/gradio_api/info', base), {
      headers: authHeaders(options.token),
      signal: controller.signal
    });
    const info = await readJson(infoResponse, 'Gradio API info');
    const endpoint = chooseEndpoint(info);
    const endpointName = endpoint.name.replace(/^\/+|\/+$/g, '');
    const values = buildArguments(endpoint, payload, options.model);
    const submitResponse = await fetch(new URL('/gradio_api/call/' + encodeURIComponent(endpointName), base), {
      method: 'POST',
      headers: authHeaders(options.token, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ data: endpoint.parameters.map(parameter => values[parameterName(parameter)]) }),
      signal: controller.signal
    });
    const submitted = await readJson(submitResponse, 'Gradio submit');
    if (!submitted.event_id) throw new Error('Gradio không trả event_id.');
    const upstreamJob = JSON.stringify({ eventId: String(submitted.event_id), endpoint: endpointName });
    return send(res, 202, {
      job_id: options.wrapJob(upstreamJob),
      status: 'queued',
      provider: 'ACE-Step Gradio'
    });
  } catch (error) {
    const message = error.name === 'AbortError'
      ? 'Hết thời gian kết nối Gradio khi gửi tác vụ.'
      : (networkError(error) || clean(error.message, 'Không thể gửi tác vụ đến ACE-Step Gradio.'));
    return send(res, 502, { error: message, code: error.cause && error.cause.code });
  } finally {
    clearTimeout(timer);
  }
}

async function pollGradio(options) {
  const job = JSON.parse(options.job);
  if (!job || !job.endpoint || !job.eventId) throw new Error('Thông tin Gradio job không hợp lệ.');
  const url = new URL('/gradio_api/call/' + encodeURIComponent(job.endpoint) + '/' + encodeURIComponent(job.eventId), options.baseUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 11000);
  try {
    const response = await fetch(url, {
      headers: authHeaders(options.token, { Accept: 'text/event-stream' }),
      signal: controller.signal
    });
    if (!response.ok) throw new Error('Gradio status HTTP ' + response.status);
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });
      const boundary = buffer.lastIndexOf('\n\n');
      if (boundary < 0) continue;
      const completeChunk = buffer.slice(0, boundary + 2);
      buffer = buffer.slice(boundary + 2);
      for (const event of parseSse(completeChunk)) {
        if (event.event === 'error') {
          let detail = event.data;
          try { detail = JSON.parse(event.data); } catch {}
          const message = detail && typeof detail === 'object'
            ? (detail.message || detail.error || detail.detail || detail.title)
            : (typeof detail === 'string' && detail.trim() && detail.trim() !== 'null' ? detail : null);
          throw new Error(clean(message, 'ACE-Step Gradio báo tác vụ thất bại nhưng không cung cấp nội dung lỗi. Kiểm tra log Space và cấu hình model.'));
        }
        if (event.event === 'complete') {
          let result;
          try { result = JSON.parse(event.data); } catch { result = event.data; }
          if (result === null || result === undefined || result === 'null') {
            throw new Error('Gradio báo hoàn tất nhưng dữ liệu kết quả trả về rỗng (null). Cần kiểm tra output component của ACE-Step Space.');
          }
          const audioUrl = findAudio(result, options.baseUrl);
          if (!audioUrl) {
            const shape = Array.isArray(result) ? 'array[' + result.length + ']' : typeof result;
            throw new Error('ACE-Step hoàn tất nhưng Gradio không trả đường dẫn audio nhận diện được (kiểu kết quả: ' + shape + ').');
          }
          return { status: 'succeeded', audioUrl };
        }
      }
    }
    return { status: 'processing' };
  } catch (error) {
    if (error.name === 'AbortError') return { status: 'processing' };
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function downloadAndStoreAudio(audioUrl, options) {
  const parsed = new URL(audioUrl);
  let base = null;
  try { base = new URL(options.baseUrl || ''); } catch {}
  const allowAnyHost = Boolean(options.allowAnyAudioHost);
  if (parsed.protocol !== 'https:' || (!allowAnyHost && (!base || parsed.hostname !== base.hostname))) {
    throw new Error('Từ chối tải audio từ host không thuộc provider đã cấu hình.');
  }
  const sameHost = Boolean(base && parsed.hostname === base.hostname);
  const response = await fetch(parsed, {
    headers: (sameHost || options.sendTokenToAnyHost) ? authHeaders(options.token) : {},
    signal: AbortSignal.timeout(30000)
  });
  if (!response.ok) throw new Error('Không tải được audio từ ACE-Step (HTTP ' + response.status + ').');
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('audio') && !contentType.includes('octet-stream')) {
    throw new Error('ACE-Step không trả dữ liệu audio hợp lệ.');
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!bytes.length || bytes.length > MAX_AUDIO_BYTES) throw new Error('Kích thước audio không hợp lệ (tối đa 100 MB).');
  const isMp3 = bytes.subarray(0, 3).toString() === 'ID3' ||
    (bytes.length > 1 && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0);
  if (!isMp3) throw new Error('File kết quả không phải MP3 hợp lệ.');

  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) throw new Error('Thiếu cấu hình Supabase Storage phía máy chủ.');
  const bucket = process.env.SUPABASE_STORAGE_BUCKET || 'suno-audio';
  const auth = { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey };
  const bucketUrl = new URL('/storage/v1/bucket/' + encodeURIComponent(bucket), supabaseUrl);
  const checkBucket = await fetch(bucketUrl, { headers: auth });
  if (checkBucket.status === 404) {
    const createBucket = await fetch(new URL('/storage/v1/bucket', supabaseUrl), {
      method: 'POST',
      headers: { ...auth, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: bucket,
        name: bucket,
        public: false,
        file_size_limit: MAX_AUDIO_BYTES,
        allowed_mime_types: ['audio/mpeg']
      })
    });
    if (!createBucket.ok && createBucket.status !== 409) throw new Error('Không tạo được bucket Supabase Storage.');
  } else if (!checkBucket.ok) {
    throw new Error('Không kiểm tra được bucket Supabase Storage.');
  }

  const storagePath = options.userId + '/' + options.jobId + '.mp3';
  const encodedPath = storagePath.split('/').map(encodeURIComponent).join('/');
  const upload = await fetch(new URL('/storage/v1/object/' + encodeURIComponent(bucket) + '/' + encodedPath, supabaseUrl), {
    method: 'POST',
    headers: { ...auth, 'Content-Type': 'audio/mpeg', 'x-upsert': 'true' },
    body: bytes
  });
  if (!upload.ok) throw new Error('Không lưu được MP3 vào Supabase Storage (HTTP ' + upload.status + ').');

  const signedResponse = await fetch(new URL('/storage/v1/object/sign/' + encodeURIComponent(bucket) + '/' + encodedPath, supabaseUrl), {
    method: 'POST',
    headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({ expiresIn: 604800 })
  });
  if (!signedResponse.ok) throw new Error('MP3 đã tải lên nhưng không tạo được liên kết tải xuống.');
  const signedData = await signedResponse.json();
  const signedPath = signedData.signedURL || signedData.signedUrl;
  if (!signedPath) throw new Error('Supabase không trả signed URL.');
  return { url: new URL(signedPath, supabaseUrl).toString(), storagePath };
}

async function proxyGradioStatus(req, res, options) {
  if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed' });
  try {
    const result = await pollGradio({ ...options, job: options.upstreamJobId || req.upstreamJobId });
    if (result.status !== 'succeeded') return send(res, 200, { status: 'processing' });
    const stored = await downloadAndStoreAudio(result.audioUrl, {
      ...options,
      jobId: options.jobId || req.jobId,
      userId: options.userId || req.userId
    });
    return send(res, 200, {
      status: 'completed',
      url: stored.url,
      audio_url: stored.url,
      storage_path: stored.storagePath
    });
  } catch (error) {
    return send(res, 502, { status: 'failed', error: clean(error.message, 'Không thể hoàn tất tác vụ ACE-Step.') });
  }
}

module.exports = { proxyGradioGenerate, proxyGradioStatus, validateBaseUrl, chooseEndpoint, buildArguments, parseSse, findAudio, downloadAndStoreAudio };
