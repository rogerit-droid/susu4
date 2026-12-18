// Vercel Serverless Function - Generate song plan using Pollinations AI (free)
// POST { prompt, durationSec, style, mood, language, singer }
module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const {
      prompt = '',
      durationSec = 120,
      style = 'pop',
      mood = 'emotional',
      language = 'vi',
      singer = 'Luna'
    } = body;

    if (!prompt || !String(prompt).trim()) {
      return res.status(400).json({ error: 'Missing prompt' });
    }

    const safeDuration = Math.max(30, Math.min(300, Number(durationSec) || 120));
    const safeLang = language === 'en' ? 'English' : 'Vietnamese';

    const system = `You are a professional music producer and songwriter. 
Return ONLY valid JSON (no markdown, no explanation) with this exact schema:
{
  "title": "song title",
  "genre": "genre",
  "bpm": 90,
  "key": "C minor",
  "mood": "mood",
  "singer": "singer name",
  "structure": [
    {"section":"Intro","bars":4,"energy":2,"description":"..."},
    {"section":"Verse 1","bars":8,"energy":3,"description":"..."},
    {"section":"Chorus","bars":8,"energy":5,"description":"..."}
  ],
  "lyrics": [
    {"section":"Verse 1","lines":["line1","line2","line3","line4"]},
    {"section":"Chorus","lines":["line1","line2","line3","line4"]}
  ],
  "hook": "short catchy hook line",
  "imagePrompt": "a detailed album cover art prompt in English, cinematic, no text",
  "videoScenes": [
    {"time":0,"prompt":"scene description in English for image generator","caption":"short caption"}
  ]
}
Rules:
- Write lyrics in ${safeLang}.
- Match the requested style/mood.
- Total structure should fit about ${safeDuration} seconds (assume 4 beats per bar).
- Include 4-8 sections (Intro/Verse/Chorus/Verse/Chorus/Bridge/Chorus/Outro as appropriate).
- Each lyric section should have 2-6 lines.
- Create 4-6 videoScenes evenly spaced across the duration.
- imagePrompt and videoScenes prompts must be in English, vivid, safe-for-work.`;

    const user = `Create a song plan.
Prompt: ${String(prompt).slice(0, 800)}
Style: ${style}
Mood: ${mood}
Singer persona: ${singer}
Target duration: ${safeDuration} seconds
Language: ${safeLang}`;

    let plan = null;
    let aiError = null;
    try {
      const aiRes = await fetch('https://text.pollinations.ai/openai/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': 'curl/8.5.0' },
        body: JSON.stringify({
          model: 'openai-fast',
          messages: [
            { role: 'user', content: system + '\n\n' + user }
          ]
        }),
        signal: AbortSignal.timeout(25000)
      });
      const rawText = await aiRes.text();
      let aiData = null;
      try { aiData = JSON.parse(rawText); } catch { aiData = { raw: rawText }; }
      if (!aiRes.ok) {
        aiError = (aiData && (aiData.error?.message || aiData.error || aiData.raw)) || rawText.slice(0, 300);
      } else {
        const aiContent = aiData?.choices?.[0]?.message?.content || null;
        if (aiContent) {
          try { plan = JSON.parse(aiContent); } catch {
            const match = String(aiContent).match(/\{[\s\S]*\}/);
            if (match) { try { plan = JSON.parse(match[0]); } catch {} }
          }
        }
      }
    } catch (e) {
      aiError = e && e.message ? e.message : String(e);
    }

    const source = plan ? 'ai' : 'fallback';
    if (!plan) {
      // fallback plan when free AI is unavailable/rate-limited
      plan = buildFallbackPlan({ prompt, style, mood, singer, durationSec: safeDuration, language: safeLang });
    }

    plan = normalizePlan(plan, { prompt, style, mood, singer, durationSec: safeDuration, language });
    const payload = { ok: true, plan, source }; if (aiError) payload.warning = 'AI planner tạm không khả dụng, đã dùng kế hoạch mẫu: ' + String(aiError).slice(0, 180); return res.status(200).json(payload);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error', detail: String(err && err.message || err) });
  }
}

