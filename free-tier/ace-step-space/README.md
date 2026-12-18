---
title: susu4 ACE-Step Free
emoji: "🎵"
colorFrom: purple
colorTo: pink
sdk: docker
app_port: 7860
pinned: false
short_description: "Self-hosted ACE-Step REST provider for susu4 free tier"
---

# ACE-Step REST bridge cho susu4

Docker Space này bọc [ACE-Step](https://github.com/ACE-Music/ACE-Step) bằng API đúng hợp đồng của `api/_lib/acestep-rest.js`:

- `POST /v1/music/generate` → `{ job_id, status }`
- `GET /v1/jobs/{job_id}` → `{ status, result: { first_audio_path } }`
- `GET /v1/audio?path=...` → MP3
- `GET /health` → trạng thái queue/model (không cần token)

## ⚠️ Phần cứng

ACE-Step cần GPU. CPU miễn phí của Spaces **không chạy được**. Đây là scaffold thử nghiệm; hãy chọn flavor GPU (ví dụ `t4-small`) và **pause Space khi không test** để tránh phát sinh chi phí. ZeroGPU không dùng được vì bridge này là FastAPI/Docker chứ không phải Gradio `@spaces.GPU`.

## Tạo Space bằng `hf`

```bash
# 1) Đăng nhập nếu chưa có
hf auth login

# 2) Tạo Space riêng, GPU T4, Docker SDK
hf repos create <YOUR_USER>/susu4-ace-step-free \
  --type space --sdk docker --private \
  --flavor t4-small --sleep-time 300

# 3) Upload scaffold này lên Space
hf upload <YOUR_USER>/susu4-ace-step-free ./free-tier/ace-step-space \
  --type space --commit-message "Add ACE-Step REST bridge"

# 4) Đặt token (phải trùng với FREE_MUSIC_API_TOKEN trong Vercel)
#    Không gõ token trực tiếp vào lệnh; để trong biến môi trường.
hf spaces secrets add <YOUR_USER>/susu4-ace-step-free -s FREE_MUSIC_API_TOKEN

# 5) Theo dõi build/run
hf spaces logs --build -f <YOUR_USER>/susu4-ace-step-free
hf spaces logs -f <YOUR_USER>/susu4-ace-step-free
```

Sau khi Space chạy, URL là `https://<YOUR_USER>-susu4-ace-step-free.hf.space`. Set URL đó làm `FREE_MUSIC_API_URL` trong Vercel (Production/Preview), rồi deploy lại.

## Biến môi trường Space

| Biến | Mặc định | Ghi chú |
| --- | --- | --- |
| `FREE_MUSIC_API_TOKEN` | rỗng | Nếu set, mọi endpoint trừ `/health` cần `Authorization: Bearer <token>`. |
| `ACE_CHECKPOINT_DIR` | `/app/checkpoints` | Nơi tải weights. Có thể mount volume để giữ cache giữa các restart. |
| `ACE_OUTPUT_DIR` | `/app/outputs` | File MP3 tạm/cache. Tự động giữ tối đa `ACE_MAX_CACHE_FILES`. |
| `ACE_MAX_CACHE_FILES` | `50` | Số MP3 cache tối đa. |
| `ACE_BF16` | `1` | Tắt bằng `0` nếu GPU không hỗ trợ bf16. |
| `ACE_TORCH_COMPILE` | `0` | Bật `1` nếu muốn thử compile (khởi động lâu hơn). |
| `ACE_CPU_OFFLOAD` | `0` | Bật `1` nếu VRAM thấp. |
| `ACE_OVERLAPPED_DECODE` | `0` | Bật `1` để decode nhanh hơn với bài >48s. |
| `ACE_STEP_REF` (build arg) | `main` | Tag/commit của repo ACE-Step. |

## Hành vi

- Model được tải **lazy** ở worker đầu tiên. `POST` trả `202` ngay cả khi đang tải weights; poll `/v1/jobs/{id}` để biết tiến triển.
- Queue concurrency = 1 để tránh OOM trên GPU nhỏ.
- Cache theo hash của prompt/lyrics/duration/steps; prompt lặp lại trả lại MP3 cũ, tiết kiệm GPU.
- Output WAV của ACE-Step được convert sang MP3 bằng `ffmpeg` vì Vercel chỉ lưu MP3 vào Supabase Storage.
- Job/store nằm trong RAM; restart Space sẽ mất job đang chờ. Đây là scaffold thử nghiệm, không phải hàng đợi production.

## Kiểm tra nhanh

```bash
curl https://<YOUR_USER>-susu4-ace-step-free.hf.space/health
curl -X POST https://<YOUR_USER>-susu4-ace-step-free.hf.space/v1/music/generate \
  -H 'Content-Type: application/json' \
  -H 'Authorization: Bearer <TOKEN>' \
  -d '{"caption":"lofi chill Vietnamese piano","lyrics":"","audio_duration":30,"inference_steps":8}'
```
