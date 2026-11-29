# Firebase: mô hình dữ liệu, phân quyền, triển khai

Rules ở `firebase/`. Web dùng `web/js/backend-firebase.js`; bridge dùng Admin SDK (bỏ qua rules).

## 1. Realtime Database – dữ liệu sống & lệnh

```
devices/<id>/
  status        {online, fw, ch, id, ts}          ← bridge ghi (từ MQTT status/LWT)
  telemetry     {state, batt, rssi, heap, up, …}  ← bridge ghi, 2 s/lần
  state         {state, prev, ts}                 ← bridge ghi
  ota/progress  {pct, ts}      ota/status {ev, code, fw, ts}
  acks/<cmdId>  {ok, err, ts}                     ← bridge ghi
  control/                                        ← WEB ghi (parent; bé: chỉ expression/wake; admin: chỉ ota_check/ota_channel)
    drive       {l, r, ttl, seq}                  ← GHI ĐÈ liên tục, không xếp hàng
    cmd_queue/<pushId>  {type, params, ts}        ← bridge đọc → MQTT → xoá
```

Vì sao `drive` là một node ghi đè còn lệnh khác là hàng đợi? Lái cần “giá trị mới nhất” (lệnh cũ vô nghĩa);
lệnh như `reboot`, `ota_channel` cần giao đủ một lần và có ack.

## 2. Firestore – dữ liệu bền

| Collection | Doc | Trường | Ai ghi |
|---|---|---|---|
| `devices` | `<id>` | `name, class, fw, channel, lastSeen, otaChannel` | bridge (fw/lastSeen), admin (name/class) |
| `devices/<id>/events` | auto | `type, at, …` | bridge |
| `schedules` | auto | `deviceId, name, time "HH:MM", days [0-6], action {type,…}, enabled, updatedAt` | web (staff) |
| `firmware_releases` | `<ver>-<channel>` | `version, channel, url, sha256, sig, size, notes, status active\|revoked, rollout{devices[]}, createdAt` | tool `publish.mjs`; admin chỉ đổi `status` |
| `device_configs` | `<id>` | `maxSpeed, volume, brightness, eyeStyle, eyeSize, eyeGap, wheelInvertL/R, wakeWord, persona, topics[], blocked[], maxWords, filter, showSubtitles` | web (staff) → **bridge đẩy MQTT `config/set` (retained)** |
| `students` | auto | `hid, code, nick, card (RFID), voice{enrolled,samples}, consent, consentDate, prefs{}` | web (parent); `voice`/`card` do robot báo về |
| `vocab_sets` | auto | `topic, level, words[{en,vi,emoji}], questions[{q,options[],answer}]` | web (staff) |
| `sessions` | auto | `hid, studentId, deviceId, topic, kind, start, minutes, words, right, wrong, via rfid\|voice\|manual, conf, confirmed` | **robot qua bridge**; bé ghi buổi `quiz` của mình; phụ huynh chỉ sửa gán bé |
| `vocab_progress` | auto | `hid, studentId, word, right, wrong, box 1-5, next, last` | robot qua bridge; bé (bài làm web) |
| `alerts` | auto | `hid, studentId, level green\|yellow\|red, topic, summary, at, status new\|seen\|closed, note` | robot/gia sư AI tạo (Admin SDK); **phụ huynh** chỉ cập nhật `status/note` |
| `access_log` | auto | `at, uid, who, what` | web (chỉ **tạo**; rules cấm sửa/xoá) |
| `feedback` | auto | `at, uid, who, kind, rating, note` | web (staff) |
| `settings` | `content \| alertRecipients \| privacy \| pilot` | id `<hid>_<khoá>` (riêng nhà); `pilot` (toàn hệ thống) | parent (của nhà); admin (pilot) |
| `users` | `<uid>` | `role` (tham khảo; quyền thật nằm ở custom claim) | admin SDK |

RTDB bổ sung: `devices/<id>/convo/lines/<push>` `{at, who: child\|robot, text}` — robot ghi **chỉ khi** `showSubtitles` bật.

Bảng học sinh/tiến độ/cảnh báo (báo cáo mục 7) đã có ở trên. **Chưa làm:** `conversations` mã hoá và `emotion_events` thô (chỉ lưu tóm tắt trong `alerts`); khi làm phải mã hoá phía backend và tự xoá theo `settings/privacy.retentionDays`. `access_log` không xoá được (rules).

## 3. Phân quyền (mô hình hộ gia đình)

Mỗi nhà = 1 **`hid`**; mọi bản ghi (bé, robot, buổi học, tiến độ, cảnh báo, lịch, nhật ký…) mang `hid`. Claims trong ID token: `role`, `hid` (+ `studentId` cho bé).
Rules không tin dữ liệu client để xác định quyền.

| | **parent** (phụ huynh) | **student** (bé) | **admin** (quản trị sản phẩm) |
|---|---|---|---|
| Phạm vi | toàn bộ dữ liệu của nhà mình | chỉ của chính bé | không có dữ liệu nhà/bé nào |
| Thêm/sửa/xoá bé, thẻ RFID, đăng ký giọng | ✓ | ✗ | ✗ |
| Kết quả học, tiến độ, báo cáo, CSV | ✓ tất cả bé | ✓ chỉ của mình | ✗ |
| Làm bài, hỏi gia sư AI | xem lịch sử chat của con | ✓ | ✗ |
| Cảnh báo cảm xúc | ✓ xem + xử lý (đóng đỏ phải có ghi chú); **không tạo/xoá** | ✗ | ✗ |
| **Xoá lịch sử học** (sessions/progress/alerts) | ✓ | ✗ | ✗ |
| **Nhật ký truy cập** (ai xem gì) | ✓ đọc; chỉ tạo, không sửa/xoá | ✗ | ✗ |
| Điều khiển robot (lái, nói, lịch, bài học) | ✓ | chỉ biểu cảm/đánh thức | ✗ |
| Thiết bị (danh sách, sức khoẻ) | robot của nhà | robot của nhà (xem) | ✓ tất cả (chỉ nhánh kỹ thuật) |
| **Phiên bản firmware, OTA, thu hồi, kênh beta** | chỉ xem có bản mới | ✗ | ✓ (cmd `ota_check`/`ota_channel` từ xa) |