function buildFallbackPlan({ prompt, style, mood, singer, durationSec, language }) {
  const isVi = language === 'Vietnamese';
  return {
    title: prompt.split(/\s+/).slice(0, 5).join(' ') || 'New Song',
    genre: style,
    bpm: 96,
    key: 'A minor',
    mood,
    singer,
    structure: [
      { section: 'Intro', bars: 4, energy: 2, description: 'Atmospheric intro' },
      { section: 'Verse 1', bars: 8, energy: 3, description: 'Story begins' },
      { section: 'Chorus', bars: 8, energy: 5, description: 'Catchy hook' },
      { section: 'Verse 2', bars: 8, energy: 3, description: 'Story continues' },
      { section: 'Chorus', bars: 8, energy: 5, description: 'Hook returns' },
      { section: 'Outro', bars: 4, energy: 2, description: 'Fade out' }
    ],
    lyrics: isVi ? [
      { section: 'Verse 1', lines: ['Đêm nay anh nghe tim mình', 'Nhịp đập theo mơ ước xưa', 'Con đường ta đi còn dài', 'Ánh sao dẫn lối đưa ta'] },
      { section: 'Chorus', lines: ['Hát lên cho giấc mơ này', 'Bay cao cùng ngàn hy vọng', 'Dù bao gian khó phía trước', 'Ta vẫn sẽ không ngừng bước'] },
      { section: 'Verse 2', lines: ['Gió mang theo bao kỷ niệm', 'Những ngày mình chưa quên', 'Mỉm cười qua bao thử thách', 'Tin vào ngày mai sáng lên'] },
      { section: 'Chorus', lines: ['Hát lên cho giấc mơ này', 'Bay cao cùng ngàn hy vọng', 'Dù bao gian khó phía trước', 'Ta vẫn sẽ không ngừng bước'] }
    ] : [
      { section: 'Verse 1', lines: ['Tonight I hear my heartbeat', 'Following the dreams we made', 'The road ahead is open wide', 'Stars will light the way'] },
      { section: 'Chorus', lines: ['Sing it out, this dream is ours', 'Rising high with every hope', 'No matter what tomorrow brings', 'We will never lose our way'] },
      { section: 'Verse 2', lines: ['Memories ride the wind tonight', 'Moments we will not forget', 'Smiling through the hardest days', 'Believing in the dawn ahead'] },
      { section: 'Chorus', lines: ['Sing it out, this dream is ours', 'Rising high with every hope', 'No matter what tomorrow brings', 'We will never lose our way'] }
    ],
    hook: isVi ? 'Hát lên cho giấc mơ này' : 'Sing it out, this dream is ours',
    imagePrompt: `cinematic album cover art, ${style} music, ${mood} mood, dramatic lighting, ultra detailed, 4k`,
    videoScenes: [
      { time: 0, prompt: `cinematic opening scene, ${mood} atmosphere, ${style} music video, dramatic lighting`, caption: 'Intro' },
      { time: Math.floor(durationSec * 0.25), prompt: `emotional scene, ${mood} mood, artistic cinematic shot`, caption: 'Verse' },
      { time: Math.floor(durationSec * 0.5), prompt: `powerful chorus scene, vibrant energy, ${style} aesthetic, cinematic`, caption: 'Chorus' },
      { time: Math.floor(durationSec * 0.8), prompt: `beautiful closing scene, hopeful atmosphere, cinematic wide shot`, caption: 'Outro' }
    ]
  };
}

function normalizePlan(plan, ctx) {
  const out = { ...plan };
  out.title = String(out.title || ctx.prompt.split(/\s+/).slice(0,5).join(' ') || 'New Song').slice(0, 80);
  out.genre = String(out.genre || ctx.style || 'pop').slice(0, 40);
  out.bpm = clampNum(out.bpm, 70, 160, 100);
  out.key = String(out.key || 'A minor').slice(0, 30);
  out.mood = String(out.mood || ctx.mood || 'emotional').slice(0, 40);
  out.singer = String(out.singer || ctx.singer || 'Luna').slice(0, 40);
  out.structure = Array.isArray(out.structure) && out.structure.length ? out.structure.slice(0, 12).map(s => ({
    section: String(s.section || 'Section').slice(0, 40),
    bars: clampNum(s.bars, 2, 16, 8),
    energy: clampNum(s.energy, 1, 5, 3),
    description: String(s.description || '').slice(0, 140)
  })) : buildFallbackPlan({ ...ctx, language: ctx.language === 'en' ? 'English' : 'Vietnamese' }).structure;
  out.lyrics = Array.isArray(out.lyrics) ? out.lyrics.slice(0, 12).map(s => ({
    section: String(s.section || 'Section').slice(0, 40),
    lines: Array.isArray(s.lines) ? s.lines.slice(0, 8).map(l => String(l).slice(0, 120)) : []
  })) : [];
  out.hook = String(out.hook || out.title).slice(0, 120);
  out.imagePrompt = String(out.imagePrompt || `album cover, ${out.genre}, ${out.mood}, cinematic, 4k`).slice(0, 300);
  out.videoScenes = Array.isArray(out.videoScenes) && out.videoScenes.length ? out.videoScenes.slice(0, 8).map((s, i) => ({
    time: clampNum(s.time, 0, ctx.durationSec, Math.floor((ctx.durationSec / 4) * i)),
    prompt: String(s.prompt || out.imagePrompt).slice(0, 300),
    caption: String(s.caption || `Scene ${i+1}`).slice(0, 60)
  })) : buildFallbackPlan({ ...ctx, language: ctx.language === 'en' ? 'English' : 'Vietnamese' }).videoScenes;
  return out;
}

function clampNum(v, min, max, def) {
  const n = Number(v);
  if (!Number.isFinite(n)) return def;
  return Math.max(min, Math.min(max, Math.round(n)));
}
