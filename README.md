# Suno Like Studio V2 — Vercel Edition

A free-first music and music-video workspace based on the original static project. The V2 keeps the original HTML/CSS/JavaScript UI, moves provider secrets to server-side Vercel Functions, adds provider health checks, asynchronous job polling, a browser-side MV composer, and Vietnamese/English/Chinese UI labels.

## Important: what is and is not free

- Vercel hosts the web app and lightweight API proxy. It does **not** run ACE-Step or Wan model weights.
- The app includes a deployable **private ACE-Step 1.5 Gradio Space** scaffold under `hf-space-acestep/`. It vendors the official ACE-Step source at a pinned commit, uses ZeroGPU, disables the optional 5Hz LM for the first low-quota test, generates MP3, and measures the actual audio duration. The Space is not created automatically in your account; deploy it with the Windows script after Hugging Face CLI login. The app uses its private Gradio queue API with a server-side READ token. A model's MIT license is separate from third-party public demo Space terms; this scaffold runs the model in your own private Space.
- Video generation is wired to a **Wan-compatible endpoint** using `WAN_API_URL`. It remains disabled until configured. No paid video provider is called automatically.
- The MV Composer is local browser processing: it builds an ordered scene timeline from user-provided images and AI video clips, supports per-scene durations and reordering, overlays SRT/WebVTT timed captions (or fallback lyric lines), then records WebM and attempts MP4 H.264/AAC conversion through FFmpeg.wasm. Source video audio is muted; the selected music file is the output soundtrack. If MP4 conversion is unavailable, WebM remains available. Long 1080p songs are memory-intensive.
- MP3/WAV export from the AI provider is not transcoded by the app. The provider must return an audio URL in a supported format. The app's local MV export is video output.

## Deploy to Vercel

1. Extract this folder and push its contents to a GitHub repository.
2. In Vercel, import the repository.
3. Framework preset: **Other**. Build command: leave empty. Output directory: `.`.
4. Add the ACE-Step variables to the **Preview** environment only. Keep Production variables unchanged until Preview acceptance:

| Variable | Purpose |
|---|---|
| `ACESTEP_API_URL` | Private Hugging Face Space URL, e.g. `https://<user>-suno-like-studio-acestep.hf.space` |
| `ACESTEP_API_PROTOCOL` | Set to `gradio` for this private Space |
| `HF_TOKEN` | Hugging Face READ token for the private Space; Preview server-side only |
| `ACESTEP_API_KEY` | Optional alternative server-side bearer token for a compatible REST adapter |
| `ACESTEP_STATUS_URL` | Optional status URL for legacy REST adapters; not needed for the Gradio Space |
| `WAN_API_URL` | HTTPS endpoint that accepts the video JSON contract below |
| `WAN_API_KEY` | Optional server-side video bearer token |
| `WAN_STATUS_URL` | Optional HTTPS status endpoint for asynchronous video jobs |

5. Create a Preview deployment. Visit `/api/health` to confirm `spaceReachable: true`. Do not add the Space token to Production during this test.

Do not put provider keys in frontend code, `localStorage`, GitHub, or `.env` committed to the repository. `.env.example` contains placeholders only.

## Private ACE-Step Space

The repository includes a deployable Space scaffold in `hf-space-acestep/`. It runs the official ACE-Step 1.5 source pinned to commit `2e59c9d00d62c86ddb3d3b779203a20663f001f7`, on Gradio ZeroGPU. The Space is created **private** and requests `zero-a10g`; the deployment script never falls back to paid hardware.

### Deploy the Space from Windows

Prerequisites: Python 3.11 or later, Git, and a Hugging Face account eligible to create a private ZeroGPU Space.

1. Download this development branch or clone it:
   ```powershell
   git clone -b codex/phase3-account-sepay-hardening https://github.com/rogerit-droid/susu4.git
   cd susu4
   ```
2. Install the Hugging Face CLI and sign in:
   ```powershell
   python -m pip install --upgrade huggingface_hub
   hf auth login
   hf auth whoami
   ```
3. Create the private Space and request ZeroGPU:
   ```powershell
   .\hf-space-acestep\deploy-space.ps1
   ```
