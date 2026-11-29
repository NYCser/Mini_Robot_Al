# Kiến trúc hệ thống Mini Robot

> Nguồn yêu cầu: `BAOCAO_chucnang_hethong.docx` (mục 3, 4, 5, 11) và `timeline3phase_ds_linhkien.xlsx`.
> Tài liệu này là **hợp đồng kỹ thuật**: code của mọi người phải khớp với nó.

## 1. Bức tranh tổng thể

```mermaid
flowchart LR
  subgraph Robot["ESP32-S3 (FreeRTOS)"]
    M[Modules<br/>motion · safety · display · audio · ...]
    O[Orchestrator<br/>state machine]
    MQ[mqtt_module]
    M -- EVT --> O
    O -- CMD --> M
    O <--> MQ
  end
  MQ <-- "MQTT (mrobot/v1/<id>/...)" --> B[(Broker<br/>Mosquitto / EMQX)]
  B <--> BR[bridge/<br/>Node.js]
  BR -- "ghi/nghe" --> RT[(Firebase<br/>Realtime DB)]
  BR -- "ghi/nghe" --> FS[(Firestore)]
  BR -. "Storage URL" .-> ST[(Firebase Storage<br/>firmware .bin)]
  RT <--> W[Web điều khiển<br/>web/]
  FS <--> W
  Robot -. "HTTPS tải .bin (OTA)" .-> ST
```

| Tầng | Công nghệ | Chủ | Nói chuyện với |
|---|---|---|---|
| Firmware | ESP32-S3, Arduino + FreeRTOS (PlatformIO) | cả nhóm, lõi: Ý | chỉ MQTT broker |
| MQTT | Broker + topic `mrobot/v1/<deviceId>/…` | Ý | robot ↔ bridge |
| Bridge | Node.js (`bridge/`) | Ý | MQTT ↔ Firebase |
| Firebase | RTDB (dữ liệu sống, lệnh) + Firestore (dữ liệu bền) + Storage (firmware) | Khoa (rules), Ý (schema) | bridge, web |
| Web | HTML/JS thuần (`web/`), Firebase SDK | Khoa | **chỉ Firebase** |

**Nguyên tắc cốt lõi:** web không biết MQTT; robot không biết Firebase. Bridge là chỗ duy nhất biết cả hai
→ đổi broker hay đổi cloud chỉ sửa một nơi.

**Tại sao RTDB *và* Firestore?** RTDB: độ trễ thấp, hợp telemetry + lệnh lái (ghi đè liên tục).
Firestore: truy vấn, lịch sử, phân quyền theo tài liệu, hợp lịch trình / nhật ký / danh sách firmware.

## 2. Kiến trúc firmware

```
firmware/
├─ include/                 ← DÙNG CHUNG, sửa qua PR (Ý duyệt)
│   ├─ pinmap.h             chân GPIO – duy nhất một nơi
│   ├─ events.h             hợp đồng giữa module (EVT_*/CMD_*), mỗi module 1 khối ID riêng
│   └─ app_config.h         ngưỡng, timeout, phiên bản
├─ src/core/                ← LÕI (Ý sở hữu, người khác không sửa)
│   ├─ event_bus.*          1 queue sự kiện + 1 hộp thư lệnh/module
│   ├─ state_machine.*      thuần C++, test trên PC
│   ├─ orchestrator.cpp     bộ não: luật event→state, kiểm điều kiện, phát CMD
│   ├─ module.h / module_runner.cpp   khung module + task + watchdog
│   └─ system_snapshot.h    ảnh chụp trạng thái chỉ-đọc cho module
└─ src/modules/<tên>/       ← MỖI NGƯỜI 1 THƯ MỤC, tự do bên trong
    └─ module_list.cpp      đăng ký module (mỗi module 1 dòng)
```

### 2.1 Luồng thông điệp (quy tắc “một hàng đợi”, báo cáo mục 4.2)

