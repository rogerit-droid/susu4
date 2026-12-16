# Suno Like Studio V2 — Vercel Edition

A free-first music and music-video workspace based on the original static project. The V2 keeps the original HTML/CSS/JavaScript UI, moves provider secrets to server-side Vercel Functions, adds provider health checks, asynchronous job polling, a browser-side MV composer, and Vietnamese/English/Chinese UI labels.

## Important: what is and is not free

- Vercel hosts the web app and lightweight API proxy. It does **not** run ACE-Step or Wan model weights.
- This project does not ship a free hosted inference endpoint. No stable, unlimited, high-quality free hosted endpoint can be promised.
- Music generation uses the ACE-Step 1.5 Hugging Face Space through its Gradio Queue API. Set `ACESTEP_API_URL` to the Space root URL and keep `HF_TOKEN` server-side in Vercel. The public ZeroGPU Space remains subject to Hugging Face quota and availability.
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
| `ACESTEP_API_URL` | HTTPS base URL of the ACE-Step Hugging Face Space (no `/generate` suffix) |
| `HF_TOKEN` | Hugging Face token, server-side only; never expose it in browser code |
| `SUPABASE_URL` | Existing Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Existing server-only Supabase service role key |
| `SUPABASE_STORAGE_BUCKET` | Optional private audio bucket; defaults to `suno-audio` |
| `WAN_API_URL` | HTTPS endpoint that accepts the video JSON contract below |
| `WAN_API_KEY` | Optional server-side bearer token |
| `WAN_STATUS_URL` | Optional HTTPS status endpoint for asynchronous video jobs |

5. Deploy. Visit `/api/health` to see which providers are configured.

Do not put provider keys in frontend code, `localStorage`, GitHub, or `.env` committed to the repository. `.env.example` contains placeholders only.

## ACE-Step 1.5 Gradio Queue adapter

The app does not POST the browser prompt to a generic `/generate` REST endpoint. The server discovers the running Space's Gradio API schema at `/gradio_api/info`, submits a queued task to `/gradio_api/call/{api_name}`, and polls its Server-Sent Events stream. The Hugging Face token is used only by Vercel server functions.

Set `ACESTEP_API_URL` to the Space root, for example:

```text
https://ace-music-ace-step-v1-5.hf.space
```

Do not append `/generate`, `/v1/music/generate`, or a Gradio API path to this environment variable. The adapter discovers the public generation endpoint and maps prompt, lyrics, duration, model, and supported options from the Gradio schema. If the Space schema does not expose a compatible endpoint, the request fails with an actionable diagnostic instead of silently reporting success.

When generation completes, the adapter retrieves the audio from the same Space host, validates the MP3 signature, stores it in a private Supabase Storage bucket under the authenticated user's path, and returns a seven-day signed download URL. Non-MP3 output is rejected; it is never renamed to `.mp3` without transcoding.

The public Hugging Face ZeroGPU Space is quota-limited and may sleep or reject requests. `HF_TOKEN` authenticates the server-side request but does not guarantee unlimited GPU capacity. The adapter's live endpoint schema, quota availability, and end-to-end MP3 upload/download must be tested before Production acceptance.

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

### Tính năng AI miễn phí bổ sung (Pollinations)

Thêm hai serverless function dùng [Pollinations AI](https://pollinations.ai) (không cần API key):

- `POST /api/plan` — nhận `{ prompt, style?, mood?, language? }` và trả về kế hoạch bài hát: `title`, `genre`, `bpm`, `key`, `mood`, `singer`, `structure`, `lyrics`, `hook`, `imagePrompt`, `videoScenes`.
- `GET /api/cover?prompt=...&width=...&height=...` — proxy ảnh từ Pollinations Image, trả về image/jpeg.

Cách dùng trong UI:

- Tab “Tạo nhạc”: sau khi nhập prompt, bấm **“Tạo kế hoạch & cover”**. App gọi `/api/plan`, điền tên bài, thể loại, viết lời vào textarea lyrics (chuyển sang chế độ “Tùy chỉnh lời”) và hiển thị ảnh cover.
- Tab “Tạo video”: sau khi nhập prompt video, bấm **“Tạo scene từ prompt”**. App gọi `/api/plan` và sinh ảnh cho từng scene (`videoScenes`) từ `/api/cover`, hiển thị dạng lưới ảnh.

Giới hạn: Pollinations free có giới hạn số lần gọi; chất lượng lyrics/ảnh phụ thuộc service. Các tính năng tạo nhạc/video thực chất (vocal AI chất lượng cao, MP3/MP4 xuất) vẫn cần provider cấu hình qua biến môi trường như tài liệu trên.

