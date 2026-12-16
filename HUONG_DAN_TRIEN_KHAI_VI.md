# Suno Like Studio V2 — Hướng dẫn triển khai Vercel

## 1. Chuẩn bị

- Tài khoản GitHub.
- Tài khoản Vercel.
- Node.js 20+ nếu muốn kiểm tra mã nguồn trên máy.
- Chưa cần GPU và chưa cần nhập API Key nếu chỉ muốn publish giao diện.

## 2. Kiểm tra mã nguồn

Mở terminal tại thư mục project:

```bash
npm run check
```

Lệnh này kiểm tra cú pháp JavaScript của frontend và các Vercel Functions.

## 3. Đưa lên GitHub và Vercel

1. Giải nén `suno-like-studio-v2-vercel.zip`.
2. Tạo repository GitHub mới và upload toàn bộ nội dung bên trong thư mục `suno-like-studio`.
3. Vào Vercel → Add New → Project → Import Git Repository.
4. Framework Preset chọn `Other`.
5. Build Command để trống; Output Directory nhập `.`.
6. Nhấn Deploy.
7. Mở `https://TEN-MIEN.vercel.app/api/health`. Kết quả mong muốn: `ok: true`, `musicConfigured: false`, `videoConfigured: false` nếu chưa cài provider.

## 4. Bật AI nhạc/video mà không để lộ API Key

Trong Vercel → Project → Settings → Environment Variables, chỉ thêm endpoint mà bạn có quyền sử dụng:

| Biến | Ý nghĩa |
|---|---|
| `ACESTEP_API_URL` | Endpoint adapter tương thích ACE-Step |
| `ACESTEP_API_KEY` | Khóa bí mật phía máy chủ (nếu endpoint yêu cầu) |
| `ACESTEP_STATUS_URL` | Endpoint kiểm tra job nhạc bất đồng bộ |
| `WAN_API_URL` | Endpoint adapter tương thích Wan |
| `WAN_API_KEY` | Khóa bí mật phía máy chủ (nếu endpoint yêu cầu) |
| `WAN_STATUS_URL` | Endpoint kiểm tra job video bất đồng bộ |

Sau khi thêm hoặc sửa biến, phải Redeploy để Vercel nhận cấu hình mới.

**Quan trọng:** project không kèm API miễn phí có quota được bảo đảm. Để ngân sách bằng 0, không cấu hình endpoint trả phí. Khi chưa cấu hình, API sẽ trả thông báo chưa sẵn sàng; ứng dụng không tự tạo nhạc/video giả và không tự gọi dịch vụ thu phí.

## 5. Hợp đồng endpoint provider

Endpoint generate nhận POST JSON và trả về một trong hai dạng:

```json
{ "audio_url": "https://.../song.mp3" }
```

hoặc tác vụ bất đồng bộ:

```json
{ "job_id": "job-123", "status": "queued" }
```

Với job bất đồng bộ, status endpoint nhận `GET ?job_id=job-123`, trả `{"status":"processing"}` khi đang chạy và `{"status":"completed","audio_url":"https://..."}` khi hoàn tất. Video dùng `video_url` hoặc `url` tương tự.

Đây là hợp đồng adapter của ứng dụng, không phải khẳng định ACE-Step/Wan đều cung cấp sẵn đúng các đường dẫn này. Cần một wrapper nhỏ để chuyển đổi API thực tế của provider.

## 6. Dựng MV từ file sẵn có

1. Mở tab `MV Editor`.
2. Chọn file MP3/WAV trên máy.
3. Chọn một hoặc nhiều hình ảnh.
4. Chọn tỉ lệ 16:9, 9:16 hoặc 1:1; chọn 1080p hoặc 720p.
5. Có thể thêm tiêu đề và lời bài hát.
6. Nhấn `Tạo MV`, giữ tab trình duyệt mở cho đến khi render xong.
7. Ứng dụng thử xuất MP4 H.264/AAC qua FFmpeg.wasm. Nếu trình duyệt/CDN/giới hạn bộ nhớ không hỗ trợ, file WebM dự phòng sẽ được cung cấp.

Render 1080p cho bài nhạc dài cần nhiều RAM và có thể chậm trên máy tính phổ thông. Hiện chức năng này ghép hình tĩnh với chuyển cảnh thời gian, chưa phải video AI chuyển động.

## 7. Các giới hạn còn lại

- Chưa có dịch vụ inference miễn phí không giới hạn được tích hợp sẵn.
- Chưa có đăng nhập, database cloud, lưu file cloud hoặc quota đa người dùng.
- Chưa có AI songwriter và thư viện ca sĩ AI có danh tính/giọng ổn định.
- Chưa tự động upload YouTube.
- Chưa kiểm thử sinh nhạc/video thực tế vì không có endpoint AI miễn phí và thông tin truy cập provider trong yêu cầu.

Trước khi mở website cho người khác sử dụng, cần bổ sung xác thực, giới hạn lượt gọi, quyền sở hữu job, chống lạm dụng và chính sách lưu trữ.


### Nhập nội dung nhạc dài
- Prompt mô tả bài hát, lời bài hát (lyrics) và trường phong cách/style không đặt giới hạn ký tự ở giao diện.
- Bộ đếm chỉ hiển thị số ký tự hiện tại, không phải giới hạn.
- Backend chấp nhận request body tối đa 4 MB để bảo vệ dịch vụ; đây là giới hạn kỹ thuật của request, không phải giới hạn số từ trong từng trường.


### Thời lượng nhạc và video
- Trường thời lượng nhạc và video đã chuyển sang nhập số giây tự do, không còn danh sách lựa chọn cố định hoặc giới hạn tối đa ở giao diện.
- Giá trị được gửi tới provider dưới dạng `duration` (giây); giá trị nhập được chuẩn hóa thành số nguyên dương.
- Việc bỏ giới hạn giao diện không có nghĩa model/provider có thể tạo nội dung dài vô hạn. Mỗi model có giới hạn độ dài, độ dài clip, quota, timeout và giới hạn tác vụ riêng. Video dài có thể cần chia thành nhiều clip rồi ghép trong MV Composer.
- Không cấu hình hoặc gọi dịch vụ trả phí tự động. Nếu provider miễn phí không hỗ trợ thời lượng yêu cầu, ứng dụng cần hiển thị lỗi từ provider thay vì giả lập kết quả.
