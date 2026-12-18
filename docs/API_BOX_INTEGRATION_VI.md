# API.box (Suno V6/V6_MINI) integration

This repo now supports real Suno-style music generation via **API.box** when configured.

## What was fixed / added
- **/api/plan**: Pollinations planner no longer hard-fails. On upstream rate-limit/error it returns `200` with a local fallback plan + `warning` (so "AI viết lời & tạo cover" still works).
- **Music provider**: `api/music/generate.js` uses API.box when `API_BOX_API_KEY` is set (server-side). Falls back to ACE-Step Gradio when not set.
- **Models**: UI exposes `v6-mini` (V6_MINI), `V6`, `V6_WILD` and sends `model` to `/api/music/generate`.
- **Error surfacing**: provider error extraction returns real messages (no more "không cung cấp nội dung lỗi" when upstream gives a message).

## Why you saw the ACE-Step error
The error:
> "ACE-Step Gradio báo tác vụ thất bại nhưng không cung cấp nội dung lỗi. Kiểm tra log Space và cấu hình model."

comes from `api/_lib/gradio.js` when the Gradio Space returns an error event with no message (or a null/failed result). In your deployment this was triggered because:
- `ACESTEP_API_URL` pointed to a placeholder/non-working endpoint (or the Space failed to run the model/queue), and the Space returned an error with empty payload.
- Health can still show the Space is reachable while an actual generation fails (quota/model/runtime).

## Enable real v6-mini (recommended)
Set these Vercel (or local) environment variables (server-side only):
- `API_BOX_API_KEY` = your API.box key (Bearer). Get it at https://api.box/api-key
- (optional) `PUBLIC_APP_URL` = https://<your-domain> (used to build callback URL)

Then redeploy. Health will report `musicProvider: "apibox"` and `music: "apibox-ready"`.

Notes:
- API.box is a paid/credit service (it offers trial credits). The key must NOT be exposed to the browser.
- The adapter posts to `https://apibox.erweima.ai/api/v1/generate` with `model: V6_MINI|V6|V6_WILD` and polls `/api/v1/generate/record-info`.
- Credits wallet (optional): if Supabase credit RPCs/migrations are installed, generation reserves/settles credits; if not installed, generation still works and logs a warning.

## ACE-Step fallback
If `API_BOX_API_KEY` is NOT set, the app uses the ACE-Step Gradio adapter:
- `ACESTEP_API_URL` = https://<owner>-<space>.hf.space (root)
- `HF_TOKEN` = Hugging Face token with access to the Space

The public ACE-Step Space must expose a real generation endpoint and return an audio file; otherwise Gradio may error with null content.

## Quick local checks
- `node --check api/music/generate.js api/_lib/apibox.js api/plan.js`
- `curl http://localhost:3000/api/health`
