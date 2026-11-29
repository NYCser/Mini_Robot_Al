# Nhận diện bé đang học (RFID + giọng nói) và lưu lịch sử

Mô hình sản phẩm: **robot gia sư AI tại nhà**, mỗi nhà có nhiều bé dùng chung một robot. Để lưu đúng lịch sử và báo cáo từng bé,
robot phải biết **bé nào đang học** trong mỗi buổi.

## Quy tắc nhận diện (robot, module Convo + Touch/RFID)

| Ưu tiên | Cách | Độ tin cậy | Ghi buổi học |
|---|---|---|---|
| 1 | **Thẻ RFID** chạm vào robot | 1.0 | tự động |
| 2 | **Giọng nói** khớp mẫu giọng đã đăng ký, `conf ≥ 0.8` | theo mô hình | tự động |
| 3 | Giọng `conf < 0.8` | thấp | ghi `confirmed:false` → phụ huynh xác nhận trên web (mục *Buổi học cần xác nhận*) |
| 4 | Không nhận ra | — | robot hỏi “Bạn nào đang học?”; nếu không rõ → **không lưu** tiến độ (`studentId:null`) |

- Thẻ thắng giọng khi cả hai có. Khi đổi người nói giữa buổi (giọng khác ≥ 2 câu liên tiếp), robot hỏi lại và mở buổi mới.
- Bé **chưa có đồng ý** (`consent:false`) → robot không lưu gì; bridge cũng chặn lần nữa.
- Phụ huynh có thể **gán lại** buổi học sang bé khác (rules chỉ cho sửa `studentId/confirmed/via`, không sửa điểm).

## Đăng ký (phụ huynh bấm trên web → Các bé & thẻ RFID)

| Nút | Lệnh MQTT | Robot làm |
|---|---|---|
| 🎙 Giọng | `cmd/enroll_voice {studentId}` | đọc 3 câu mẫu (~20 s), tạo **mẫu giọng (embedding)** lưu **trên robot**, báo `students/<id>.voice = {enrolled, samples}` |
| 💳 Thẻ | `cmd/enroll_card {studentId}` | chờ chạm thẻ, gửi mã thẻ → `students/<id>.card` |

## Dữ liệu robot → cloud (xem MQTT_TOPICS.md)

`who` (bé nào đang học, realtime) · `session` (hết buổi: chủ đề, phút, đúng/sai) · `progress` (kết quả từng từ).
Bridge kiểm tra, gắn `hid` của nhà, kiểm tra bé thuộc nhà & có đồng ý, rồi ghi Firestore. **`who` không nằm trong telemetry**
nên quản trị sản phẩm (đọc telemetry) không biết bé nào đang học.

## Trung thực về phạm vi

- **Chưa có code nhận diện giọng trên robot.** Đã có: hợp đồng dữ liệu (`events.h`, MQTT), đường lệnh `enroll_*` tới Convo, bridge, web, rules.
  Phần mô hình *speaker verification* (ví dụ embedding trên ESP32-S3 hoặc gửi đoạn ngắn lên dịch vụ) thuộc **AI team + Convo**.
- Nhận diện giọng giữa **anh chị em ruột** (giọng gần nhau) và trẻ nhỏ **kém chính xác hơn người lớn**; vì vậy RFID là cách chính, giọng là phụ,
  và dưới 80% luôn cần người lớn xác nhận. Cần đo tỉ lệ nhầm thực tế khi pilot trước khi tin vào báo cáo tự động.
- **Dữ liệu sinh trắc (mẫu giọng của trẻ)** nhạy cảm: giữ trên robot, không gửi lên cloud, xoá khi phụ huynh xoá bé; cần cân nhắc quy định về dữ liệu trẻ em.
