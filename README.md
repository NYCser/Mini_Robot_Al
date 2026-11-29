# Mini Robot – bạn đồng hành học tập cho trẻ em

Robot gia sư AI tại nhà cho trẻ em (ESP32-S3, 2 bánh): biểu cảm OLED, nghe–nói, tránh vật cản/mép bàn. Mỗi nhà nhiều bé — robot nhận bé bằng thẻ RFID + giọng nói, lưu lịch sử học để báo cáo
cho phụ huynh; cập nhật OTA từ xa. Phụ huynh quản lý cả nhà, bé chỉ xem kết quả của mình, quản trị chỉ lo sản phẩm/OTA. Yêu cầu chi tiết: `BAOCAO_chucnang_hethong.docx`; kế hoạch: `timeline3phase_ds_linhkien.xlsx`.

```
Robot ──MQTT──> Broker ──> bridge (Node) ──> Firebase (RTDB + Firestore + Storage) <── Web điều khiển
```

## Bắt đầu theo vai trò

| Bạn là | Đọc | Làm việc ở |
|---|---|---|
| Ai viết firmware | [`docs/RULES.md`](docs/RULES.md) → [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | `firmware/src/modules/<module của bạn>/` |
| Làm web | [`docs/WEB.md`](docs/WEB.md), [`docs/FIREBASE.md`](docs/FIREBASE.md) | `web/` |
| Nhận diện bé / AI | [`docs/IDENTITY.md`](docs/IDENTITY.md) | `firmware/src/modules/convo/` |
| Làm cloud/OTA (Ý) | [`docs/MQTT_TOPICS.md`](docs/MQTT_TOPICS.md), [`docs/OTA.md`](docs/OTA.md) | `bridge/`, `firebase/`, `tools/ota/` |

## Cấu trúc thư mục

```
firmware/            PlatformIO (ESP32-S3)
  include/           pinmap.h · events.h (hợp đồng module) · app_config.h
  src/core/          bus, state machine, orchestrator, module runner   ← lõi, không sửa
  src/modules/       MỖI NGƯỜI MỘT THƯ MỤC (motion, safety, power, display, audio, touch,
                     webui, storage, wifi, mqtt, ota, scheduler, convo) + module_list.cpp
  test/              test state machine chạy trên PC
bridge/              MQTT ↔ Firebase (Node.js)
firebase/            rules RTDB / Firestore / Storage, firebase.json
web/                 trang điều khiển (HTML/JS thuần; tự chạy DEMO khi chưa cấu hình Firebase)
tools/ota/           ký + upload + phát hành firmware
docs/                tài liệu thiết kế
```

## Chạy thử nhanh

```bash
# 1) Web (chế độ DEMO): nhấp đúp web/index.html là chạy (không cần server). Hoặc:
cd web && python3 -m http.server 8099      # mở http://localhost:8099 — xem docs/WEB.md

# 2) Test logic trên PC
cd firmware && ./test/run_host_tests.sh
cd bridge && npm i && npm test
cd tools/ota && npm i && npm test
cd firebase && npm i && npm test       # test phân quyền rules bằng Firebase Emulator (cần Java)

# 3) Build firmware (cần PlatformIO)
cd firmware && cp include/secrets.example.h include/secrets.h   # điền Wi-Fi + MQTT
pio run -e robot                # nạp: pio run -e robot -t upload
```

## Trạng thái hiện tại (trung thực)

| Hạng mục | Tình trạng |
|---|---|
| Khung firmware (bus, state machine, orchestrator, module runner) | ✅ biên dịch được; state machine test trên PC |
| Module `mqtt`, `ota`, `wifi` | ✅ có code, biên dịch được · ⚠ **chưa chạy trên board** · Wi-Fi thiếu AP cấu hình (P1-11) |
| Module `motion`, `safety`, `power`, `display`, `audio`, `touch`, `webui`, `storage`, `scheduler`, `convo` | 🟡 khung rỗng có TODO – chờ chủ module |
| Bridge MQTT→Firebase | ✅ logic + test (5 test); ⚠ chưa chạy với Firebase/broker thật |
| Web điều khiển | ✅ 3 vai trò (phụ huynh / bé / quản trị sản phẩm), mô hình hộ gia đình, đăng nhập bé bằng mã+PIN, responsive, chạy DEMO đủ chức năng (xem `docs/WEB.md`); ⚠ backend Firebase chưa thử với project thật; nhiều màn hình cần firmware/AI ghi dữ liệu thật |
| Nhận diện bé (RFID + giọng), học tiếng Anh, cảnh báo, báo cáo | 🟡 **chưa có code nhận diện giọng trên robot (xem IDENTITY.md)** · **giao diện + rules + hợp đồng dữ liệu đã có**; phía robot/AI chưa làm (Phase 3) |

## Điểm cần cả nhóm chốt sớm
1. Driver động cơ: TC1508A (14.8) hay TB6612/DRV8833 (3.3, P1-05) hay L298N mini (11.4)? → ảnh hưởng `motion`.
2. Chân ADC đo pin, IR chống rơi, nút ESTOP, microSD → điền `include/pinmap.h`.
3. Đồng ý state **UPDATING** bổ sung cho OTA (xem `ARCHITECTURE.md` 2.2).
4. Broker MQTT: tự dựng (Mosquitto trên VPS/Raspberry) hay dịch vụ (HiveMQ Cloud)?
5. Báo cáo ghi tuổi “6–16” cho trẻ tiểu học (mục 1.4) – cần chốt để định mức độ riêng tư và nội dung.
