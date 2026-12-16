# Suno Like Studio V2 — Vercel Edition

A free-first music and music-video workspace based on the original static project. The V2 keeps the original HTML/CSS/JavaScript UI, moves provider secrets to server-side Vercel Functions, adds provider health checks, asynchronous job polling, a browser-side MV composer, and Vietnamese/English/Chinese UI labels.

## Important: what is and is not free

- Vercel hosts the web app and lightweight API proxy. It does **not** run ACE-Step or Wan model weights.
- This project does not ship a free hosted inference endpoint. No stable, unlimited, high-quality free hosted endpoint can be promised.
- Music generation uses a **private ACE-Step 1.5 Hugging Face Space** mirrored from the official Gradio Space at a pinned commit. The deployment helper in `hf-space-acestep/` creates it on ZeroGPU; Vercel connects through the Gradio Queue API. The user's HF read token stays server-side. Hugging Face ZeroGPU is quota-limited and availability is not guaranteed.
- Video generation is wired to a **Wan-compatible endpoint** using `WAN_API_URL`. It remains disabled until configured. No paid video provider is called automatically.
- The MV Composer is local browser processing: it combines a local audio file, user-provided images, title and optional lyrics. It does not create AI motion footage. It records WebM first and attempts MP4 H.264/AAC conversion through FFmpeg.wasm loaded from jsDelivr. If the browser, memory, CDN or codec prevents conversion, the WebM output remains available.
- MP3/WAV export from the AI provider is not transcoded by the app. The provider must return an audio URL in a supported format. The app's local MV export is video output.

## Deploy to Vercel

1. Push this branch to GitHub and let Vercel create a **Preview** deployment. Do not merge or deploy to Production during this test.
2. Create a **separate Supabase project for Preview**. Configure its Auth provider and deploy the same schema/RLS needed by this app. The app needs `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`; the service-role key is server-only. Do **not** copy Production Supabase keys into Preview.
3. Create the private ACE-Step Space with the Windows script below.
4. In Vercel → Project → Settings → Environment Variables, add the values in `.env.example` to **Preview only**, scoped to branch `codex/ace-step-gradio-adapter`. Keep Production environment variables unchanged.
5. Redeploy the Preview branch after saving the variables, then verify `/api/health`.

| Variable | Purpose |
|---|---|
| `ACESTEP_API_URL` | Root URL of your private Hugging Face Space, e.g. `https://<owner>-suno-like-studio-acestep.hf.space` |
| `HF_TOKEN` | Hugging Face **READ** token with access to the private Space; server-side only |
| `SUPABASE_URL` | Isolated Preview Supabase project URL |
| `SUPABASE_ANON_KEY` | Isolated Preview Supabase anon/publishable key |
| `SUPABASE_SERVICE_ROLE_KEY` | Isolated Preview Supabase service-role key; never put in browser code |
| `SUPABASE_STORAGE_BUCKET` | Private audio bucket; defaults to `suno-audio` |

Do not put provider keys in frontend code, `localStorage`, GitHub, or a committed `.env` file. `.env.example` contains placeholders only.

## Create a private ACE-Step 1.5 Space

The repository includes a Windows deployment helper in `hf-space-acestep/`. It **mirrors the official ACE-Music/Ace-Step-v1.5 Space** into a new private Space under your Hugging Face account. It does not reimplement the model or its ZeroGPU callbacks.

Prerequisites: Hugging Face account in good standing and eligible for personal ZeroGPU hosting, verified email/account, and Python 3.11+. The Hugging Face Free tier currently includes a small daily ZeroGPU allowance (published quota: 5 GPU minutes/day); a quota does not guarantee a queue slot or successful generation. Do not subscribe, purchase credits, or switch the Space to paid hardware for this test. See [ZeroGPU documentation](https://huggingface.co/docs/hub/spaces-zerogpu) for current eligibility and quota details.

From the repository root in PowerShell:

```powershell
python -m pip install --upgrade huggingface_hub
hf auth login
hf auth whoami
.\hf-space-acestep\deploy-space.ps1
```

The script:
- reads your locally stored Hugging Face login; it never asks you to paste a token into chat or commit one;
- gets the full current source commit SHA of the official ACE-Step Space and downloads that exact revision;
- creates `<your-hf-username>/suno-like-studio-acestep` as a **private Gradio Space** with `zero-a10g` hardware;
- stops if the target Space already exists but is public, or if ZeroGPU cannot be granted; it does not silently select paid GPU hardware;
- uploads the official app/source and records its pinned source revision in `SPACE_SOURCE_REVISION.txt`.

It does not upload model weights. The official app downloads the configured model when it starts. Wait until your private Space shows **Running** before setting `ACESTEP_API_URL` in Vercel Preview.

After deployment, create a Hugging Face token with **READ** permission for your private Space. Add it as `HF_TOKEN` in Vercel Preview. Never put it in frontend code, browser storage or Git.

## ACE-Step 1.5 Gradio Queue adapter

The app does not POST the browser prompt to a generic `/generate` REST endpoint. The server discovers the private Space's Gradio schema at `/gradio_api/info`, submits one queued task to `/gradio_api/call/{api_name}`, and polls its Server-Sent Events stream. The token is attached only by server functions.

Set `ACESTEP_API_URL` to the Space root URL. Do not append `/generate`, `/v1/music/generate`, or a Gradio API path.

When generation completes, the adapter retrieves the audio from the same Space host, validates that the output is an MP3, and stores it in the private Preview Supabase Storage bucket under the authenticated user's path. It returns a seven-day signed download URL. Non-MP3 output is rejected, not renamed.

The Preview Supabase project is intentionally separate from Production. The adapter may create a **private** `suno-audio` Storage bucket in that Preview project when it is first needed; it will not touch the Production bucket when Preview is configured correctly.

### First Vietnamese music test

1. Open the Vercel Preview and sign in with a Preview Supabase test account.
2. Enter a short Vietnamese prompt, for example `Vietnamese acoustic ballad, warm piano, gentle female lead vocal`.
3. Put a few Vietnamese lyric lines in the separate Lyrics field. Choose a short generation duration first (about 20–30 seconds).
4. Click **Tạo nhạc** and let the same queued job be polled. Do not click again while the first job is processing.
5. Confirm the track becomes playable, listen to it, check the duration/file metadata and use **Tải xuống**.
6. Inspect browser Network requests: the Hugging Face token must not appear in any browser request or response.

A successful Space build and a green unit-test run do not prove that the real model can generate a Vietnamese MP3. The end-to-end generation test remains a separate acceptance step.
### Video generation

`POST /api/video/generate` forwards prompt, style, aspect ratio, duration, motion and negative prompt to `WAN_API_URL`. The same immediate URL / async job contract applies, using `WAN_STATUS_URL`.

### Security notes

- Provider URLs are read only from server environment variables, not from browser input.
- Provider errors are shortened before being returned to the browser; raw provider payloads and stack traces are not exposed by the proxy.
- `/api/health` checks the configured private Space root and authenticated Gradio endpoint without exposing endpoint URLs or secrets.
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

- An already-created private Space in your Hugging Face account (the deployment helper creates it after you run the script locally).
- An unlimited free ACE-Step GPU service or guaranteed inference queue.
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

