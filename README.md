# QuizFlow — Trang Web Ôn Tập Trắc Nghiệm

QuizFlow là ứng dụng web ôn tập trắc nghiệm hoàn chỉnh hỗ trợ **hai vai trò tách biệt rõ ràng** và **bắt buộc đăng ký / đăng nhập** trước khi truy cập nội dung:

- **Tài khoản Developer**: Soạn thảo bài ôn tập (1 đáp án, nhiều đáp án, Đúng/Sai, ảnh minh họa, giải thích), **tải lên file Word (`.docx`) / PDF (`.pdf`)** (tự nhận diện đáp án tô đỏ, gạch chân, in đậm, highlight, dấu `*`, bảng đáp án), nhập văn bản/JSON, bật/tắt công khai tức thì, **đồng bộ bài trực tiếp lên GitHub**, xem thống kê và quản lý tài khoản.
- **Tài khoản Thường (Học viên)**: Tự đăng ký tài khoản với mật khẩu mạnh; sau khi đăng nhập sẽ thấy ngay các bài ôn tập mới nhất do Developer đăng tải (kèm nhãn `MỚI` và chuông thông báo) để vào làm bài ngay.

---

## Theo dõi Học viên & Đồng bộ thời gian thực qua Supabase (Khuyên dùng cho GitHub Pages)

Khi host trên GitHub Pages, để **Developer theo dõi toàn bộ tài khoản học viên mới đăng ký và điểm số/lịch sử làm bài từ mọi máy**:

1. **Tạo project miễn phí tại [supabase.com](https://supabase.com)** → vào **SQL Editor** → dán toàn bộ nội dung file `supabase-schema.sql` và bấm **Run**.
2. Vào **Project Settings → API**, lấy **Project URL** và **anon public key**:
   - Điền vào file `data/supabase-config.json` (hoặc mở **Developer Studio → Supabase**, dán 2 thông tin rồi bấm **Tải file supabase-config.json**).
   - Tải file `data/supabase-config.json` lên GitHub repository của bạn.
3. **Hoàn tất**: Từ lúc này, mọi máy mở link GitHub Pages đều tự động kết nối Supabase. Học viên đăng ký/làm bài ở máy khác sẽ hiện ngay trong mục **Thống kê** và **Tài khoản** của Developer.

---

## Đồng bộ giữa Máy A và Máy B bằng GitHub Pages

1. **Up toàn bộ web lên GitHub Repository** (gồm `index.html`, `css/`, `js/`, `data/github-config.json`, `data/public-quizzes.json`) và bật **GitHub Pages** cho nhánh `main`.
2. **Trên Máy A (Developer)**:
   - Tạo GitHub Fine-grained Personal Access Token tại **GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens** với quyền **Repository permissions → Contents: Read and write** cho repo của bạn.
   - Đăng nhập tài khoản Developer trên web GitHub Pages → bấm **Đồng bộ GitHub** → dán Token (chỉ lưu cục bộ trên trình duyệt Máy A, không gửi lên repo) → bấm **Lưu & Đẩy bài lên GitHub**.
   - Từ đó, mỗi khi Developer tạo/sửa/đăng/xóa bài trên Máy A, web tự động cập nhật `data/public-quizzes.json` lên GitHub.
3. **Trên Máy B (Học viên / Tài khoản thường)**:
   - Chỉ cần mở link GitHub Pages, tạo tài khoản (hoặc đăng nhập) — **không cần nhập GitHub Token**.
   - Hệ thống tự động nhận diện repository từ địa chỉ `*.github.io` (hoặc `data/github-config.json`), tải ngay các bài ôn tập công khai mới nhất và kiểm tra cập nhật định kỳ mỗi 20 giây (hoặc bấm **Cập nhật đề**).

*(Lưu ý: Tài khoản cá nhân & lịch sử làm bài của từng học viên vẫn lưu riêng trên trình duyệt của họ; chỉ danh sách bài ôn tập công khai được đồng bộ qua GitHub để đảm bảo không lộ thông tin tài khoản).*

---

## Bảo mật & Xác thực

- **Bắt buộc đăng nhập**: Mọi trang ôn tập, lịch sử, hồ sơ và Developer Studio đều yêu cầu phiên đăng nhập hợp lệ.
- **Bảo vệ mật khẩu**: Băm SHA-256 lặp 600 vòng kèm salt ngẫu nhiên (`v2$`), yêu cầu tối thiểu 8 ký tự gồm chữ và số, khóa tạm 30 giây sau 5 lần đăng nhập sai liên tiếp.
- **Chạy Node.js nội bộ (tùy chọn)**: Chạy `node server.js` (hoặc `start-server.bat`) để đồng bộ cả tài khoản & kết quả qua `data/db.json` trên mạng LAN.
