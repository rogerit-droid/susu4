# Phase 3
1. Supabase: chạy `supabase/schema.sql` trong SQL Editor (dự án chưa có tài khoản nào). Bật "Confirm email"; đặt Site URL là domain Vercel.
2. Vercel: điền các biến trong `.env.example` (PREMIUM_PRICE_VND là số nguyên đồng). Không đưa Service Role Key vào mã trình duyệt.
3. SePay: tạo webhook tới `https://<domain>/api/sepay/webhook`, sự kiện tiền vào, chứng thực API Key trùng SEPAY_WEBHOOK_API_KEY.
4. Thử đăng ký, dùng thử, chuyển một khoản nhỏ (tạm hạ giá), gửi lại webhook để kiểm tra chống trùng.

Chưa có: trang quản trị (tạm dùng Supabase Table Editor), giới hạn lượt tạo nhạc.
