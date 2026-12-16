/**
 * Sound Studio - Prompt to Music & Video
 * Demo mode: generates playable synth audio (WAV) and a canvas-recorded video preview (WebM) locally.
 * API mode: POSTs prompts to user-configured endpoints and uses returned media URLs.
 */
(() => {
  'use strict';

  const STORAGE_KEY = 'soundstudio_state_v1';
  const state = loadState();
  let activeTab = 'music';
  let libraryFilter = 'all';
  let currentAudio = null; // { id, audio, url }
  let currentAudioCardId = null;

  const $ = (id) => document.getElementById(id);
  const qa = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));

  const els = {
    pageTitle: $('pageTitle'), pageSub: $('pageSub'), modePill: $('modePill'),
    creditsText: $('creditsText'), libraryCount: $('libraryCount'),
    musicPrompt: $('musicPrompt'), musicLyrics: $('musicLyrics'), musicTitle: $('musicTitle'),
    musicStyle: $('musicStyle'), musicDuration: $('musicDuration'), musicVocal: $('musicVocal'),
    musicTempo: $('musicTempo'), tempoValue: $('tempoValue'), promptCount: $('promptCount'),
    lyricsCount: $('lyricsCount'), musicGenerateBtn: $('musicGenerateBtn'), musicClearBtn: $('musicClearBtn'),
    musicList: $('musicList'), musicEmpty: $('musicEmpty'), musicResultMeta: $('musicResultMeta'),
    musicModeSeg: $('musicModeSeg'), lyricsField: $('lyricsField'), styleChips: $('styleChips'),
    musicDisclaimer: $('musicDisclaimer'),
    videoPrompt: $('videoPrompt'), videoStyle: $('videoStyle'), videoRatio: $('videoRatio'),
    videoDuration: $('videoDuration'), videoMotion: $('videoMotion'), videoNegative: $('videoNegative'),
    videoGenerateBtn: $('videoGenerateBtn'), videoClearBtn: $('videoClearBtn'),
    videoList: $('videoList'), videoEmpty: $('videoEmpty'), videoResultMeta: $('videoResultMeta'),
    videoPromptCount: $('videoPromptCount'),
    libraryList: $('libraryList'), libraryEmpty: $('libraryEmpty'),
    settingsModal: $('settingsModal'), openSettingsBtn: $('openSettingsBtn'),
    closeSettingsBtn: $('closeSettingsBtn'), saveSettingsBtn: $('saveSettingsBtn'),
    clearSettingsBtn: $('clearSettingsBtn'), toastWrap: $('toastWrap')
  };

  function init() {
    bindTabs();
    bindMusicForm();
    bindVideoForm();
    bindSettings();
    bindLibraryFilters();
    hydrateSettingsUI();
    updateModePill();
    refreshBackendStatus(false);
    renderMusicList();
    renderVideoList();
    renderLibrary();
    updateTempoLabel();
    updateCounters();
    syncSegMode('simple');
    resumePendingDemos();
  }

  // ---------- persistence ----------
  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { tracks: [], videos: [] };
      const parsed = JSON.parse(raw);
      return { tracks: Array.isArray(parsed.tracks) ? parsed.tracks : [], videos: Array.isArray(parsed.videos) ? parsed.videos : [] };
    } catch { return { tracks: [], videos: [] }; }
  }
  function saveState() {
    const safe = {
      tracks: state.tracks.map(t => ({ ...t, audioUrl: isBlobUrl(t.audioUrl) ? null : t.audioUrl })),
      videos: state.videos.map(v => ({ ...v, videoUrl: isBlobUrl(v.videoUrl) ? null : v.videoUrl, poster: isBlobUrl(v.poster) ? null : v.poster }))
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(safe));
  }

  // ---------- tabs ----------
  function bindTabs() {
    qa('.nav-item[data-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.tab;
        qa('.nav-item[data-tab]').forEach(b => b.classList.toggle('active', b.dataset.tab === activeTab));
        $('tab-music').classList.toggle('hidden', activeTab !== 'music');
        $('tab-video').classList.toggle('hidden', activeTab !== 'video');
        $('tab-library').classList.toggle('hidden', activeTab !== 'library');
        $('tab-composer').classList.toggle('hidden', activeTab !== 'composer');
        if (activeTab === 'music') { els.pageTitle.textContent = 'Tạo nhạc từ prompt'; els.pageSub.textContent = 'Dán ý tưởng hoặc lời bài hát, chọn phong cách và bấm tạo.'; }
        else if (activeTab === 'video') { els.pageTitle.textContent = 'Tạo video từ prompt'; els.pageSub.textContent = 'Mô tả cảnh, chuyển động và phong cách để tạo video.'; }
        else if (activeTab === 'composer') { els.pageTitle.textContent = 'MV Editor'; els.pageSub.textContent = 'Ghép nhạc, hình ảnh và phụ đề để xuất video.'; }
        else { els.pageTitle.textContent = 'Thư viện'; els.pageSub.textContent = 'Quản lý các bản nhạc và video bạn đã tạo.'; renderLibrary(); }
      });
    });
  }

  // ---------- music form ----------
  function bindMusicForm() {
    els.musicPrompt.addEventListener('input', updateCounters);
    els.musicLyrics.addEventListener('input', updateCounters);
    els.musicTempo.addEventListener('input', () => { updateTempoLabel(); paintRange(els.musicTempo); });
    paintRange(els.musicTempo);
    qa('.seg', els.musicModeSeg).forEach(seg => seg.addEventListener('click', () => {
      qa('.seg', els.musicModeSeg).forEach(s => s.classList.remove('active'));
      seg.classList.add('active');
      syncSegMode(seg.dataset.mode);
    }));
    els.styleChips.addEventListener('click', (e) => {
      const chip = e.target.closest('.chip'); if (!chip) return;
      chip.classList.toggle('active');
      const tag = chip.dataset.chip;
      const current = splitTags(els.musicStyle.value);
      if (chip.classList.contains('active')) { if (!current.includes(tag)) current.push(tag); }
      else { const idx = current.indexOf(tag); if (idx >= 0) current.splice(idx, 1); }
      els.musicStyle.value = current.join(', ');
    });
    els.musicClearBtn.addEventListener('click', () => {
      els.musicPrompt.value = ''; els.musicLyrics.value = ''; els.musicTitle.value = ''; els.musicStyle.value = '';
      els.musicDuration.value = '180'; els.musicVocal.value = 'female'; els.musicTempo.value = '3';
      qa('.chip', els.styleChips).forEach(c => c.classList.remove('active'));
      updateTempoLabel(); paintRange(els.musicTempo); updateCounters();
    });
    els.musicGenerateBtn.addEventListener('click', handleGenerateMusic);
  }
  function syncSegMode(mode) { els.lyricsField.classList.toggle('show', mode === 'custom'); }
  function updateTempoLabel() { const labels = { '1':'Rất chậm','2':'Chậm','3':'Vừa','4':'Nhanh','5':'Rất nhanh' }; els.tempoValue.textContent = labels[els.musicTempo.value] || 'Vừa'; }
  function paintRange(input) { const min=+input.min||0, max=+input.max||100, val=+input.value; const pct=((val-min)/(max-min))*100; input.style.background = `linear-gradient(90deg, #ff6a3d 0%, #ff6a3d ${pct}%, #2e2e40 ${pct}%, #2e2e40 100%)`; }
  function updateCounters() {
    const p = els.musicPrompt.value.length, l = els.musicLyrics.value.length, v = els.videoPrompt.value.length;
    // Music prompt and lyrics are intentionally not capped by the UI.
    // Counters show current character counts only, not a maximum.
    els.promptCount.textContent = `${p.toLocaleString()} ký tự`;
    els.lyricsCount.textContent = `${l.toLocaleString()} ký tự`;
    els.videoPromptCount.textContent = `${v}/1000`;
    els.promptCount.classList.remove('warn');
    els.lyricsCount.classList.remove('warn');
    els.videoPromptCount.classList.toggle('warn', v > 900);
  }
  function splitTags(str) { return str.split(',').map(s => s.trim().toLowerCase()).filter(Boolean); }

  // ---------- video form ----------
  function bindVideoForm() {
    els.videoPrompt.addEventListener('input', updateCounters);
    els.videoClearBtn.addEventListener('click', () => {
      els.videoPrompt.value = ''; els.videoStyle.value = 'cinematic'; els.videoRatio.value = '16:9';
      els.videoDuration.value = '30'; els.videoMotion.value = 'medium'; els.videoNegative.value = ''; updateCounters();
    });
    els.videoGenerateBtn.addEventListener('click', handleGenerateVideo);
    const ltxButton = $('hfLtxGenerateBtn');
    if (ltxButton) ltxButton.addEventListener('click', handleFreeLtxGeneration);
  }

  async function handleFreeLtxGeneration() {
    const button = $('hfLtxGenerateBtn');
    const status = $('hfLtxStatus');
    const resultBox = $('hfLtxResult');
    const prompt = els.videoPrompt.value.trim();
    if (!prompt) { status.textContent = 'Hãy nhập prompt video trước khi tạo.'; els.videoPrompt.focus(); return; }
    if (prompt.length > 1000) { status.textContent = 'Prompt video tối đa 1000 ký tự.'; return; }

    const duration = Math.max(1, Math.min(10, Number(els.videoDuration.value) || 3));
    const imageFile = $('hfLtxImage')?.files?.[0] || null;
    const ratio = els.videoRatio.value;
    const presets = {
      '16:9': [768, 512],
      '9:16': [512, 768],
      '1:1': [768, 768]
    };
    const [width, height] = presets[ratio] || presets['16:9'];
    button.disabled = true;
    resultBox.replaceChildren();
    resultBox.classList.add('hidden');
    status.textContent = 'Đang kết nối LTX-2.3 ZeroGPU công khai…';
    try {
      const { Client, handle_file } = await import('https://cdn.jsdelivr.net/npm/@gradio/client/dist/index.min.js');
      const client = await Client.connect('Lightricks/LTX-2-3', { events: ['data', 'status'] });
      const apiInfo = await client.view_api();
      const endpointNames = Object.keys(apiInfo?.named_endpoints || {});
      const endpoint = endpointNames.find(name => /generate_video/i.test(name)) || '/generate_video';
      status.textContent = 'Đã kết nối. Đang gửi yêu cầu vào hàng đợi ZeroGPU…';
      const imageInput = imageFile ? handle_file(imageFile) : null;
      const submission = client.submit(endpoint, [
        imageInput, prompt, duration, false, 10, true, height, width
      ]);
      let output = null;
      for await (const message of submission) {
        if (message.type === 'status') {
          const stage = message.stage || 'queued';
          const position = Number.isFinite(message.position) ? ' · vị trí hàng đợi ' + (message.position + 1) : '';
          const eta = Number.isFinite(message.eta) ? ' · ETA ' + Math.ceil(message.eta) + ' giây' : '';
          status.textContent = 'LTX-2.3: ' + stage + position + eta;
        } else if (message.type === 'data') {
          output = message.data;
        }
      }
      const file = Array.isArray(output) ? output[0] : output;
      let clipUrl = typeof file === 'string' ? file : (file?.url || file?.video?.url || null);
      if (clipUrl && clipUrl.startsWith('/')) clipUrl = 'https://lightricks-ltx-2-3.hf.space' + clipUrl;
      if (!clipUrl || !/^https?:\/\//i.test(clipUrl)) {
        throw new Error('LTX không trả URL video hợp lệ. Mở Space để kiểm tra thông báo của provider.');
      }

      const heading = document.createElement('p');
      heading.textContent = 'LTX-2.3 đã trả clip ' + duration.toFixed(1) + ' giây. Hãy thêm clip vào Composer hoặc tải file về.';
      const preview = document.createElement('video');
      preview.controls = true;
      preview.preload = 'metadata';
      preview.playsInline = true;
      preview.src = clipUrl;
      preview.style.cssText = 'display:block;width:100%;max-height:420px;border-radius:10px;background:#080811;margin:10px 0';
      const actions = document.createElement('div');
      actions.className = 'actions';
      const download = document.createElement('a');
      download.href = clipUrl;
      download.target = '_blank';
      download.rel = 'noopener noreferrer';
      download.textContent = 'Mở / tải clip MP4';
      download.className = 'download-link';
      download.style.display = 'inline-block';
      const add = document.createElement('button');
      add.type = 'button';
      add.className = 'btn-primary';
      add.textContent = 'Thêm clip vào MV Composer';
      add.addEventListener('click', async () => {
        add.disabled = true;
        try {
          if (!window.SunoMVComposer?.addRemoteClip) throw new Error('Composer chưa sẵn sàng. Tải clip MP4 rồi nạp thủ công ở MV Composer.');
          await window.SunoMVComposer.addRemoteClip(clipUrl, 'ltx-2-3-ai-clip.mp4');
          status.textContent = 'Đã thêm clip vào danh sách phân cảnh MV Composer.';
          showToast('Đã thêm clip LTX vào MV Composer.', 'success');
        } catch (error) {
          status.textContent = error.message || 'Không thể nhập clip trực tiếp. Hãy tải clip rồi nạp vào Composer.';
          add.disabled = false;
        }
      });
      actions.append(download, add);
      resultBox.append(heading, preview, actions);
      resultBox.classList.remove('hidden');
      status.textContent = 'Hoàn tất. Clip được tạo từ Space công khai; hãy nhập vào Composer trước khi URL tạm hết hạn.';
    } catch (error) {
      console.error('LTX ZeroGPU error:', error);
      status.textContent = 'Không tạo được clip LTX: ' + (error?.message || 'Lỗi provider hoặc hàng đợi').toString().slice(0, 500) + '. Bạn vẫn có thể mở Space LTX-2.3 để thử thủ công.';
    } finally {
      button.disabled = false;
    }
  }

  // ---------- settings ----------
  function bindSettings() {
    els.openSettingsBtn.addEventListener('click', async () => { hydrateSettingsUI(); els.settingsModal.classList.add('show'); await refreshBackendStatus(); });
    els.closeSettingsBtn.addEventListener('click', () => els.settingsModal.classList.remove('show'));
    els.settingsModal.addEventListener('click', (e) => { if (e.target === els.settingsModal) els.settingsModal.classList.remove('show'); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') els.settingsModal.classList.remove('show'); });
    els.saveSettingsBtn.addEventListener('click', () => { els.settingsModal.classList.remove('show'); showToast('Cấu hình provider được quản lý an toàn trong Vercel Environment Variables.', 'info'); });
    els.clearSettingsBtn.addEventListener('click', () => showToast('Không có API Key nào được lưu trong trình duyệt.', 'info'));
  }
  function hydrateSettingsUI() {}
  async function refreshBackendStatus(showNotice = true) {
    try {
      const r = await fetch('/api/health', { cache: 'no-store' }); const d = await r.json();
      els.creditsText.textContent = d.musicConfigured ? 'Music provider đã cấu hình' : 'Chưa cấu hình Music AI';
      if (!d.musicConfigured) els.musicDisclaimer.textContent = d.message + ' Thêm ACESTEP_API_URL phía máy chủ để bật tạo nhạc thật.';
      if (showNotice) showToast(d.message || 'Đã kiểm tra backend.', d.musicConfigured ? 'success' : 'info');
    } catch {
      els.creditsText.textContent = 'Backend chưa khả dụng';
      if (showNotice) showToast('Backend chưa khả dụng. Hãy deploy project lên Vercel hoặc chạy local server có hỗ trợ API.', 'error');
    }
  }
  function updateModePill() {
    els.modePill.textContent = 'Chế độ: Backend · Free-first';
    els.modePill.classList.add('live');
    els.musicDisclaimer.textContent = 'Yêu cầu được gửi qua backend an toàn. Cần cấu hình ACE-Step provider miễn phí/được cấp phép phía máy chủ; không có nhạc demo giả.';
  }

  // ---------- generate music ----------
  async function handleGenerateMusic() {
    const prompt = els.musicPrompt.value.trim();
    if (!prompt) { showToast('Vui lòng nhập prompt mô tả bài hát.', 'error'); els.musicPrompt.focus(); return; }

    const track = {
      id: uid(),
      type: 'music',
      title: els.musicTitle.value.trim() || makeTitleFromPrompt(prompt),
      prompt,
      lyrics: els.musicLyrics.value.trim(),
      style: els.musicStyle.value.trim(),
      duration: Math.max(1, Math.floor(Number(els.musicDuration.value) || 180)),
      vocal: els.musicVocal.value,
      tempo: Number(els.musicTempo.value) || 3,
      status: 'generating',
      createdAt: new Date().toISOString(),
      audioUrl: null,
      error: null,
      source: 'backend',
      waveform: makeWaveformSeed(prompt)
    };

    state.tracks.unshift(track);
    saveState();
    renderMusicList();
    renderLibrary();
    setBusy(true, 'Đang tạo nhạc...');

    try {
      const url = await callMusicApi(track);
      track.audioUrl = url;
      track.status = 'ready';
      probeAudioDuration(url).then(actualDuration => {
        if (Number.isFinite(actualDuration) && actualDuration > 0) {
          track.actualDuration = actualDuration;
          saveState(); renderMusicList(); renderLibrary();
        }
      });
      showToast('Provider đã trả về bản nhạc AI.', 'success');
    } catch (err) {
      console.error(err);
      track.status = 'error';
      track.error = err && err.message ? err.message : 'Lỗi không xác định';
      showToast('Tạo nhạc thất bại: ' + track.error, 'error');
    } finally {
      saveState();
      renderMusicList();
      renderLibrary();
      setBusy(false);
      await refreshBackendStatus(false);
    }
  }

  async function callMusicApi(track) {
    return submitProviderJob('music', { prompt: track.prompt, title: track.title, lyrics: track.lyrics, tags: track.style, style: track.style, duration: track.duration, vocal: track.vocal, tempo: track.tempo, instrumental: track.vocal === 'instrumental' });
  }

  // ---------- generate video ----------
  async function handleGenerateVideo() {
    const prompt = els.videoPrompt.value.trim();
    if (!prompt) { showToast('Vui lòng nhập prompt mô tả video.', 'error'); els.videoPrompt.focus(); return; }
    if (prompt.length > 1000) { showToast('Prompt video quá dài (tối đa 1000 ký tự).', 'error'); return; }

    const video = {
      id: uid(),
      type: 'video',
      title: makeVideoTitle(prompt),
      prompt,
      style: els.videoStyle.value,
      ratio: els.videoRatio.value,
      duration: Math.max(1, Math.floor(Number(els.videoDuration.value) || 30)),
      motion: els.videoMotion.value,
      negative: els.videoNegative.value.trim(),
      status: 'generating',
      createdAt: new Date().toISOString(),
      videoUrl: null,
      poster: null,
      error: null,
      source: 'backend'
    };

    state.videos.unshift(video);
    saveState();
    renderVideoList();
    renderLibrary();
    setBusy(true, 'Đang tạo video...');

    try {
      const url = await callVideoApi(video);
      video.videoUrl = url;
      video.status = 'ready';
      showToast('Provider đã trả về video AI.', 'success');
    } catch (err) {
      console.error(err);
      video.status = 'error';
      video.error = err && err.message ? err.message : 'Lỗi không xác định';
      showToast('Tạo video thất bại: ' + video.error, 'error');
    } finally {
      saveState();
      renderVideoList();
      renderLibrary();
      setBusy(false);
      await refreshBackendStatus(false);
    }
  }

  async function callVideoApi(video) {
    return submitProviderJob('video', { prompt: video.prompt, style: video.style, aspect_ratio: video.ratio, duration: video.duration, motion: video.motion, negative_prompt: video.negative });
  }
  async function submitProviderJob(kind, payload) {
    const response = await fetch(`/api/${kind}/generate`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const data = await safeJson(response);
    if (!response.ok && response.status !== 202) throw new Error(extractError(data, response.status));
    const direct = extractMediaUrl(data); if (direct) return direct;
    const jobId = data.job_id || data.task_id;
    if (!jobId) throw new Error(data.error || 'Provider không trả URL media hoặc job ID.');
    const started = Date.now();
    while (Date.now() - started < 30 * 60 * 1000) {
      await sleep(5000);
      const statusRes = await fetch(`/api/jobs/status?kind=${kind}&jobId=${encodeURIComponent(jobId)}`, { cache: 'no-store' });
      const statusData = await safeJson(statusRes);
      if (!statusRes.ok) throw new Error(extractError(statusData, statusRes.status));
      const media = extractMediaUrl(statusData); if (media) return media;
      const status = String(statusData.status || 'processing').toLowerCase();
      if (['failed','error','cancelled','canceled'].includes(status)) throw new Error(statusData.error || 'Provider không thể hoàn tất tác vụ.');
      els.creditsText.textContent = `Đang xử lý ${kind === 'music' ? 'nhạc' : 'video'}… ${status}`;
    }
    throw new Error('Tác vụ vẫn đang chạy sau 30 phút. Hãy kiểm tra job trên provider; không gửi lại để tránh tạo tác vụ trùng.');
  }

  // ---------- API helpers ----------
  async function safeJson(res) {
    const text = await res.text();
    try { return JSON.parse(text); } catch { return { raw: text }; }
  }
  function extractError(data, status) {
    if (!data) return 'HTTP ' + status;
    if (typeof data === 'string') return data;
    return data.error?.message || data.error || data.message || data.detail || ('HTTP ' + status);
  }
  function extractMediaUrl(data) {
    if (!data) return null;
    if (typeof data === 'string' && (/^https?:\/\//.test(data) || data.startsWith('/api/music/download?'))) return data;
    // common shapes
    const candidates = [
      data.url, data.audio_url, data.video_url, data.output_url, data.file, data.file_url,
      data.data?.url, data.data?.audio_url, data.data?.video_url, data.data?.[0]?.url,
      data.data?.[0]?.audio_url, data.data?.[0]?.video_url,
      data.result?.url, data.result?.audio_url, data.result?.video_url,
      data.output?.url, data.output?.[0], data.output,
      data[0]?.url, data[0]?.audio_url, data[0]?.video_url
    ];
    for (const c of candidates) {
      if (typeof c === 'string' && (c.startsWith('http://') || c.startsWith('https://') || c.startsWith('data:') || c.startsWith('/api/music/download?'))) return c;
    }
    return null;
  }

  // ---------- render music ----------
  function renderMusicList() {
    const tracks = state.tracks;
    els.musicResultMeta.textContent = tracks.length + ' bản nhạc';
    els.libraryCount.textContent = String(state.tracks.length + state.videos.length);
    els.musicList.innerHTML = '';
    if (!tracks.length) { els.musicList.appendChild(els.musicEmpty); els.musicEmpty.style.display = 'block'; return; }
    els.musicEmpty.style.display = 'none';
    tracks.forEach(track => els.musicList.appendChild(renderTrackCard(track)));
  }

  function renderTrackCard(track) {
    const card = document.createElement('div');
    card.className = 'track-card';
    card.dataset.id = track.id;

    const cover = document.createElement('div');
    cover.className = 'track-cover';
    cover.style.background = gradientForSeed(track.title + track.prompt);
    cover.innerHTML = `
      <div class="cover-overlay">
        <div class="play-btn" data-action="toggle-play" title="Phát/Tạm dừng">
          ${iconPlay()}
        </div>
      </div>`;
    cover.addEventListener('click', () => togglePlay(track.id));

    const body = document.createElement('div');
    body.className = 'track-body';
    const statusClass = track.status === 'ready' ? 'done' : (track.status === 'error' ? 'error' : 'generating');
    const statusLabel = track.status === 'ready' ? 'Sẵn sàng' : (track.status === 'error' ? 'Lỗi' : 'Đang tạo');
    body.innerHTML = `
      <div class="track-top">
        <h3 class="track-title" title="${esc(track.title)}">${esc(track.title)}</h3>
        <span class="track-badge ${statusClass}">${statusLabel}</span>
      </div>
      <p class="track-prompt" title="${esc(track.prompt)}">${esc(track.prompt)}</p>
      <div class="track-meta">
        <span>${formatDuration(Number.isFinite(track.actualDuration) ? track.actualDuration : track.duration)} ${Number.isFinite(track.actualDuration) ? 'thực tế' : 'yêu cầu'}</span>
        <span class="meta-dot"></span>
        <span>${esc(vocalLabel(track.vocal))}</span>
        <span class="meta-dot"></span>
        <span>${esc(track.style || 'Không có tag')}</span>
      </div>`;

    card.appendChild(cover);
    card.appendChild(body);
    if (track.lyrics) {
      const lyrics = document.createElement('details');
      lyrics.className = 'track-lyrics';
      lyrics.style.cssText = 'margin:8px 0;padding:8px 10px;border:1px solid rgba(255,255,255,.10);border-radius:8px';
      const summary = document.createElement('summary');
      summary.textContent = 'Xem lời bài hát / lyrics';
      summary.style.cursor = 'pointer';
      const text = document.createElement('pre');
      text.textContent = track.lyrics;
      text.style.cssText = 'white-space:pre-wrap;overflow-wrap:anywhere;font:inherit;margin:8px 0 0;opacity:.9';
      lyrics.append(summary, text);
      card.appendChild(lyrics);
    }

    if (track.status === 'generating') {
      const note = document.createElement('div');
      note.className = 'generating-note';
      note.innerHTML = `<span class="spinner"></span><span>Đang tạo bản nhạc... ${track.source === 'api' ? 'đợi phản hồi từ API.' : 'đang dựng bản demo.'}</span>`;
      card.appendChild(note);
      const skel = document.createElement('div');
      skel.className = 'track-wave';
      skel.innerHTML = buildSkeletonBars(48);
      card.appendChild(skel);
    } else if (track.status === 'error') {
      const note = document.createElement('div');
      note.className = 'generating-note';
      note.style.color = '#ff9aa6';
      note.innerHTML = `<span>⚠</span><span>${esc(track.error || 'Không thể tạo bản nhạc.')}</span>`;
      card.appendChild(note);
      card.appendChild(buildActions(track, true));
    } else {
      // ready
      card.appendChild(buildWave(track));
      card.appendChild(buildProgress(track));
      card.appendChild(buildActions(track, false));
    }
    return card;
  }

  function buildWave(track) {
    const wave = document.createElement('div');
    wave.className = 'track-wave';
    wave.dataset.waveFor = track.id;
    const bars = track.waveform && track.waveform.length ? track.waveform : makeWaveformSeed(track.prompt);
    bars.forEach((h, i) => {
      const b = document.createElement('span');
      b.className = 'bar';
      b.style.height = Math.max(8, h) + '%';
      b.dataset.index = String(i);
      wave.appendChild(b);
    });
    wave.addEventListener('click', (e) => {
      if (!track.audioUrl && !track._blob) { showToast('Bản demo này cần tạo lại (blob chỉ tồn tại trong phiên hiện tại).', 'info'); return; }
      const rect = wave.getBoundingClientRect();
      const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
      seekTrack(track.id, ratio);
    });
    return wave;
  }

  function buildProgress(track) {
    const wrap = document.createElement('div');
    wrap.className = 'track-progress';
    wrap.innerHTML = `
      <span class="progress-time" data-time-current="${track.id}">0:00</span>
      <div class="progress-bar" data-progress-for="${track.id}">
        <div class="progress-fill" data-fill-for="${track.id}"></div>
      </div>
      <span class="progress-time" data-time-total="${track.id}">${formatDuration(track.duration)}</span>`;
    const bar = wrap.querySelector('.progress-bar');
    bar.addEventListener('click', (e) => {
      const rect = bar.getBoundingClientRect();
      const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
      seekTrack(track.id, ratio);
    });
    return wrap;
  }

  function buildActions(track, isError) {
    const actions = document.createElement('div');
    actions.className = 'track-actions';

    if (!isError) {
      const play = btn('Phát', iconPlay(14), () => togglePlay(track.id));
      play.dataset.playBtnFor = track.id;
      actions.appendChild(play);

      const dl = btn('Tải xuống', iconDownload(), () => downloadTrack(track));
      actions.appendChild(dl);
    }

    const reuse = btn('Dùng prompt', iconReuse(), () => reusePrompt(track));
    actions.appendChild(reuse);

    const del = btn('Xóa', iconTrash(), () => deleteTrack(track.id));
    del.classList.add('danger');
    actions.appendChild(del);
    return actions;
  }

  function btn(label, svg, onClick) {
    const b = document.createElement('button');
    b.className = 'action-btn';
    b.innerHTML = `${svg}<span>${esc(label)}</span>`;
    b.addEventListener('click', onClick);
    return b;
  }

  // ---------- audio playback ----------
  function togglePlay(trackId) {
    const track = state.tracks.find(t => t.id === trackId);
    if (!track) return;
    if (track.status !== 'ready') { showToast('Bản nhạc chưa sẵn sàng.', 'info'); return; }

    // If no audioUrl (e.g. demo blob lost after refresh), regenerate demo on the fly
    if (!track.audioUrl && track.source === 'demo') {
      regenerateDemoAudio(track);
      return;
    }
    if (!track.audioUrl) { showToast('Không có URL audio cho bản nhạc này.', 'error'); return; }

    if (currentAudio && currentAudio.id === trackId) {
      if (currentAudio.audio.paused) { currentAudio.audio.play().catch(handlePlayError); }
      else { currentAudio.audio.pause(); }
      syncPlayUI();
      return;
    }

    // switch track
    if (currentAudio && currentAudio.audio) {
      currentAudio.audio.pause();
    }
    const audio = new Audio(track.audioUrl);
    audio.preload = 'metadata';
    audio.addEventListener('timeupdate', () => onAudioTime(trackId));
    audio.addEventListener('ended', () => { syncPlayUI(); resetProgressUI(trackId); });
    audio.addEventListener('loadedmetadata', () => onAudioTime(trackId));
    audio.addEventListener('play', syncPlayUI);
    audio.addEventListener('pause', syncPlayUI);
    currentAudio = { id: trackId, audio, url: track.audioUrl };
    currentAudioCardId = trackId;
    audio.play().catch(handlePlayError);
    syncPlayUI();
  }

  async function regenerateDemoAudio(track) {
    try {
      setBusy(true, 'Đang dựng lại bản demo...');
      const wavBlob = await generateDemoAudio(track);
      track.audioUrl = URL.createObjectURL(wavBlob);
      track._blob = wavBlob;
      saveState();
      renderMusicList();
      togglePlay(track.id);
    } catch (e) {
      showToast('Không thể dựng lại bản demo: ' + (e.message || e), 'error');
    } finally {
      setBusy(false);
    }
  }

  function handlePlayError(err) {
    console.error(err);
    showToast('Không phát được audio. Nếu dùng API, hãy kiểm tra URL/CORS.', 'error');
    syncPlayUI();
  }

  function seekTrack(trackId, ratio) {
    const track = state.tracks.find(t => t.id === trackId);
    if (!track) return;
    if (!currentAudio || currentAudio.id !== trackId) {
      // start playing then seek once metadata ready
      if (!track.audioUrl && track.source === 'demo') { regenerateDemoAudio(track).then(() => seekWhenReady(trackId, ratio)); return; }
      if (!track.audioUrl) return;
      if (currentAudio && currentAudio.audio) currentAudio.audio.pause();
      const audio = new Audio(track.audioUrl);
      currentAudio = { id: trackId, audio, url: track.audioUrl };
      audio.addEventListener('timeupdate', () => onAudioTime(trackId));
      audio.addEventListener('ended', () => { syncPlayUI(); resetProgressUI(trackId); });
      audio.addEventListener('play', syncPlayUI);
      audio.addEventListener('pause', syncPlayUI);
      audio.addEventListener('loadedmetadata', () => { seekWhenReady(trackId, ratio); audio.play().catch(handlePlayError); }, { once: true });
      audio.load();
      syncPlayUI();
      return;
    }
    seekWhenReady(trackId, ratio);
  }

  function seekWhenReady(trackId, ratio) {
    if (!currentAudio || currentAudio.id !== trackId) return;
    const a = currentAudio.audio;
    const dur = isFinite(a.duration) && a.duration > 0 ? a.duration : (state.tracks.find(t => t.id === trackId)?.duration || 60);
    a.currentTime = Math.max(0, Math.min(dur * ratio, dur - 0.05));
    onAudioTime(trackId);
  }

  function onAudioTime(trackId) {
    if (!currentAudio || currentAudio.id !== trackId) return;
    const a = currentAudio.audio;
    const track = state.tracks.find(t => t.id === trackId);
    const dur = isFinite(a.duration) && a.duration > 0 ? a.duration : (track ? track.duration : 0);
    const cur = a.currentTime || 0;
    const ratio = dur > 0 ? Math.min(1, cur / dur) : 0;
    const fill = document.querySelector(`[data-fill-for="${cssEscape(trackId)}"]`);
    if (fill) fill.style.width = (ratio * 100) + '%';
    const curEl = document.querySelector(`[data-time-current="${cssEscape(trackId)}"]`);
    const totEl = document.querySelector(`[data-time-total="${cssEscape(trackId)}"]`);
    if (curEl) curEl.textContent = formatTime(cur);
    if (totEl && dur) totEl.textContent = formatTime(dur);

    // wave highlight
    const wave = document.querySelector(`[data-wave-for="${cssEscape(trackId)}"]`);
    if (wave) {
      const bars = Array.from(wave.querySelectorAll('.bar'));
      const activeIndex = Math.floor(ratio * bars.length);
      bars.forEach((b, i) => {
        b.classList.toggle('played', i < activeIndex);
        b.classList.toggle('active', i === activeIndex);
      });
    }
  }

  function resetProgressUI(trackId) {
    const fill = document.querySelector(`[data-fill-for="${cssEscape(trackId)}"]`);
    if (fill) fill.style.width = '0%';
    const curEl = document.querySelector(`[data-time-current="${cssEscape(trackId)}"]`);
    if (curEl) curEl.textContent = '0:00';
    const wave = document.querySelector(`[data-wave-for="${cssEscape(trackId)}"]`);
    if (wave) Array.from(wave.querySelectorAll('.bar')).forEach(b => { b.classList.remove('played','active'); });
  }

  function syncPlayUI() {
    const playingId = (currentAudio && currentAudio.audio && !currentAudio.audio.paused) ? currentAudio.id : null;
    qa('.track-card').forEach(card => {
      const id = card.dataset.id;
      const btnPlay = card.querySelector('.play-btn');
      if (btnPlay) btnPlay.innerHTML = (playingId === id) ? iconPause() : iconPlay();
      const actionPlay = card.querySelector(`[data-play-btn-for="${cssEscape(id)}"]`);
      if (actionPlay) actionPlay.innerHTML = `${(playingId === id) ? iconPause(14) : iconPlay(14)}<span>${playingId === id ? 'Tạm dừng' : 'Phát'}</span>`;
    });
  }
  // ---------- track actions ----------
  function downloadTrack(track) {
    if (track._blob) {
      saveBlob(track._blob, safeName(track.title) + '.wav');
      return;
    }
    if (!track.audioUrl) { showToast('Không có file audio để tải.', 'error'); return; }
    // ACE-Step audio lives on a provider domain; proxy it through an authenticated same-origin download route.
    const a = document.createElement('a');
    try {
      const media = new URL(track.audioUrl, location.origin);
      if (media.origin === location.origin && media.pathname === '/api/music/download') {
        media.searchParams.set('download', '1');
        a.href = media.toString();
        a.download = safeName(track.title) + '.mp3';
      } else if (media.protocol === 'https:' && media.pathname === '/v1/audio') {
        a.href = '/api/music/download?url=' + encodeURIComponent(media.href) + '&name=' + encodeURIComponent(safeName(track.title)) + '&download=1';
        a.download = safeName(track.title) + '.mp3';
      } else {
        // Retain direct download for other custom providers that return a direct audio file URL.
        a.href = track.audioUrl;
        a.download = safeName(track.title) + '.mp3';
        a.target = '_blank';
        a.rel = 'noopener';
      }
    } catch {
      showToast('URL audio không hợp lệ.', 'error');
      return;
    }
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function reusePrompt(track) {
    els.musicPrompt.value = track.prompt || '';
    if (track.lyrics) {
      els.musicLyrics.value = track.lyrics;
      qa('.seg', els.musicModeSeg).forEach(s => s.classList.toggle('active', s.dataset.mode === 'custom'));
      syncSegMode('custom');
    }
    if (track.title) els.musicTitle.value = track.title;
    if (track.style) {
      els.musicStyle.value = track.style;
      const tags = splitTags(track.style);
      qa('.chip', els.styleChips).forEach(c => c.classList.toggle('active', tags.includes(c.dataset.chip)));
    }
    if (track.duration) els.musicDuration.value = String(track.duration);
    if (track.vocal) els.musicVocal.value = track.vocal;
    if (track.tempo) { els.musicTempo.value = String(track.tempo); updateTempoLabel(); paintRange(els.musicTempo); }
    updateCounters();
    // switch to music tab
    document.querySelector('.nav-item[data-tab="music"]').click();
    showToast('Đã nạp prompt vào form.', 'info');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function deleteTrack(id) {
    const t = state.tracks.find(x => x.id === id);
    if (!t) return;
    if (!confirm(`Xóa "${t.title}"?`)) return;
    if (currentAudio && currentAudio.id === id) {
      currentAudio.audio.pause();
      currentAudio = null;
    }
    if (isBlobUrl(t.audioUrl)) URL.revokeObjectURL(t.audioUrl);
    state.tracks = state.tracks.filter(x => x.id !== id);
    saveState();
    renderMusicList();
    renderLibrary();
  }

  // ---------- render video ----------
  function renderVideoList() {
    const videos = state.videos;
    els.videoResultMeta.textContent = videos.length + ' video';
    els.libraryCount.textContent = String(state.tracks.length + state.videos.length);
    els.videoList.innerHTML = '';
    if (!videos.length) { els.videoList.appendChild(els.videoEmpty); els.videoEmpty.style.display = 'block'; return; }
    els.videoEmpty.style.display = 'none';
    videos.forEach(v => els.videoList.appendChild(renderVideoCard(v)));
  }

  function renderVideoCard(video) {
    const card = document.createElement('div');
    card.className = 'video-card';
    card.dataset.id = video.id;

    const preview = document.createElement('div');
    const ratioClass = video.ratio === '9:16' ? 'ratio-9-16' : (video.ratio === '1:1' ? 'ratio-1-1' : '');
    preview.className = `video-preview ${ratioClass}`.trim();

    if (video.status === 'ready' && video.videoUrl) {
      const vid = document.createElement('video');
      vid.src = video.videoUrl;
      vid.controls = true;
      vid.playsInline = true;
      vid.preload = 'metadata';
      if (video.poster) vid.poster = video.poster;
      preview.appendChild(vid);
    } else if (video.status === 'generating') {
      preview.innerHTML = `
        <div class="video-placeholder">
          <span class="vp-icon"><span class="spinner" style="width:28px;height:28px;border-width:3px;display:inline-block;"></span></span>
          <p>Đang tạo video demo...</p>
        </div>`;
    } else {
      preview.innerHTML = `
        <div class="video-placeholder">
          <span class="vp-icon">⚠</span>
          <p>${esc(video.error || 'Video chưa khả dụng. Nếu đây là demo cũ, hãy tạo lại.')}</p>
        </div>`;
    }

    const info = document.createElement('div');
    info.className = 'video-info';
    const statusClass = video.status === 'ready' ? 'done' : (video.status === 'error' ? 'error' : 'generating');
    const statusLabel = video.status === 'ready' ? 'Sẵn sàng' : (video.status === 'error' ? 'Lỗi' : 'Đang tạo');
    info.innerHTML = `
      <div class="video-top">
        <h3 class="video-title">${esc(video.title)}</h3>
        <span class="track-badge ${statusClass}">${statusLabel}</span>
      </div>
      <p class="video-desc" title="${esc(video.prompt)}">${esc(video.prompt)}</p>
      <div class="video-meta">
        <span>${esc(video.style)}</span>
        <span>•</span>
        <span>${esc(video.ratio)}</span>
        <span>•</span>
        <span>${video.duration}s</span>
      </div>
    `;

    const actions = document.createElement('div');
    actions.className = 'video-actions';
    if (video.status === 'ready' && (video.videoUrl || video._blob)) {
      actions.appendChild(btn('Tải xuống', iconDownload(), () => downloadVideo(video)));
    }
    actions.appendChild(btn('Dùng prompt', iconReuse(), () => reuseVideoPrompt(video)));
    const del = btn('Xóa', iconTrash(), () => deleteVideo(video.id));
    del.classList.add('danger');
    actions.appendChild(del);
    info.appendChild(actions);

    card.appendChild(preview);
    card.appendChild(info);
    return card;
  }

  function downloadVideo(video) {
    if (video._blob) { saveBlob(video._blob, safeName(video.title) + '.webm'); return; }
    if (!video.videoUrl) { showToast('Không có file video để tải.', 'error'); return; }
    const a = document.createElement('a');
    a.href = video.videoUrl;
    a.download = safeName(video.title) + '.mp4';
    a.target = '_blank';
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function reuseVideoPrompt(video) {
    els.videoPrompt.value = video.prompt || '';
    els.videoStyle.value = video.style || 'cinematic';
    els.videoRatio.value = video.ratio || '16:9';
    els.videoDuration.value = String(video.duration || 30);
    els.videoMotion.value = video.motion || 'medium';
    els.videoNegative.value = video.negative || '';
    updateCounters();
    document.querySelector('.nav-item[data-tab="video"]').click();
    showToast('Đã nạp prompt video vào form.', 'info');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function deleteVideo(id) {
    const v = state.videos.find(x => x.id === id);
    if (!v) return;
    if (!confirm(`Xóa "${v.title}"?`)) return;
    if (isBlobUrl(v.videoUrl)) URL.revokeObjectURL(v.videoUrl);
    state.videos = state.videos.filter(x => x.id !== id);
    saveState();
    renderVideoList();
    renderLibrary();
  }
  // ---------- library ----------
  function bindLibraryFilters() {
    qa('.filter-tab[data-filter]').forEach(btn => {
      btn.addEventListener('click', () => {
        libraryFilter = btn.dataset.filter;
        qa('.filter-tab[data-filter]').forEach(b => b.classList.toggle('active', b.dataset.filter === libraryFilter));
        renderLibrary();
      });
    });
  }

  function renderLibrary() {
    const items = getLibraryItems();
    els.libraryCount.textContent = String(state.tracks.length + state.videos.length);
    els.libraryList.innerHTML = '';
    if (!items.length) { els.libraryList.appendChild(els.libraryEmpty); els.libraryEmpty.style.display = 'block'; return; }
    els.libraryEmpty.style.display = 'none';
    items.forEach(item => els.libraryList.appendChild(renderLibraryItem(item)));
  }

  function getLibraryItems() {
    let items = [
      ...state.tracks.map(t => ({ ...t, kind: 'music' })),
      ...state.videos.map(v => ({ ...v, kind: 'video' }))
    ];
    if (libraryFilter !== 'all') items = items.filter(i => i.kind === libraryFilter);
    items.sort((a,b) => new Date(b.createdAt) - new Date(a.createdAt));
    return items;
  }

  function renderLibraryItem(item) {
    const row = document.createElement('div');
    row.className = 'library-item';
    const isMusic = item.kind === 'music';
    const thumb = document.createElement('div');
    thumb.className = 'lib-thumb' + (isMusic ? '' : ' video-thumb');
    thumb.style.background = gradientForSeed(item.title + item.prompt);
    thumb.textContent = isMusic ? '♪' : '▣';

    const body = document.createElement('div');
    body.className = 'lib-body';
    const status = item.status === 'ready' ? 'Sẵn sàng' : (item.status === 'error' ? 'Lỗi' : 'Đang tạo');
    body.innerHTML = `
      <p class="lib-title" title="${esc(item.title)}">${esc(item.title)}</p>
      <p class="lib-sub" title="${esc(item.prompt)}">${esc(item.prompt)}</p>
      <div class="lib-meta">${formatDate(item.createdAt)} · ${status}</div>`;

    const actions = document.createElement('div');
    actions.className = 'lib-actions';
    const pill = document.createElement('span');
    pill.className = 'type-pill ' + (isMusic ? 'music' : 'video');
    pill.textContent = isMusic ? 'Nhạc' : 'Video';
    actions.appendChild(pill);

    const openBtn = btn('Mở', iconReuse(), () => {
      if (isMusic) { document.querySelector('.nav-item[data-tab="music"]').click(); scrollToCard(item.id); }
      else { document.querySelector('.nav-item[data-tab="video"]').click(); scrollToCard(item.id); }
    });
    actions.appendChild(openBtn);

    row.appendChild(thumb);
    row.appendChild(body);
    row.appendChild(actions);
    return row;
  }

  function scrollToCard(id) {
    setTimeout(() => {
      const el = document.querySelector(`[data-id="${cssEscape(id)}"]`);
      if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.style.outline = '2px solid rgba(255,106,61,0.6)'; setTimeout(() => el.style.outline = '', 1400); }
    }, 100);
  }

  // ---------- demo audio (WAV synth) ----------
  async function generateDemoAudio(track) {
    const duration = Math.min(30, Math.max(12, Math.round(track.duration / 4))); // demo preview length
    const sampleRate = 44100;
    const offline = new OfflineAudioContext(2, sampleRate * duration, sampleRate);
    const tempoMap = { 1: 70, 2: 85, 3: 100, 4: 120, 5: 140 };
    const bpm = tempoMap[track.tempo] || 100;
    const beat = 60 / bpm;

    // scale selection based on prompt hash
    const seed = hashString(track.prompt + '|' + track.style + '|' + track.vocal);
    const scales = [
      [0,2,3,5,7,8,10], // natural minor
      [0,2,4,5,7,9,11], // major
      [0,3,5,7,10],     // minor pentatonic
      [0,2,4,7,9],      // major pentatonic
      [0,2,3,5,7,10]    // dorian-ish
    ];
    const scale = scales[seed % scales.length];
    const roots = [48, 50, 52, 53, 55, 57]; // C3..A3
    const root = roots[seed % roots.length];

    // master
    const master = offline.createGain();
    master.gain.value = 0.7;
    const compressor = offline.createDynamicsCompressor();
    compressor.threshold.value = -18;
    compressor.ratio.value = 4;
    master.connect(compressor).connect(offline.destination);

    // ambient pad
    const padGain = offline.createGain();
    padGain.gain.value = 0.16;
    const padFilter = offline.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 1800;
    padFilter.Q.value = 0.5;
    padGain.connect(padFilter).connect(master);

    const chordRoots = [0, 3, 4, 0].map((deg, i) => root + scale[deg % scale.length]);
    for (let bar = 0; bar < Math.ceil(duration / (beat * 4)); bar++) {
      const chordRoot = chordRoots[bar % chordRoots.length];
      const notes = [chordRoot, chordRoot + 7, chordRoot + 12];
      const t0 = bar * beat * 4;
      const t1 = Math.min(duration, t0 + beat * 4);
      notes.forEach((midi, ni) => {
        const osc = offline.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = midiToFreq(midi);
        const g = offline.createGain();
        const attack = 0.3;
        const rel = 0.6;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(0.18 / (ni + 1), t0 + attack);
        g.gain.setValueAtTime(0.14 / (ni + 1), Math.max(t0 + attack, t1 - rel));
        g.gain.linearRampToValueAtTime(0.0001, t1);
        osc.connect(g).connect(padGain);
        osc.start(t0);
        osc.stop(t1 + 0.05);
      });
    }

    // melody / arpeggio
    const leadGain = offline.createGain();
    leadGain.gain.value = track.vocal === 'instrumental' ? 0.13 : 0.11;
    const leadFilter = offline.createBiquadFilter();
    leadFilter.type = 'lowpass';
    leadFilter.frequency.value = 3200;
    leadGain.connect(leadFilter).connect(master);
    const step = beat / 2;
    const steps = Math.floor(duration / step);
    for (let i = 0; i < steps; i++) {
      const t = i * step;
      const deg = (seed + i * 2 + (i % 3)) % scale.length;
      const octave = (i % 8 < 4) ? 12 : 24;
      const midi = root + scale[deg] + octave;
      const osc = offline.createOscillator();
      osc.type = (seed % 2 === 0) ? 'triangle' : 'sine';
      osc.frequency.value = midiToFreq(midi);
      // slight glide
      if (i > 0) {
        const prevDeg = (seed + (i-1) * 2 + ((i-1) % 3)) % scale.length;
        const prevMidi = root + scale[prevDeg] + ((i-1) % 8 < 4 ? 12 : 24);
        osc.frequency.setValueAtTime(midiToFreq(prevMidi), t);
        osc.frequency.linearRampToValueAtTime(midiToFreq(midi), t + 0.03);
      }
      const g = offline.createGain();
      const vel = 0.06 + ((i % 4 === 0) ? 0.04 : 0);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vel, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + step * 0.92);
      osc.connect(g).connect(leadGain);
      osc.start(t);
      osc.stop(t + step);
    }

    // bass
    const bassGain = offline.createGain();
    bassGain.gain.value = 0.18;
    const bassFilter = offline.createBiquadFilter();
    bassFilter.type = 'lowpass'; bassFilter.frequency.value = 220;
    bassGain.connect(bassFilter).connect(master);
    for (let bar = 0; bar < Math.ceil(duration / (beat * 4)); bar++) {
      const chordRoot = chordRoots[bar % chordRoots.length];
      for (let n = 0; n < 4; n++) {
        const t = bar * beat * 4 + n * beat;
        if (t >= duration) break;
        const osc = offline.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = midiToFreq(chordRoot - 12);
        const g = offline.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.22, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t + beat * 0.8);
        osc.connect(g).connect(bassGain);
        osc.start(t);
        osc.stop(t + beat);
      }
    }

    // simple drum (noise hat + kick click) for higher tempos
    if (track.tempo >= 2) {
      const drumGain = offline.createGain();
      drumGain.gain.value = track.tempo >= 4 ? 0.12 : 0.07;
      drumGain.connect(master);
      for (let i = 0; i < steps; i++) {
        const t = i * step;
        if (t >= duration) break;
        // hat
        const bufferSize = Math.floor(sampleRate * 0.03);
        const buffer = offline.createBuffer(1, bufferSize, sampleRate);
        const data = buffer.getChannelData(0);
        for (let j = 0; j < bufferSize; j++) data[j] = Math.random() * 2 - 1;
        const noise = offline.createBufferSource();
        noise.buffer = buffer;
        const hp = offline.createBiquadFilter();
        hp.type = 'highpass'; hp.frequency.value = 6000;
        const g = offline.createGain();
        const accent = (i % 2 === 0) ? 0.12 : 0.05;
        g.gain.setValueAtTime(accent, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
        noise.connect(hp).connect(g).connect(drumGain);
        noise.start(t);

        // kick on downbeats
        if (i % 4 === 0) {
          const osc = offline.createOscillator();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(120, t);
          osc.frequency.exponentialRampToValueAtTime(40, t + 0.12);
          const kg = offline.createGain();
          kg.gain.setValueAtTime(0.35, t);
          kg.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
          osc.connect(kg).connect(drumGain);
          osc.start(t);
          osc.stop(t + 0.3);
        }
      }
    }

    // gentle fade in/out
    master.gain.setValueAtTime(0.0001, 0);
    master.gain.linearRampToValueAtTime(0.75, 0.5);
    master.gain.setValueAtTime(0.75, Math.max(0.5, duration - 0.8));
    master.gain.linearRampToValueAtTime(0.0001, duration);

    const rendered = await offline.startRendering();
    return audioBufferToWavBlob(rendered);
  }

  function midiToFreq(midi) { return 440 * Math.pow(2, (midi - 69) / 12); }

  function audioBufferToWavBlob(buffer) {
    const numChannels = buffer.numberOfChannels;
    const sampleRate = buffer.sampleRate;
    const format = 1; // PCM
    const bitDepth = 16;
    const samples = buffer.length * numChannels;
    const blockAlign = numChannels * bitDepth / 8;
    const dataSize = samples * bitDepth / 8;
    const arrayBuffer = new ArrayBuffer(44 + dataSize);
    const view = new DataView(arrayBuffer);

    writeString(view, 0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeString(view, 8, 'WAVE');
    writeString(view, 12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, format, true);
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * blockAlign, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, bitDepth, true);
    writeString(view, 36, 'data');
    view.setUint32(40, dataSize, true);

    // interleave
    const channels = [];
    for (let i = 0; i < numChannels; i++) channels.push(buffer.getChannelData(i));
    let offset = 44;
    for (let i = 0; i < buffer.length; i++) {
      for (let ch = 0; ch < numChannels; ch++) {
        let sample = channels[ch][i];
        sample = Math.max(-1, Math.min(1, sample));
        view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7FFF, true);
        offset += 2;
      }
    }
    return new Blob([arrayBuffer], { type: 'audio/wav' });
  }
  function writeString(view, offset, str) { for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i)); }
  // ---------- demo video (canvas -> webm) ----------
  async function generateDemoVideo(video) {
    const duration = Math.min(10, Math.max(3, Number(video.duration) || 5));
    const fps = 30;
    const { width, height } = ratioToSize(video.ratio);
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext('2d');

    const seed = hashString(video.prompt + '|' + video.style);
    const palettes = [
      ['#0f1020', '#3a1c71', '#d76d77', '#ffaf7b'],
      ['#05070f', '#0f2027', '#2c5364', '#7bdff2'],
      ['#120a1f', '#41295a', '#2F0743', '#c471ed'],
      ['#0a0f14', '#1d2b64', '#f8cdda', '#7f7fd5'],
      ['#0b0b10', '#2b1f16', '#8a4b2f', '#ffb37a']
    ];
    const pal = palettes[seed % palettes.length];
    const particles = Array.from({ length: 60 }, (_, i) => ({
      x: (hashFloat(seed + i * 13) * width),
      y: (hashFloat(seed + i * 29) * height),
      r: 1 + hashFloat(seed + i * 7) * 3,
      s: 0.2 + hashFloat(seed + i * 17) * 1.2,
      a: 0.15 + hashFloat(seed + i * 23) * 0.55
    }));

    const stream = canvas.captureStream(fps);
    const chunks = [];
    const mime = pickSupportedMime();
    const recorder = mime ? new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 2500000 }) : new MediaRecorder(stream);
    recorder.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.push(e.data); };

    const poster = renderVideoFrame(ctx, width, height, 0, duration, pal, particles, video, seed);

    const started = performance.now();
    let frame = 0;
    const totalFrames = duration * fps;

    const recordingDone = new Promise((resolve) => { recorder.onstop = resolve; });
    recorder.start();

    await new Promise((resolve) => {
      function tick() {
        const t = Math.min(duration, frame / fps);
        renderVideoFrame(ctx, width, height, t, duration, pal, particles, video, seed);
        frame++;
        if (frame <= totalFrames) {
          // pace roughly in real-time but don't overrun badly
          setTimeout(tick, 1000 / fps);
        } else {
          resolve();
        }
      }
      tick();
    });

    // add a tiny tail
    await sleep(200);
    recorder.stop();
    await recordingDone;

    const blob = new Blob(chunks, { type: mime || 'video/webm' });
    const url = URL.createObjectURL(blob);
    return { url, blob, poster };
  }

  function renderVideoFrame(ctx, w, h, t, duration, pal, particles, video, seed) {
    // background gradient
    const g = ctx.createLinearGradient(0, 0, w * 0.8, h);
    g.addColorStop(0, pal[0]);
    g.addColorStop(0.45, pal[1]);
    g.addColorStop(1, pal[2]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // animated glow
    const p = duration > 0 ? t / duration : 0;
    const cx = w * (0.3 + 0.4 * Math.sin(p * Math.PI * 2 + seed * 0.01));
    const cy = h * (0.35 + 0.25 * Math.cos(p * Math.PI * 2 * 0.8));
    const rg = ctx.createRadialGradient(cx, cy, 10, cx, cy, Math.max(w,h) * 0.55);
    rg.addColorStop(0, hexToRgba(pal[3], 0.55));
    rg.addColorStop(0.4, hexToRgba(pal[2], 0.18));
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0,0,w,h);

    // motion lines / particles
    ctx.save();
    for (const part of particles) {
      const drift = (t * 20 * part.s) % (h + 40);
      const yy = (part.y + drift) % (h + 40) - 20;
      const xx = (part.x + Math.sin(t * 0.6 + part.y * 0.01) * 18) % w;
      ctx.globalAlpha = part.a * (0.6 + 0.4 * Math.sin(t + part.x));
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(xx, yy, part.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // cinematic bars for 16:9 / default
    const barH = Math.round(h * 0.08);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(0, 0, w, barH);
    ctx.fillRect(0, h - barH, w, barH);

    // waveform-like center visual
    const midY = h * 0.55;
    ctx.lineWidth = 2;
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      const amp = (18 + k * 10) * (0.7 + 0.3 * Math.sin(t * 1.5 + k));
      for (let x = 0; x <= w; x += 8) {
        const n = Math.sin((x / w) * Math.PI * 4 + t * (1.2 + k * 0.2) + seed * 0.001) 
                * Math.cos((x / w) * Math.PI * 2 - t * 0.8);
        const y = midY + n * amp + k * 8;
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = hexToRgba(pal[3], 0.18 + k * 0.1);
      ctx.stroke();
    }

    // prompt text
    const title = (video.title || 'Video Demo').slice(0, 48);
    const prompt = (video.prompt || '').slice(0, 120);
    ctx.fillStyle = 'rgba(255,255,255,0.96)';
    ctx.font = `700 ${Math.round(w * 0.045)}px Inter, Arial, sans-serif`;
    ctx.textBaseline = 'top';
    wrapText(ctx, title, Math.round(w * 0.08), Math.round(h * 0.18), Math.round(w * 0.84), Math.round(w * 0.055));

    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    ctx.font = `400 ${Math.round(w * 0.024)}px Inter, Arial, sans-serif`;
    wrapText(ctx, prompt, Math.round(w * 0.08), Math.round(h * 0.32), Math.round(w * 0.84), Math.round(w * 0.036));

    // footer meta
    ctx.fillStyle = 'rgba(255,255,255,0.68)';
    ctx.font = `600 ${Math.round(w * 0.022)}px Inter, Arial, sans-serif`;
    ctx.fillText(`Sound Studio Demo • ${video.style || 'cinematic'} • ${video.ratio}`, Math.round(w * 0.08), Math.round(h * 0.84));

    // progress bar
    const pbX = Math.round(w * 0.08);
    const pbY = Math.round(h * 0.90);
    const pbW = Math.round(w * 0.84);
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    roundRect(ctx, pbX, pbY, pbW, 4, 2); ctx.fill();
    ctx.fillStyle = hexToRgba(pal[3], 0.95);
    roundRect(ctx, pbX, pbY, Math.max(4, pbW * p), 4, 2); ctx.fill();

    // return poster data url at t=0
    if (t === 0) {
      try { return canvas.toDataURL('image/jpeg', 0.82); } catch { return null; }
    }
    return null;
  }

  function ratioToSize(ratio) {
    switch (ratio) {
      case '9:16': return { width: 720, height: 1280 };
      case '1:1': return { width: 960, height: 960 };
      case '16:9':
      default: return { width: 1280, height: 720 };
    }
  }
  function pickSupportedMime() {
    const candidates = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    for (const m of candidates) { if (window.MediaRecorder && MediaRecorder.isTypeSupported(m)) return m; }
    return '';
  }
  function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
    const words = String(text || '').split(/\s+/);
    let line = ''; let yy = y; let lines = 0;
    for (let i = 0; i < words.length; i++) {
      const test = line ? (line + ' ' + words[i]) : words[i];
      if (ctx.measureText(test).width > maxWidth && line) {
        ctx.fillText(line, x, yy);
        line = words[i]; yy += lineHeight; lines++;
        if (lines >= 3) { ctx.fillText(line.length > 0 ? line + '…' : '…', x, yy); return; }
      } else { line = test; }
    }
    if (line) ctx.fillText(line, x, yy);
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x+r,y); ctx.arcTo(x+w,y,x+w,y+h,r); ctx.arcTo(x+w,y+h,x,y+h,r); ctx.arcTo(x,y+h,x,y,r); ctx.arcTo(x,y,x+w,y,r); ctx.closePath();
  }
  function hexToRgba(hex, a) {
    const h = hex.replace('#','');
    const full = h.length === 3 ? h.split('').map(c=>c+c).join('') : h;
    const n = parseInt(full, 16);
    const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    return `rgba(${r},${g},${b},${a})`;
  }
  // ---------- resume pending demos (after reload) ----------
  function resumePendingDemos() {
    // Blobs don't survive reload; mark demo items as ready-but-needing-regeneration
    let changed = false;
    state.tracks.forEach(t => {
      if (t.status === 'generating' && t.source === 'demo') {
        // can't resume; mark error with friendly message
        t.status = 'error';
        t.error = 'Bản demo bị gián đoạn khi tải lại trang. Bấm "Dùng prompt" để tạo lại.';
        changed = true;
      } else if (t.status === 'ready' && t.source === 'demo' && !t.audioUrl) {
        // keep as ready; we'll regenerate on play
        t.audioUrl = null;
      }
    });
    state.videos.forEach(v => {
      if (v.status === 'generating' && v.source === 'demo') {
        v.status = 'error';
        v.error = 'Video demo bị gián đoạn khi tải lại trang. Bấm "Dùng prompt" để tạo lại.';
        changed = true;
      } else if (v.status === 'ready' && v.source === 'demo' && !v.videoUrl) {
        v.status = 'error';
        v.error = 'File video demo chỉ tồn tại trong phiên cũ. Hãy tạo lại.';
        changed = true;
      }
    });
    if (changed) saveState();
  }

  // ---------- UI helpers ----------
  function setBusy(isBusy, text) {
    els.musicGenerateBtn.disabled = isBusy;
    els.videoGenerateBtn.disabled = isBusy;
    document.querySelector('.credits-dot').classList.toggle('busy', isBusy);
    if (isBusy) els.creditsText.textContent = text || 'Đang xử lý...';
  }

  function showToast(message, type = 'info') {
    const t = document.createElement('div');
    t.className = `toast ${type}`;
    t.textContent = message;
    els.toastWrap.appendChild(t);
    setTimeout(() => { t.remove(); }, 3400);
  }

  // ---------- icons ----------
  function iconPlay(size=16) { return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5L8 5.5Z"/></svg>`; }
  function iconPause(size=16) { return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5.5h3v13H7zM14 5.5h3v13h-3z"/></svg>`; }
  function iconDownload() { return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 3v12m0 0 4-4m-4 4-4-4M5 19h14"/></svg>`; }
  function iconReuse() { return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M14 4h6v6M20 4l-8 8M10 6H7a3 3 0 0 0-3 3v8a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3v-3"/></svg>`; }
  function iconTrash() { return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M5 7h14M9 7V5h6v2M8 7l1 12h6l1-12"/></svg>`; }

  // ---------- formatting / utils ----------
  function uid() { return 'id_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8); }
  function esc(str) { return String(str ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;'); }
  function isBlobUrl(url) { return typeof url === 'string' && url.startsWith('blob:'); }
  function cssEscape(s) { return String(s).replace(/"/g, '\\"'); }
  function probeAudioDuration(url) {
    return new Promise(resolve => {
      const probe = new Audio();
      let settled = false;
      const finish = value => {
        if (settled) return;
        settled = true;
        probe.removeAttribute('src');
        probe.load();
        resolve(value);
      };
      probe.preload = 'metadata';
      probe.addEventListener('loadedmetadata', () => finish(Number.isFinite(probe.duration) ? probe.duration : null), { once: true });
      probe.addEventListener('error', () => finish(null), { once: true });
      setTimeout(() => finish(null), 15000);
      probe.src = url;
      probe.load();
    });
  }

  function formatDuration(sec) {
    sec = Math.max(0, Math.round(Number(sec) || 0));
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return m + ':' + String(s).padStart(2, '0');
  }
  function formatTime(sec) {
    if (!isFinite(sec) || sec < 0) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return m + ':' + String(s).padStart(2, '0');
  }
  function formatDate(iso) {
    try {
      const d = new Date(iso);
      return d.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });
    } catch { return ''; }
  }
  function vocalLabel(v) { return ({ female:'Giọng nữ', male:'Giọng nam', duet:'Song ca', instrumental:'Instrumental' })[v] || v || '—'; }
  function safeName(name) { return String(name || 'output').toLowerCase().replace(/[^a-z0-9\u00C0-\u024f\u1e00-\u1eff]+/gi,'-').replace(/^-+|-+$/g,'').slice(0,60) || 'output'; }
  function hashString(str) { let h = 0; const s = String(str||''); for (let i=0;i<s.length;i++){ h = ((h<<5)-h) + s.charCodeAt(i); h |= 0; } return Math.abs(h); }
  function hashFloat(n) { // deterministic 0..1
    const x = Math.sin(n * 999.123) * 43758.5453;
    return x - Math.floor(x);
  }
  function gradientForSeed(str) {
    const h = hashString(str);
    const palettes = [
      ['#3a2a6a','#ff6a5a'], ['#1e5a7a','#6ad1ff'], ['#5a2a5a','#ff8ac0'],
      ['#2a5a4a','#7affc0'], ['#6a3a2a','#ffb06a'], ['#2a3a6a','#9aa8ff']
    ];
    const p = palettes[h % palettes.length];
    return `linear-gradient(135deg, ${p[0]} 0%, ${p[1]} 100%)`;
  }
  function makeWaveformSeed(str) {
    const seed = hashString(str || 'wave');
    const bars = [];
    for (let i = 0; i < 48; i++) {
      const base = 20 + (hashFloat(seed + i * 7) * 60);
      const shape = 0.6 + 0.4 * Math.sin((i / 48) * Math.PI);
      bars.push(Math.round(base * shape));
    }
    return bars;
  }
  function buildSkeletonBars(n) {
    let html = '<div class="skeleton-wave">';
    for (let i=0;i<n;i++){ const h = 15 + Math.floor((Math.sin(i*0.5)+1)*30); html += `<span style="height:${h}%"></span>`; }
    html += '</div>';
    return html;
  }
  function makeTitleFromPrompt(prompt) {
    const clean = prompt.replace(/\s+/g,' ').trim();
    const words = clean.split(' ').slice(0, 6).join(' ');
    return words.length < clean.length ? words + '…' : words || 'Bản nhạc mới';
  }
  function makeVideoTitle(prompt) {
    const clean = prompt.replace(/\s+/g,' ').trim();
    const words = clean.split(' ').slice(0, 6).join(' ');
    return (words.length < clean.length ? words + '…' : words) || 'Video mới';
  }
  function simulateProgress(ms) { return new Promise(r => setTimeout(r, ms)); }
  function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
  function saveBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ---------- start ----------
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

})();