Gán quyền (bằng service account):

```bash
cd bridge
node scripts/set_role.mjs me@mail.com parent h-nguyen-01     # chủ nhà → hid
node scripts/set_role.mjs ops@cty.com admin                  # quản trị sản phẩm
# robot: Firestore devices/<id> cần trường hid; bé: students/<id> cần hid + consent:true
node scripts/create_student_accounts.mjs --hid h-nguyen-01   # tài khoản bé: mã + PIN 6 số
```
Cài đặt riêng của nhà lưu ở `settings/<hid>_<khoá>`; `settings/pilot` của quản trị sản phẩm.
Bridge ghi `devices/<id>/hid` sang RTDB để rules RTDB biết robot thuộc nhà nào, và tách `who` khỏi telemetry.

**Tạo tài khoản bé ngay trên web:** Cloud Function `createChildAccount` / `deleteChildAccount` (`firebase/functions/`, vùng `asia-southeast1`).
Phụ huynh bấm *🔑 Tạo tài khoản / Đặt lại PIN* ở màn *Các bé & thẻ RFID* → function kiểm tra người gọi là `parent` đúng nhà, bé thuộc nhà, đã `consent`, mã hợp lệ
→ tạo/đặt lại tài khoản Auth `<mã>@hs.mini-robot.local`, gán claims `{role:'student',hid,studentId}`, thu hồi phiên cũ, ghi nhật ký truy cập → trả `{code,pin}` **một lần** (PIN không vào Firestore/log).
Chống lạm dụng: đặt lại cách nhau ≥ 30 s; mã bé là duy nhất toàn hệ thống (nhà khác không chiếm được tài khoản đã có); `maxInstances: 5`. Nên bật **App Check** khi lên thật.
Triển khai: `cd firebase/functions && npm i && cd .. && firebase deploy --only functions` (cần gói Blaze). Script `create_student_accounts.mjs` vẫn dùng được cho nhập hàng loạt.
Test: `cd firebase/functions && npm test` (6 test logic) và `cd firebase && npm run test:functions` (7 test đầu-cuối trên Emulator Auth+Firestore+Functions).

**Giới hạn:** **Rules có bộ test tự động** (32 test, Firebase Emulator): `cd firebase && npm i && npm test` (rules; `npm run test:all` chạy cả test Function; cần Java ≥ 11; emulator tải lần đầu cần mạng; dùng cổng 8181/9191). Mỗi lần sửa `*.rules` phải chạy lại và thêm test cho quyền mới.

### Gia sư AI (`bridge/src/tutor.js`)

```
web (học sinh) ──ghi who:'child'──> tutor_chats/<sid>/messages ──> bridge/tutor.js ──Claude API──> ghi who:'tutor' ──> web
```
- Bật bằng `ANTHROPIC_API_KEY` trong môi trường bridge (không có → tắt, câu hỏi vẫn được lưu). Model mặc định `claude-haiku-5-5`, đổi bằng `TUTOR_MODEL`.
- **An toàn nhiều lớp:** (1) chỉ trả lời em có `consent:true`; (2) regex phát hiện nguy hiểm chạy **trước** và không gọi AI — trả lời cố định + tạo `alerts` (red/yellow, kèm `hid`); (3) system prompt giới hạn chủ đề, câu ngắn, cấm hỏi thông tin cá nhân, chống đổi vai trò; mô hình có thể gắn thẻ `<alert>` → bridge tạo cảnh báo; (4) lọc đầu ra (URL, số điện thoại, tục, độ dài); (5) giới hạn 20 tin/em/10 phút; (6) transaction `handled` chống trả lời trùng.
- Cần deploy `firestore.indexes.json` (có field override `messages.who` cho collection group).
- **Phụ huynh** đọc được lịch sử chat của con (quản trị sản phẩm thì không) — nên nói rõ với bé. Dữ liệu chat gửi tới Anthropic: cần xem điều khoản/pháp lý dữ liệu trẻ em trước khi triển khai thật.
- **Chưa chạy thử với API/Firebase thật** (không có khoá trong môi trường này); phần logic thuần có 6 test (`npm test`).

## 4. Triển khai

```bash
npm i -g firebase-tools && firebase login
cd firebase && firebase use <project-id>
firebase deploy --only database,firestore,storage,hosting   # hosting phục vụ thư mục ../web
```

Sau đó điền `web/firebase-config.js` (để trống `apiKey` = chế độ DEMO, không cần Firebase).

## 5. Chi phí & giới hạn cần biết

- RTDB tính theo băng thông/lưu trữ: `drive` 7 lần/giây chỉ khi đang giữ nút → nhỏ. Telemetry 2 s/robot × 30 robot ≈ vài MB/ngày.
- Firestore tính theo lượt đọc/ghi: **không** ghi telemetry vào Firestore, chỉ sự kiện và cấu hình.
- Nhớ đặt ngân sách cảnh báo trên Google Cloud (báo cáo mục 9: “phụ thuộc dịch vụ đám mây – theo dõi chi phí”).
- URL tải firmware trong Storage có token công khai: ai có link tải được `.bin`, nhưng **không thể giả mạo** vì robot kiểm chữ ký ECDSA.
  Đừng đưa bí mật (khoá Wi-Fi, API key) vào firmware.
