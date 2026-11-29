# Hợp đồng MQTT

Code tương ứng: robot `firmware/src/modules/mqtt/mqtt_module.cpp`, bridge `bridge/src/topics.js`.
Đổi gì ở đây phải sửa cả hai nơi và ghi vào mục “Lịch sử” cuối file.

- Root: `mrobot/v1` · `deviceId` = `mr-` + 4 hex cuối MAC (vd `mr-a1b2`) · payload luôn JSON UTF-8.
- Broker: Mosquitto/EMQX tự dựng, hoặc HiveMQ Cloud. Mỗi robot một user/pass, ACL chỉ cho phép `mrobot/v1/<id>/#`
  (+ đọc `mrobot/v1/_all/#`). Bridge có user riêng đọc/ghi `mrobot/v1/#`.

## Robot → Cloud (robot publish)

| Topic | QoS | Retain | Chu kỳ | Payload |
|---|---|---|---|---|
| `…/<id>/status` | 1 | ✓ | khi kết nối; **LWT** `{"online":false}` | `{"online":true,"fw":"0.1.0","ch":"stable","id":"mr-a1b2"}` |
| `…/<id>/telemetry` | 0 | ✗ | 2 s | `{"state":"IDLE","mode":0,"batt":78,"chg":false,"rssi":-56,"heap":168000,"psram":7900000,"up":123,"fw":"0.1.0","ch":"stable","drop":0,"unhealthy":0}` |
| `…/<id>/state` | 0 | ✓ | khi đổi state | `{"state":"MOVING","prev":"IDLE","ts":12345}` |
| `…/<id>/event` | 0 | ✗ | khi xảy ra | `{"type":513,"src":2,"v":0,"ms":12345}` (`type` = số `MsgType` trong `events.h`) |
| `…/<id>/ack` | 0 | ✗ | sau mỗi lệnh có `id` | `{"id":"-Nabc","ok":true,"err":""}` |
| `…/<id>/who` | 0 | ✗ | khi đổi bé | `{"studentId":"s1\|null","via":"rfid\|voice\|manual","conf":0.93}` — **bridge ghi riêng `devices/<id>/who`, không đưa vào telemetry** |
| `…/<id>/session` | 1 | ✗ | hết buổi học | `{"studentId","via","conf","topic","kind":"vocab\|listen\|quiz\|story","start","minutes","words","right","wrong"}` → Firestore `sessions` (voice < 0.8 ⇒ `confirmed:false`) |
| `…/<id>/progress` | 1 | ✗ | cuối buổi | `{"studentId","items":[{"word":"cat","ok":true}]}` ≤ 50 mục → `vocab_progress` |
| `…/<id>/ota/progress` | 0 | ✗ | mỗi 5 % | `{"pct":45}` |
| `…/<id>/ota/status` | 0 | ✓ | khi xong/lỗi | `{"ev":"done\|failed\|rolled_back\|confirmed","code":0,"fw":"0.2.0"}` |

`unhealthy` = bitmask theo `ModuleId` (bit i = module i không `HEALTH_OK`).

## Cloud → Robot (robot subscribe)

| Topic | QoS | Retain | Payload | Ghi chú |
|---|---|---|---|---|
| `…/<id>/cmd/drive` | 0 | ✗ | `{"l":-100..100,"r":-100..100,"ttl":400}` | gửi lặp ≤ 250 ms; `ttl` kẹp 100–1000; hết hạn = tự dừng |
| `…/<id>/cmd/stop` · `estop` · `wake` · `sleep` · `reboot` · `ota_check` | 0 | ✗ | `{"id":"…"}` | `estop` → state ERROR |
| `…/<id>/cmd/expression` | 0 | ✗ | `{"id":"…","exp":2}` | `exp` = enum `Expression` |
| `…/<id>/cmd/mode` | 0 | ✗ | `{"id":"…","mode":0\|1\|2}` | 0 từ xa · 1 tự hành · 2 theo lịch |
| `…/<id>/cmd/auto` | 0 | ✗ | `{"id":"…","kind":"explore\|patrol\|dock"}` | → `NETCMD_MODE(a=1,b=kind)` → `CMD_MOTION_AUTO` |
| `…/<id>/cmd/say` | 0 | ✗ | `{"id":"…","text":"≤120 ký tự"}` | → `EVT_NET_APP` blob `{"t":"say",…}` → Convo |
| `…/<id>/cmd/lesson` | 0 | ✗ | `{"id":"…","topic":"Animals","kind":"vocab\|listen\|quiz\|story","level":1-5,"students":["s1"]}` | → Convo; `students` ≤ 8 |
| `…/<id>/cmd/enroll_voice` · `enroll_card` | 0 | ✗ | `{"id":"…","studentId":"s1"}` | đăng ký giọng / thẻ RFID cho bé → Convo (xem `IDENTITY.md`) |
| `…/<id>/cmd/ota_channel` | 0 | ✗ | `{"id":"…","channel":"stable\|beta"}` | |
| `…/<id>/config/set` | 1 | ✗ | tuỳ chọn, JSON | → `CMD_STORAGE_CONFIG` (Storage module định nghĩa schema) |
| `…/<id>/schedule/set` | 1 | ✓ (gồm cả lịch do bé đặt đã được bridge lọc; lời nhắc đã dựng thành `say`) | `{"kind":"schedule","items":[{id,name,time,days,action,enabled}]}` | → `CMD_SCHED_RELOAD` |
| `mrobot/v1/_all/ota/offer/<channel>` | 1 | ✓ | manifest OTA (xem `OTA.md`) | cho mọi robot |
| `…/<id>/ota/offer/<channel>` | 1 | ✓ | manifest OTA | **canary**: chỉ robot này |

Lệnh có `id` → robot trả `ack`. `cmd/drive` không ack (tần suất cao).

## Quy ước

- **Thêm trường mới vào payload: được.** Đổi tên/xoá trường: phải tăng `v1`→`v2` trong root.
- Robot **bỏ qua** trường lạ và topic lạ; bridge **bỏ qua** payload không phải JSON.
- **Hành động lịch mới `alarm`** (báo thức): `{"type":"alarm","tone":"bird|bell|music|drum","text":"…","volume":40|65|80,"snoozeMin":0|5|10}`. Bridge đã kiểm/dựng; **chủ Scheduler/Audio firmware cần cài đặt** (phát chuông → nói `text` → báo lại sau `snoozeMin`). Lịch “uống nước/vận động/khen/đi ngủ/nhắc học” của bé được bridge dựng thành `say`/`expression`/`sleep`, robot không cần biết loại gốc.
- Retained chỉ dùng cho “trạng thái cuối cùng” (status, state, offer, schedule) để thiết bị/trang web mới online biết ngay.
- Reconnect: robot lùi 1 s → 2 s → … tối đa 30 s. Keepalive 15 s (LWT báo offline sau ~22 s).
- Độ trễ mục tiêu (báo cáo 5.5): lệnh LAN ≤ 150 ms. Qua Firebase thực tế 200–600 ms → **đủ để lái chậm có deadman, không đủ để coi là điều khiển thời gian thực**; an toàn luôn do firmware lo.

## Lịch sử
- v1 (khởi tạo): các topic trên.
- v1 + `who`, `session`, `progress`, `cmd/enroll_voice|enroll_card` (mô hình robot gia sư tại nhà, `IDENTITY.md`).
- v1 + `cmd/auto`, `cmd/say`, `cmd/lesson`, `config/set` do web `device_configs` (bridge `syncConfigs`).
