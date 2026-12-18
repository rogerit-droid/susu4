# Hybrid free tier (self-host ACE-Step + Suno API.box)

## Ý tưởng

- `ACE_STEP` (mặc định): model open-source tự host, không tốn API.box credits. Giới hạn fair-use theo tháng.
- `V6_MINI` / `V6` / `V6_WILD`: Suno thật qua API.box, trừ credits hoặc yêu cầu gói Premium.

Không có cơ chế hợp pháp để xin credit API.box miễn phí vĩnh viễn. Free tier chỉ bền vững khi bạn tự chạy hạ tầng inference hoặc tài trợ chi phí đó.

## Biến môi trường Vercel (server-side)

| Biến | Bắt buộc | Mô tả |
| --- | --- | --- |
| `FREE_MUSIC_API_URL` | Có | URL gốc HTTPS của server ACE-Step REST, ví dụ `https://ace-step-cua-ban.onrender.com` hoặc `https://owner-space.hf.space`. Không có path. |
| `FREE_MUSIC_API_TOKEN` | Không | Bearer token nếu server tự host cần auth. Không gửi cho hostaudio khác host này. |
| `FREE_MUSIC_MODEL` | Không | Tên model truyền vào payload nếu server hỗ trợ nhiều model. |
| `FREE_MONTHLY_QUOTA` | Không | Số bài miễn phí mỗi user mỗi tháng, mặc định `10`. |
| `FREE_MAX_DURATION_SEC` | Không | Tối đa giây cho free tier, mặc định `120`. |
| `API_BOX_API_KEY` | Không | Suno V6/V6_MINI. Giữ nguyên dưới dạng Secret. |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Không | Cần cho quota. Nếu chưa có RPC, hệ thống log warning và vẫn cho tạo nhạc. |

`ACESTEP_API_URL` vẫn dùng cho fallback Gradio cũ khi không có API.box.

## Hợp đồng endpoint tự host

`api/_lib/acestep-rest.js` gọi:

- `POST {FREE_MUSIC_API_URL}/v1/music/generate`
  - Body: `{ caption, lyrics, thinking, vocal_language, audio_format: 'mp3', audio_duration, batch_size, inference_steps, use_random_seed, model?, bpm? }`
  - Trả: `{ job_id }` hoặc `{ task_id }` / `{ id }`.
- `GET {FREE_MUSIC_API_URL}/v1/jobs/{job_id}`
  - Trả: `{ status: 'queued'|'processing'|'failed'|'succeeded', result: { first_audio_path | audio_paths[0] | audio_url }, error? }`.

Audio path phải là HTTPS và có đuôi `.mp3/.wav/.flac` hoặc nằm ở `/v1/audio`. File tải về được kiểm tra magic bytes và **bắt buộc là MP3** trước khi lưu vào Supabase Storage bucket `suno-audio`. Nếu provider trả WAV, hãy convert sang MP3 ở server tự host.

## Scaffold HF Space thử nghiệm

Thư mục `free-tier/ace-step-space/` chứa sẵn Docker Space bọc ACE-Step thành đúng hợp đồng trên:

- `server.py`: queue concurrency 1, lazy-load model, cache theo hash prompt, convert WAV → MP3 bằng `ffmpeg`, auth Bearer tùy chọn.
- `Dockerfile`: CUDA 12.6 + ACE-Step từ `ACE-Music/ACE-Step` + FastAPI.
- `README.md`: frontmatter Docker SDK (`app_port: 7860`) và lỗi `hf` để tạo/upload Space.

Lưu ý: cần GPU (ví dụ `t4-small`); CPU miễn phí và ZeroGPU không phù hợp với FastAPI/Docker bridge này. Hãy pause Space sau khi test để tránh chi phí. Không gõ token vào lịch sử shell: dùng `hf spaces secrets add ... -s FREE_MUSIC_API_TOKEN` sau khi export biến môi trường.

## Supabase migration

Chạy `supabase/migrations/20261218000000_free_generation_quota.sql` trong SQL editor của Supabase (Production và Preview nếu cần test). Migration tạo bảng `free_generation_usage` và RPC `consume_free_generation(user_id, limit)`. Nếu chưa chạy migration, API vẫn chạy nhưng không áp quota.

## Chống lạm dụng

- Quota tính theo `user.id`, chu kỳ tháng.
- Giới hạn duration free, concurrency nên đặt 1–2 trên server tự host.
- Nên cache theo hash của prompt/style/vocal và rate-limit ở reverse proxy nếu có traffic lớn.

## Sau khi cấu hình

1. Set env ở trên trong Vercel.
2. Deploy lại.
3. `GET /api/health` phải có `freeMusicConfigured: true`, `musicProvider` là `acestep-rest` khi không có API.box (hoặc `apibox` khi có key).
4. Đăng nhập web, chọn **ACE-Step (Miễn phí, tự host)**, tạo thử một bài.
5. Chọn `v6-mini` để test luồng Suno có credits.