```mermaid
sequenceDiagram
  participant T as touch_module
  participant Q as Event queue
  participant O as Orchestrator
  participant SM as State machine
  participant D as display_module
  participant A as audio_module
  T->>Q: EVT_TOUCH_TAP
  Q->>O: pop
  O->>SM: request(INTERACTING)
  SM-->>O: ok (prio 6 ≤ IDLE 8)
  O->>D: CMD_STATE_CHANGED + CMD_DISP_EXPRESSION(HAPPY)
  O->>A: CMD_STATE_CHANGED
  Note over T,A: touch không biết display/audio tồn tại
```

- `EVT_*` = “việc đã xảy ra” (module → orchestrator). `CMD_*` = “hãy làm” (orchestrator → module).
- Payload lớn (JSON) đi bằng **blob** (con trỏ heap, quyền sở hữu chuyển cho bên nhận, bên nhận `bus::blob_free`).
- Đọc trạng thái (pin, Wi-Fi, state…) qua `sys_snapshot()` – chỉ đọc.

### 2.2 Máy trạng thái (báo cáo mục 4)

Ưu tiên (1 = cao nhất) – cài trong [`state_machine.cpp`](../firmware/src/core/state_machine.cpp):

| State | Ưu tiên | Timeout → | Cho phép chạy động cơ |
|---|---|---|---|
| BOOT | 0 | 8 s → IDLE | ✗ |
| ERROR | 1 | – (hồi phục có chủ đích) | ✗ |
| OBSTACLE | 1 | 2 s → IDLE | ✗ |
| LOW_BATTERY | 2 | – (hết khi sạc) | ✓ (giới hạn 40 %) |
| **UPDATING** *(bổ sung)* | 2 | – (reboot/fail) | ✗ |
| CONFIDING | 3 | 60 s → IDLE | ✗ |
| LISTENING / SPEAKING | 4 | 8 s / 30 s → IDLE | ✗ |
| LESSON | 5 | 10 min → IDLE | ✓ |
| MOVING / INTERACTING | 6 | 10 s / 3 s → IDLE | ✓ |
| PROGRAM | 7 | 5 min → IDLE | ✓ |
| IDLE | 8 | 60 s → SLEEP | ✓ |
| SLEEP | 9 | – | ✓ (lệnh lái sẽ đánh thức) |

Luật chuyển (`sm_request`):
1. `CAUSE_FORCE` (an toàn/lỗi): luôn thắng.
2. `CAUSE_EVENT`: chỉ khi ưu tiên mới **cao hơn hoặc bằng** hiện tại.
3. `CAUSE_DONE` / `CAUSE_TIMEOUT`: được xuống ưu tiên thấp (về IDLE).
4. BOOT chỉ đi tiếp sang IDLE/ERROR; UPDATING chỉ vào được từ IDLE/SLEEP.

> **Bổ sung so với báo cáo:** thêm state `UPDATING` (ưu tiên 2) để OTA không bị trẻ nói chuyện/ra lệnh cắt ngang
> (báo cáo 5.7: “hiển thị đang cập nhật, đừng tắt”). Cần cả nhóm đồng ý; bỏ đi thì OTA vẫn chạy nhưng phải chặn bằng cờ riêng.

Test: `cd firmware && ./test/run_host_tests.sh` (17 chuyển trạng thái, chạy trên PC, không cần board).

### 2.3 Task FreeRTOS

| Task | Core | Prio | Stack | Chu kỳ | Ghi chú |
|---|---|---|---|---|---|
| safety | 1 | 9 | 3 KB | 10 ms | cao nhất; được gọi thẳng `motion_hard_stop()` |
| motion | 1 | 6 | 4 KB | 10 ms | deadman 400 ms nằm **trong** module |
| orch | 1 | 8 | 6 KB | event-driven | không bao giờ block |
| audio | 1 | 5 | 8 KB | 10 ms | I2S RX + TX |
| display | 1 | 4 | 6 KB | 33 ms (30 fps) | không làm chậm motion/sensor |
| convo | 1 | 4 | 12 KB | 20 ms | STT/LLM/TTS client |
| mqtt | 0 | 4 | 8 KB | 20 ms | Wi-Fi/LwIP ở core 0 |
| ota | 0 | 3 | 10 KB | 500 ms | được phép block khi đang tải |
| wifi, power, touch, webui, storage, scheduler | 0/1 | 2–3 | 2–8 KB | 20 ms–1 s | |

