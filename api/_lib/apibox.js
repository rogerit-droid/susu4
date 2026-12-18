const BASE = 'https://apibox.erweima.ai/api/v1';

function send(res, status, body) {
  return res.status(status).setHeader('Content-Type', 'application/json; charset=utf-8').send(JSON.stringify(body));
}
function text(value, fallback = '', maxLength = 1000) {
  return typeof value === 'string' ? value.replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLength) : fallback;
}
function modelFor(payload, premium) {
  const requested = String(payload.model || '').toUpperCase();
  if (requested === 'V6_WILD' || requested === 'V6') return premium ? requested : 'V6_MINI';
  if (requested === 'V6_MINI') return 'V6_MINI';
  return premium ? 'V6' : 'V6_MINI';
}
async function requestJson(url, options, label) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(20000) });
  const raw = await response.text();
  let body;
  try { body = JSON.parse(raw); } catch { throw new Error(label + ': API.box không trả JSON hợp lệ (HTTP ' + response.status + ').'); }
  if (!response.ok || (body.code && Number(body.code) !== 200)) {
    throw new Error(text(body.msg || body.message || body.error, label + ' HTTP ' + response.status));
  }
  return body;
}
async function submit(req, res, options) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  if (!options.apiKey) return send(res, 503, { error: 'Thiếu API_BOX_API_KEY trong môi trường máy chủ Vercel.' });
  const input = req.body || {};
  const prompt = text(input.prompt, '', 5000);
  if (!prompt) return send(res, 400, { error: 'Vui lòng nhập mô tả bài hát.' });
  const lyrics = text(input.lyrics, '', 5000);
  const instrumental = Boolean(input.instrumental || String(input.vocal || '').toLowerCase() === 'instrumental');
  const model = modelFor(input, options.premium);
  const duration = Math.max(10, Math.min(360, Number(input.duration) || 120));
  const customMode = Boolean(lyrics);
  const body = {
    model,
    callBackUrl: options.callbackUrl,
    customMode,
    instrumental,
    prompt: (customMode && !instrumental ? lyrics : prompt).slice(0, 5000)
  };
  if (customMode) {
    body.title = text(input.title, 'AI Generated Song', 80);
    body.style = text(input.style || input.tags, 'pop').slice(0, 1000) || 'pop';
    body.duration = duration;
  }
  const vocal = String(input.vocal || '').toLowerCase();
  if (vocal === 'female') body.vocalGender = 'f';
  if (vocal === 'male') body.vocalGender = 'm';
  try {
    const result = await requestJson(BASE + '/generate', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + options.apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body)
    }, 'API.box generate');
    const taskId = result.data && (result.data.taskId || result.data.task_id);
    if (!taskId) throw new Error('API.box không trả taskId.');
    return send(res, 202, {
      job_id: options.wrapJob(JSON.stringify({ provider: 'apibox', taskId: String(taskId), model })),
      status: 'queued',
      provider: 'API.box',
      model
    });
  } catch (error) {
    if (typeof options.refundCredits === 'function') await options.refundCredits().catch(() => null);
    return send(res, 502, { error: text(error.message, 'Không thể gửi yêu cầu đến API.box.'), provider: 'API.box' });
  }
}
function audioFrom(data) {
  const items = data && data.data && data.data.response && data.data.response.sunoData;
  if (!Array.isArray(items) || !items.length) return null;
  for (const item of items) {
    const candidate = item && (item.audio_url || item.audioUrl || item.stream_audio_url || item.streamAudioUrl);
    if (typeof candidate === 'string') {
      try {
        const url = new URL(candidate);
        if (url.protocol === 'https:') return { url: url.toString(), title: text(item.title), audioId: item.id || null, duration: item.duration || null };
      } catch {}
    }
  }
  return null;
}
async function status(req, res, options) {
  if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed' });
  try {
    const taskId = String(options.taskId || '');
    if (!taskId || taskId.length > 200) return send(res, 400, { status: 'failed', error: 'API.box taskId không hợp lệ.' });
    const result = await requestJson(BASE + '/generate/record-info?taskId=' + encodeURIComponent(taskId), {
      headers: { Authorization: 'Bearer ' + options.apiKey, Accept: 'application/json' }
    }, 'API.box status');
    const state = String(result.data && result.data.status || '').toUpperCase();
    const audio = audioFrom(result);
    if (['SUCCESS', 'FIRST_SUCCESS'].includes(state) && audio) {
      if (typeof options.onTerminal === 'function') await options.onTerminal(true);
      return send(res, 200, { status: 'completed', url: audio.url, audio_url: audio.url, title: audio.title, audio_id: audio.audioId, duration: audio.duration, provider: 'API.box', model: options.model || null });
    }
    if (['CREATE_TASK_FAILED', 'GENERATE_AUDIO_FAILED', 'CALLBACK_EXCEPTION', 'SENSITIVE_WORD_ERROR'].includes(state)) {
      if (typeof options.onTerminal === 'function') await options.onTerminal(false);
      return send(res, 200, { status: 'failed', error: text(result.data && (result.data.errorMessage || result.data.msg) || result.msg, 'API.box báo tác vụ thất bại: ' + state) });
    }
    return send(res, 200, { status: 'processing', provider: 'API.box', stage: state || 'PENDING' });
  } catch (error) {
    return send(res, 502, { status: 'failed', error: text(error.message, 'Không thể kiểm tra trạng thái API.box.') });
  }
}
module.exports = { submit, status, modelFor, audioFrom };
