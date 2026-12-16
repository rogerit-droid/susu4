# Suno Like Studio V2 — Vercel Edition

A free-first music and music-video workspace based on the original static project. The V2 keeps the original HTML/CSS/JavaScript UI, moves provider secrets to server-side Vercel Functions, adds provider health checks, asynchronous job polling, a browser-side MV composer, and Vietnamese/English/Chinese UI labels.

## Important: what is and is not free

- Vercel hosts the web app and lightweight API proxy. It does **not** run ACE-Step or Wan model weights.
- This project does not ship a free hosted inference endpoint. No stable, unlimited, high-quality free hosted endpoint can be promised.
- Music generation now includes a native **ACE-Step 1.5 REST adapter**. Set `ACESTEP_API_URL` to the full `https://.../v1/music/generate` endpoint. The adapter maps prompt/style/lyrics/duration to ACE-Step fields, polls the documented `/v1/jobs/{job_id}` route automatically, and resolves `/v1/audio` result paths. The public Hugging Face Space documentation describes this API, but public availability, queue capacity and usage limits can change; it is not an unlimited SLA. The app does not automatically fall back to paid APIs.
- Video generation is wired to a **Wan-compatible endpoint** using `WAN_API_URL`. It remains disabled until configured. No paid video provider is called automatically.
- The MV Composer is local browser processing: it combines a local audio file, user-provided images, title and optional lyrics. It does not create AI motion footage. It records WebM first and attempts MP4 H.264/AAC conversion through FFmpeg.wasm loaded from jsDelivr. If the browser, memory, CDN or codec prevents conversion, the WebM output remains available.
- MP3/WAV export from the AI provider is not transcoded by the app. The provider must return an audio URL in a supported format. The app's local MV export is video output.

## Deploy to Vercel

1. Extract this folder and push its contents to a GitHub repository.
2. In Vercel, import the repository.
3. Framework preset: **Other**. Build command: leave empty. Output directory: `.`.
4. Add Environment Variables only if you have a provider endpoint and have checked its terms and free quota:

| Variable | Purpose |
|---|---|
| `ACESTEP_API_URL` | HTTPS endpoint that accepts the music JSON contract below |
| `ACESTEP_API_KEY` | Optional server-side bearer token |
| `ACESTEP_STATUS_URL` | Optional HTTPS status endpoint for asynchronous music jobs |
| `WAN_API_URL` | HTTPS endpoint that accepts the video JSON contract below |
| `WAN_API_KEY` | Optional server-side bearer token |
| `WAN_STATUS_URL` | Optional HTTPS status endpoint for asynchronous video jobs |

5. Deploy. Visit `/api/health` to see which providers are configured.

Do not put provider keys in frontend code, `localStorage`, GitHub, or `.env` committed to the repository. `.env.example` contains placeholders only.

## Provider adapter contract

Music uses a built-in ACE-Step 1.5 adapter. Video remains provider-neutral because hosted video APIs have different request contracts and genuinely free public inference capacity is not guaranteed. Configure a compatible video endpoint only after checking its current free quota and terms.

### Music generation

`POST /api/music/generate` forwards the prompt payload to `ACESTEP_API_URL`:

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

The native ACE-Step endpoint accepts the fields documented by the upstream Space API and returns a `job_id`; the app polls `/v1/jobs/{job_id}` and reads `result.first_audio_path` / `result.audio_paths`. For other compatible wrappers, the endpoint may respond with an immediate media URL:

```json
{ "audio_url": "https://provider.example/result.mp3" }
```

or an asynchronous job identifier:

```json
{ "job_id": "job-123", "status": "queued" }
```

For async jobs, configure `ACESTEP_STATUS_URL`. The app polls it as `GET <ACESTEP_STATUS_URL>?job_id=job-123`. The response should include `{ "status": "processing" }` until complete, then `{ "status": "completed", "audio_url": "https://..." }` (or `url`).

### Video generation

`POST /api/video/generate` forwards prompt, style, aspect ratio, duration, motion and negative prompt to `WAN_API_URL`. The same immediate URL / async job contract applies, using `WAN_STATUS_URL`.

### Security notes

- Provider URLs are read only from server environment variables, not from browser input.
- Provider errors are shortened before being returned to the browser; raw provider payloads and stack traces are not exposed by the proxy.
- `/api/health` reports whether synchronous generation and asynchronous status polling are configured, without exposing endpoint URLs or secrets.
- Provider URLs must use HTTPS in production.
- The proxy has a 55-second upstream submission timeout. Long-running model jobs must return a job ID quickly and be polled through the status endpoint.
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

- A guaranteed free public ACE-Step/Wan inference endpoint (none is bundled).
- Direct adapters for a specific hosted provider's changing API schema.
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
