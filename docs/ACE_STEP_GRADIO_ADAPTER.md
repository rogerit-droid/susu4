# ACE-Step Gradio adapter

`ACESTEP_API_URL` là URL gốc của Hugging Face Space (không thêm `/generate`). Adapter khám phá endpoint công khai qua `/gradio_api/info`, gửi tác vụ qua `/gradio_api/call/{api_name}` và đọc kết quả SSE qua event ID.

Vercel Production variables cần có: `ACESTEP_API_URL=https://ace-music-ace-step-v1-5.hf.space`, `HF_TOKEN`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`. `SUPABASE_STORAGE_BUCKET` tùy chọn, mặc định `suno-audio`.

Bucket được tạo private khi cần. File được kiểm tra chữ ký MP3, giới hạn 100 MB, lưu theo user/job và trả signed URL 7 ngày. Không đưa HF_TOKEN ra trình duyệt.

Lưu ý: cần kiểm tra schema Gradio đang chạy trên Space và thực hiện tạo MP3 thực tế trước khi bật Production. Space ZeroGPU vẫn có quota/chính sách riêng.

The current Space schema is not retrievable in this integration session, so endpoint name, exact argument mapping, output file format, and live ZeroGPU execution remain unverified. If ACE-Step returns WAV rather than MP3, this branch deliberately fails MP3 validation instead of renaming WAV data to `.mp3`; a real transcoding stage must be added before acceptance.
