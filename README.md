# Phòng Lab Đập Thẻ FCO

App tính dây mồi đập thẻ FC Online: nhập dây, tính tỷ lệ vô theo dây/vạch/bảng tỷ lệ, màn đập thẻ mô phỏng.

Mở `index.html` trên trình duyệt hoặc bật GitHub Pages (Settings → Pages → branch `main`, `/ (root)`).

Dữ liệu dây lưu trong trình duyệt (localStorage) của từng máy.

## Đăng nhập (Firebase)

1. Tạo project Firebase, bật Authentication (Google, Email/Password), thêm `nguyenxuanthixd.github.io` vào Authorized domains.
2. Tạo Firestore Database, dán nội dung `firestore.rules` vào tab Rules rồi Publish.
3. Dán `firebaseConfig` vào hằng `FIREBASE_CONFIG` trong `index.html`.

Dữ liệu mỗi tài khoản lưu ở `users/{uid}`, chỉ chủ tài khoản đọc/ghi được.

## AI phân tích V2

- `v2/core.js`: lõi tính toán, độc lập với V1 và giao diện, nhúng nguyên văn trong `index.html`. Không đọc `app_bao_vo`, `thay_dep`.
- Phiên = acc × cấp × `session_id` (dữ liệu cũ: ngày + giờ). Dây mới sau mỗi kèo chính hoặc khi đổi vạch mồi.
- Kiểm chứng cuốn chiếu: học các phiên trước, đoán trọn phiên kế, so mức cơ sở / V1 / V2.
- Shadow mode: dự đoán được lưu kèm mã kiểm trước mỗi lượt, có kết quả thì chỉ ghi thêm.
- Kiểm thử: `node v2/test.js`. Muốn đối chiếu với dây thật thì đặt `FCO_REC=<file records.json>` (dây thật không để trong repo).