4. Wait until the Space build finishes and the Space shows **Running**. If ZeroGPU access is not available, the script stops; it does not buy or select paid GPU hardware.
5. Create a Hugging Face token with **READ** access to this private Space. Do not paste the token into chat or commit it to Git.

The Space uses the Turbo DiT model, no 5Hz LM, 8 inference steps, a single queue worker, MP3 output and a first-test duration range of 10–180 seconds. ZeroGPU uses shared daily GPU quotas: current Hugging Face documentation lists 2 minutes/day anonymous, 5 minutes/day Free, 40 minutes/day PRO and automatic prepaid-credit billing for eligible paid tiers after included quota. The app does not attach a paid-tier token by default. A quota is not a guarantee of a free generation or queue slot. See the [Hugging Face ZeroGPU quota documentation](https://huggingface.co/docs/hub/spaces-zerogpu) for the current quota and billing rules.

### Connect Vercel Preview

In Vercel → Project → Settings → Environment Variables, set these values for **Preview only**:

- `ACESTEP_API_URL`: the Space URL printed by the deployment script.
- `ACESTEP_API_PROTOCOL`: `gradio`.
- `HF_TOKEN`: the Hugging Face READ token for that private Space.

Redeploy a Preview build after saving the variables. Do not add these values to Production during this validation.

The gateway calls `POST /gradio_api/call/generate`, receives an `event_id`, polls the Server-Sent Events result route and signs the returned MP3 URL for same-origin playback/download. Private Spaces require a READ token; it is sent in the `X-HF-Authorization` header from the server and is never included in browser requests. See the [Spaces API guide](https://huggingface.co/docs/hub/spaces-api-endpoints) and [Spaces agent authentication guide](https://huggingface.co/docs/hub/spaces-agents) for private Space access and token-header requirements.

### First Vietnamese music test

1. Open the Preview URL and sign in to Suno Like Studio.
2. In the music form, use a short Vietnamese test first: about 20–30 seconds, a brief caption, and lyrics in Vietnamese.
3. Select the desired vocal type. The gateway adds the selected vocal type to the ACE-Step caption.
4. Click **Tạo nhạc**. The app submits one Gradio job and polls the same signed event ID; it does not submit a duplicate job when polling times out.
5. Confirm the result has an MP3 player, play it, inspect the actual-duration metadata and use **Tải xuống**.
6. Check browser Network requests to confirm no Hugging Face token appears in any browser-side request. The signed MP3 URL expires after 24 hours.

ACE-Step limits caption to under 512 characters and lyrics to under 4096 characters. If the Studio has a long prompt over 500 characters and the separate lyrics field is empty, the adapter routes that long prompt text to the lyrics field rather than truncating it.

### License and deployment separation

The model repository identifies the ACE-Step 1.5 model and code under MIT terms. The hosted public community demo Space is a separate service with its own terms; this setup does not call that public Space. Review model, dependency and Hugging Face platform terms for your intended commercial deployment before opening a public generation service.

### Music generation

`POST /api/music/generate` forwards the prompt payload to the configured private Gradio Space when `ACESTEP_API_PROTOCOL=gradio` (the default Preview mode), or to a compatible REST endpoint if explicitly configured:

```json
{
  "prompt": "Vietnamese cinematic pop ballad, warm female vocal",
  "title": "Rainy Night",
  "lyrics": "[Verse 1]...",
  "style": "pop, ballad",
  "duration": 180,
  "vocal": "female",
  "tempo": 3,
  "instrumental": false
}
```

The private Space uses Gradio's queue API: it returns an `event_id`, and the gateway polls the matching SSE endpoint until the job completes. The response contains an MP3 file plus actual-duration metadata. Legacy REST adapters may still respond with an immediate media URL:

```json
{ "audio_url": "https://provider.example/result.mp3" }
```

or an asynchronous job identifier:

```json
{ "job_id": "job-123", "status": "queued" }
```

For legacy REST async jobs, configure `ACESTEP_STATUS_URL`. The private Gradio Space does not use this variable.

### Video generation

`POST /api/video/generate` forwards prompt, style, aspect ratio, duration, motion and negative prompt to `WAN_API_URL`. The same immediate URL / async job contract applies, using `WAN_STATUS_URL`.

### Security notes

- Provider URLs are read only from server environment variables, not from browser input.
- Provider errors are shortened before being returned to the browser; raw provider payloads and stack traces are not exposed by the proxy.
- `/api/health` reports whether synchronous generation and asynchronous status polling are configured, without exposing endpoint URLs or secrets.
- Provider URLs must use HTTPS in production.
- The Gradio submit call has a short upstream timeout; generation continues in the Space after it returns an event ID. The status poll can hold a Vercel invocation up to 50 seconds; `vercel.json` sets API function max duration to 60 seconds. The browser polls the same event ID if a status request times out.
- These endpoints are not an authenticated public multi-user service. Before opening public generation to strangers, add authentication, per-user quotas, abuse protection, and persistent job ownership.

## Run locally

The app contains Vercel serverless functions. `python -m http.server` can preview static UI only; API generation endpoints will not work under Python's static server. For a full local Vercel-compatible test, install the Vercel CLI and run `vercel dev` from this directory. Node.js 20+ is recommended.

```bash
npm run check
vercel dev
```

## Browser MV Composer

1. Open **MV Editor**.
2. Select a local MP3/WAV file and one or more images.
3. Choose 16:9 YouTube, 9:16 Shorts or 1:1, and 1080p/720p.
4. Optionally enter a title and lyrics.
5. Click **Tạo MV**. Keep the tab open while it renders.
6. Download MP4 if FFmpeg.wasm succeeds; otherwise download the WebM fallback.

Rendering a long 1080p song is memory-intensive. For a multi-minute video, use a modern desktop browser and close other heavy tabs. The app does not upload local audio or images during local composition.

## Current V2 implementation scope

Implemented in this package:

- Original music/video prompt UI and local metadata library retained.
- Vercel Functions for `/api/health`, `/api/music/generate`, `/api/video/generate`, and `/api/jobs/status`.
- Server-only provider secrets; old browser-stored API keys are no longer read.
- No synthetic demo audio/video is generated when a real provider is missing.
- Async provider job polling.
- Local image + audio MV composition, WebM recording and best-effort MP4 conversion.
- Basic UI language switching for Vietnamese, English and Simplified Chinese.
- Deployment headers and `.gitignore`.

Not yet implemented / requires further integration:

- A completed Hugging Face Space deployment in the user's account and a tested Vercel Preview connection (the scaffold and adapter are included; account deployment is a separate step).
- A guaranteed unlimited free inference endpoint or GPU quota.
- Persistent Supabase database, user accounts, cloud media storage and job queue.
- AI songwriter integration, licensed voice identity library, voice cloning, scene generation and automatic YouTube upload.
- Full UI translation coverage and production-grade multi-user authorization.

These are intentionally not represented as finished features. The app reports missing provider configuration instead of fabricating successful AI output or silently incurring costs.


### Nhập nội dung nhạc dài
- Prompt mô tả bài hát, lời bài hát (lyrics) và trường phong cách/style không đặt giới hạn ký tự ở giao diện.
- Bộ đếm chỉ hiển thị số ký tự hiện tại, không phải giới hạn.
- Backend chấp nhận request body tối đa 4 MB để bảo vệ dịch vụ; đây là giới hạn kỹ thuật của request, không phải giới hạn số từ trong từng trường.


### Thời lượng nhạc và video
- Trường thời lượng nhạc và video đã chuyển sang nhập số giây tự do, không còn danh sách lựa chọn cố định hoặc giới hạn tối đa ở giao diện.
- Giá trị được gửi tới provider dưới dạng `duration` (giây); giá trị nhập được chuẩn hóa thành số nguyên dương.
- Việc bỏ giới hạn giao diện không có nghĩa model/provider có thể tạo nội dung dài vô hạn. Mỗi model có giới hạn độ dài, độ dài clip, quota, timeout và giới hạn tác vụ riêng. Video dài có thể cần chia thành nhiều clip rồi ghép trong MV Composer.
- Không cấu hình hoặc gọi dịch vụ trả phí tự động. Nếu provider miễn phí không hỗ trợ thời lượng yêu cầu, ứng dụng cần hiển thị lỗi từ provider thay vì giả lập kết quả.