Quy tắc chung: **core 1 = thời gian thực (an toàn, động cơ, âm thanh, hiển thị); core 0 = mạng + việc chậm.**
Task watchdog 10 s bật cho mọi module task (`module_runner.cpp`).

### 2.4 An toàn nằm trong firmware (báo cáo 3.2)

Ba lớp độc lập, lớp trong cùng không phụ thuộc mạng:

1. **Safety task → motion** (≤ 100 ms): cliff, ToF, nút ESTOP gọi thẳng `motion_hard_stop()` rồi mới publish event.
2. **Deadman trong motion**: lệnh lái có `ttl_ms` (≤ 1000, mặc định 400). Hết hạn mà không có lệnh mới → tự dừng.
3. **Orchestrator**: `EVT_NET_DOWN` khi đang MOVING → `CMD_MOTION_STOP`; state không cho chạy → chặn lệnh lái.

Web cũng gửi lặp mỗi 150 ms khi giữ nút và gửi stop khi thả/mất focus – nhưng **an toàn không dựa vào web**.

### 2.5 Pinmap (báo cáo 11.4)

| Khối | Chân |
|---|---|
| Mic INMP441 (I2S0) | WS=4, SCK=5, SD=6 |
| Loa MAX98357A (I2S1) | DOUT=7, BCLK=15, LRC=16 |
| OLED SSD1306 (I2C0) | SDA=41, SCL=42 |
| Động cơ TC1508A | L: IN1=11, IN2=12 · R: IN3=13, IN4=14 |
| Chạm TTP223 / đèn | OUT=17 · LED=38, 18 |
| ToF VL6180X (I2C1) | SDA=1, SCL=2 |
| **Chưa chốt** | ADC pin, IR chống rơi, nút ESTOP, SD CS → `pinmap.h` (đang `-1`, Tâm/Khoa điền) |

⚠ Báo cáo ghi driver *TC1508A* (2,4–7,2 V) ở mục 14.8 nhưng *TB6612/DRV8833* ở mục 3.3/P1-05, và “L298N mini” ở 11.4.
Cần chốt một loại trước khi Tâm viết `motion` (ảnh hưởng PWM 2 chân/motor hay 1 PWM + 1 DIR).

## 3. Phân chia module theo timeline

| Module (`src/modules/…`) | Chủ | Task timeline | Trạng thái khung |
|---|---|---|---|
| `ota`, `mqtt`, `wifi` | Ý | P1-10/11, P3-02 | **có code** (OTA/MQTT đầy đủ, Wi-Fi thiếu provisioning AP) |
| `storage`, `display`, `audio`(loa), `touch`, `webui` | Khoa | P1-14..19, P2-11 | khung rỗng |
| `motion`, `safety`, `power` | Tâm | P1-03..09, P2-06 | khung rỗng |
| `audio`(mic, VAD), `convo`, `scheduler` | Ý + AI team | P1-12/13/20, P2-10 | khung rỗng |

## 4. Mở rộng sau này

- **Gateway lớp học** (báo cáo 3.1) chỉ là thêm một client MQTT/HTTP khác nối vào cùng broker; firmware không đổi.
- **Chế độ 3 luồng Phase 2** (từ xa / tự hành / lịch): `RunMode` đã có trong snapshot; thêm luật trong `orchestrator.cpp`.
- **Nội dung học (từ vựng, ảnh, âm thanh)** nằm ở LittleFS/microSD, cập nhật bằng gói dữ liệu, không phải firmware (báo cáo mục 6 “Mở rộng”).
