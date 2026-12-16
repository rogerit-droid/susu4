# Suno Like Studio V2 — Phase 1.1

## Đã cập nhật
- Gia cố backend provider proxy cho Music AI / Video AI.
- Nhận diện thêm các dạng kết quả phổ biến: `audio_url`, `audioUrl`, `video_url`, `outputs`, `audios`, `files` và các cấu trúc lồng nhau.
- Kiểm tra kích thước JSON kể cả khi Vercel đã parse request body.
- Không trả nguyên payload debug của provider về trình duyệt khi response không đúng định dạng.
- Rút gọn thông báo lỗi provider để tránh lộ dữ liệu nội bộ.
- `/api/health` báo trạng thái cấu hình provider và status endpoint nhưng không tiết lộ URL hoặc API key.
- Sau khi tạo nhạc/video xong, giao diện tải lại trạng thái backend thay vì hiển thị nhầm “Sẵn sàng”.
- Bổ sung kiểm thử tự động cho các trường hợp chưa cấu hình, prompt trống, kết quả audio URL, job bất đồng bộ và bảo vệ dữ liệu lỗi.

## Kiểm thử
- `npm run check`: đạt.
- `npm test`: 5/5 kiểm thử đạt.

## Giới hạn chưa thay đổi
Bản này chưa tự cung cấp endpoint AI miễn phí. Để tạo nhạc thật, vẫn cần cấu hình một ACE-Step endpoint tương thích trong Vercel Environment Variables. Không có API trả phí nào được bật tự động. Chưa thực hiện suy luận AI trực tiếp, chưa kiểm thử endpoint model bên ngoài và chưa deploy lên Vercel.
