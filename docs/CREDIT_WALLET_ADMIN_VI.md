# Hướng dẫn cấu hình Credits theo model và thời lượng

## Quy tắc vận hành

- Credits trong Suno Like Studio là số dư nội bộ của khách hàng, không phải Credits của API.box.
- Máy chủ dùng API_BOX_API_KEY của chủ dịch vụ để gọi API.box. Khách hàng không cần API.box account/key.
- Khi khách gửi yêu cầu, máy chủ tra bảng generation_credit_rates theo đúng model và khoảng thời lượng, giữ Credits theo FIFO ưu tiên lô sắp hết hạn (FEFO).
- Khi API.box hoàn tất thành công, khoản giữ được chốt. Khi API.box báo lỗi hoặc gửi tác vụ thất bại, hệ thống hoàn lại Credits bằng một lô refund mới.
- Gói mua có hạn 30 ngày; lô Credits cũng hết hạn sau 30 ngày. Gia hạn là thao tác mua thủ công.
- Nếu chưa cấu hình rate cho model/thời lượng, hệ thống từ chối yêu cầu (HTTP 409), không tự suy đoán giá.

## Triển khai trên Preview

1. Tạo một Supabase project riêng cho Preview; không dùng Production database/key.
2. Chạy `supabase/migrations/20261217_credit_wallet_model_duration.sql` trong Supabase SQL Editor.
3. Kiểm tra bảng `generation_credit_rates`, `credit_lots`, `credit_ledger`, `credit_reservations` đã được tạo.
4. Sau khi duyệt biểu giá nội bộ, thêm các rate tương ứng. Mỗi dòng là một model và một khoảng thời lượng (giây).

Ví dụ cấu trúc câu lệnh (thay các giá trị `APPROVED_CREDITS_*` bằng số Credits đã được doanh nghiệp phê duyệt; đây không phải biểu giá mặc định):

```sql
-- INSERT INTO public.generation_credit_rates
--   (model, min_duration_seconds, max_duration_seconds, credits)
-- VALUES
--   ('V6_MINI', 10, 60, APPROVED_CREDITS_V6_MINI_10_60),
--   ('V6_MINI', 61, 120, APPROVED_CREDITS_V6_MINI_61_120),
--   ('V6_MINI', 121, 240, APPROVED_CREDITS_V6_MINI_121_240),
--   ('V6',      10, 60, APPROVED_CREDITS_V6_10_60),
--   ('V6',      61, 120, APPROVED_CREDITS_V6_61_120),
--   ('V6',      121, 240, APPROVED_CREDITS_V6_121_240),
--   ('V6_WILD', 10, 60, APPROVED_CREDITS_V6_WILD_10_60),
--   ('V6_WILD', 61, 120, APPROVED_CREDITS_V6_WILD_61_120),
--   ('V6_WILD', 121, 240, APPROVED_CREDITS_V6_WILD_121_240);
```

Không chạy nguyên ví dụ có placeholder. Trước khi mở bán, cần phê duyệt số Credits cho từng model/thời lượng và bảo đảm các khoảng không chồng lấn.

## Kiểm thử bắt buộc

- Thanh toán đúng số tiền + mã chuyển khoản: order chỉ được đánh dấu paid một lần; đúng gói Credits được cấp.
- Giao dịch SePay lặp lại: không cấp Credits lần hai.
- Sai số tiền / sai mã / tài khoản nhận sai: không cấp Credits.
- Số dư đủ/thiếu; lô hết hạn; nhiều lô với hạn khác nhau (FEFO).
- Model hoặc khoảng thời lượng chưa có rate: bị từ chối, không gọi API.box và không trừ Credits.
- API.box từ chối submit / lỗi terminal: hoàn Credits đúng một lần.
- API.box thành công: chốt giữ Credits đúng một lần.
- Gửi lại cùng request/job: không trừ hoặc hoàn hai lần.
- Thử Free, Trial và Premium; xác minh phân quyền model độc lập với số dư Credits.

## Lưu ý về phạm vi

Migration này bổ sung ví và RPC phía server, nhưng không tự cấu hình biểu giá, không nạp API.box Credits, không thực hiện top-up tự động, và không thay đổi Production. Các thao tác áp migration và kiểm thử thanh toán phải chạy trên Preview trước.
