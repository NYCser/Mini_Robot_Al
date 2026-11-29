# Web điều khiển – chức năng theo 3 phase

## Cách mở

| Cách | Làm gì | Ghi chú |
|---|---|---|
| **Mở thẳng file** | Nhấp đúp `web/index.html` | Chạy chế độ **DEMO** (dữ liệu giả). Không cần server vì web **không dùng ES module** |
| Live Server (VS Code) | Chuột phải `web/index.html` → *Open with Live Server* (hoặc mở thư mục gốc rồi nhấp `index.html` ở gốc, nó tự chuyển sang `web/`) | Phải mở đúng thư mục `web/` làm gốc nếu muốn đường dẫn `/` |
| Server tối giản | `cd web && python3 -m http.server 8099` | `http://localhost:8099` |
| Firebase Hosting | `cd firebase && firebase deploy --only hosting` | Cần điền `web/firebase-config.js` |

Muốn chạy với **Firebase thật**: điền `web/firebase-config.js` (để trống `apiKey` = DEMO). Firebase Auth cần `http(s)`
(localhost được), **không** chạy với `file://`.

## Đăng nhập

Màn hình đăng nhập có **2 tab**:

| Tab | Ai | Nhập gì |
|---|---|---|
| Phụ huynh · Quản trị | parent, admin | email + mật khẩu |
| 🧒 Bé | bé (không cần email) | **mã học sinh** (vd `HS001`) + **PIN 6 số** |

**DEMO:** nút chọn nhanh: `admin@demo` / `ph@demo` (mật khẩu `demo`) và bé `HS001` / `123456` (nhà demo có 3 bé).
Sau khi đăng nhập demo còn ô “Xem với vai trò” để đổi qua lại giữa 3 vai trò.

**Firebase thật:** phụ huynh bấm *🔑 Tạo tài khoản* ở màn *Các bé* (Cloud Function; hoặc `bridge/scripts/create_student_accounts.mjs` để tạo hàng loạt; xem `docs/FIREBASE.md`): email nội bộ
`<mã>@hs.mini-robot.local`, PIN ngẫu nhiên 6 số, custom claims `{role:'student', studentId}`. Chỉ tạo cho em đã có đồng ý của người giám hộ.

Học sinh có **6 màn tương tác** (chỉ phần *quản lý* mới bị chặn):

| Màn | Làm gì |
|---|---|
| 🌟 Góc của em | sao, từ đã học, % đúng, ngày học liên tiếp, **mục tiêu hôm nay**, biểu đồ phút học 7 ngày, kết quả theo chủ đề, huy hiệu, danh sách từ hay nhầm và **“Em cần cố gắng gì?”** (gợi ý kèm nút đi thẳng tới bài luyện) |
| 🃏 Học từ vựng | thẻ từ có emoji, bấm để lật + **đọc phát âm** (giọng trình duyệt) |
| 📝 Làm bài | 6 câu trắc nghiệm theo chủ đề hoặc “Luyện từ khó”; chấm ngay, nghe đáp án, màn kết quả; **ghi vào tiến độ** để Góc của em và thầy cô/phụ huynh thấy |
| 🤖 Gia sư AI | chat hỏi nghĩa từ, xin gợi ý ôn bài, nói khi thấy khó; câu có dấu hiệu nguy hiểm → tạo cảnh báo vàng cho cán bộ tâm lý |
| ⏰ Lịch của em | **bé tự đặt việc cho robot, mỗi loại một màn cấu hình riêng:** ⏰ báo thức (giờ + âm chuông 🐦🔔🎵🥁 nghe thử + mức to + câu gọi dậy + báo lại 0/5/10′), 📚 nhắc học (câu rủ + số phút), 💧 uống nước (mỗi 60/90/120′, xem trước số lần/ngày), 🤸 vận động (động tác), 🌟 khen (kiểu khen), 🌙 đi ngủ (lời chúc), 😄 mặt vui (chọn biểu cảm), 🃏 ôn từ (chọn chủ đề + dạng bài); và các **lịch phụ huynh tạo có ⭐ “bé chọn được”** (hiện tự động thành ô để bé chọn giờ/ngày). Bật-tắt, xoá lịch của mình |
| 🎮 Chơi với robot | xem mặt robot lớp mình, bảo robot đổi **biểu cảm** / đánh thức (không lái bánh xe, không nói tự do, không reboot) |
| ⚙️ Cài đặt của em | avatar, mục tiêu ngày (5/10/15 từ), chữ to, tên robot gọi em, sáng/tối |

**Bé tự đặt lịch — giới hạn an toàn:** (1) chỉ bé nào được phụ huynh bật (*Lịch trình → Bé tự đặt lịch cho robot*); (2) chỉ các loại ở bảng trên: bé **chỉ chọn** trong danh sách có sẵn (`bridge/src/kid_defs.json`, nguồn duy nhất; sau khi sửa chạy `node bridge/scripts/gen_kid_defs.mjs` để sinh `web/js/kid-defs.js`) hoặc lịch mẫu ⭐ của phụ huynh (giữ nguyên việc + tên, bé chỉ đổi giờ/ngày); bé không nhập câu tự do; không tự hành/ngủ/dậy/khởi động lại. Lịch phụ huynh **cũ** muốn bé thấy phải tick lại “⭐ bé chọn được”; không tự hành/ngủ/dậy/khởi động lại;
(3) chỉ 06:00–21:00; (4) tối đa 5 lịch/bé; (5) phụ huynh thấy mọi lịch của bé (nhãn “🧒 bé X đặt”), tắt/xoá/**khoá 🔒** (bé không bật lại được). Ép ở 3 lớp: giao diện, Firestore rules (có test), và bridge (`kid_schedule.js`, tự kiểm lại trước khi gửi robot).

Học sinh **không** thấy: lái robot, cài đặt hệ thống, lịch, OTA, danh sách lớp, cảnh báo, dữ liệu bạn khác — do Firestore/RTDB rules ép
(`mineAsStudent`, RTDB chỉ cho `expression`/`wake`), không chỉ do menu.

**Gia sư AI:** DEMO dùng luật đơn giản. Bản thật: web ghi câu hỏi vào `tutor_chats/<studentId>/messages`; dịch vụ `bridge/src/tutor.js` đọc, kiểm tra an toàn, gọi Claude (`claude-haiku-5-5`) và ghi câu trả lời `who:'tutor'` (xem `docs/FIREBASE.md` mục Gia sư AI).
Học sinh tự ghi kết quả bài làm lên Firestore nên em có thể “gian lận” điểm của chính mình; số liệu chính thức vẫn là do robot/gateway ghi.

## Màn hình nhỏ (điện thoại / máy tính bảng)

- Bố cục co giãn: lưới `auto-fit`, `100dvh`, vùng an toàn (tai thỏ), nút ≥ 40 px, d-pad `clamp()`.
- ≤ 820 px: menu trượt từ trái (nút ☰). ≤ 640 px: **mỗi dòng bảng thành một thẻ** (nhãn cột lấy từ `data-label`, do `ui.table` tự gắn).
- Đã kiểm tra tự động: 5 vai trò × mọi màn hình (41 lượt) ở 360 / 768 / 1280 px — không tràn ngang, không lỗi hiển thị.

Trong DEMO có ô **“Xem với vai trò”** trên thanh trên để xem giao diện của quản trị sản phẩm / phụ huynh / bé.

## Vai trò (sản phẩm: robot gia sư AI tại nhà)

Mỗi **nhà** có nhiều bé; robot nhận ra bé đang học bằng **thẻ RFID** (chính) và **giọng nói** (phụ) — xem [`IDENTITY.md`](IDENTITY.md).

| Vai trò | Thấy gì |
|---|---|
| `parent` Phụ huynh | **Quản lý hết trong nhà:** tổng quan + “đang học: bé nào”, lái/vui chơi/cài đặt robot, tự hành, lịch, hội thoại, **các bé & thẻ RFID & đăng ký giọng**, nội dung, bài học, **tiến độ/báo cáo từng bé** (+ xác nhận buổi học robot nhận chưa chắc), **cảnh báo cảm xúc**, riêng tư (xoá lịch sử, nhật ký truy cập) |
| `student` Bé | **Chỉ kết quả của mình** + học: Góc của em, Học từ, Làm bài, Gia sư AI, Chơi với robot (biểu cảm), Cài đặt của em. Không xoá được gì, không xem nhật ký truy cập, không xem cảnh báo |
| `admin` Quản trị sản phẩm | **Chỉ sản phẩm:** Tổng quan sức khoẻ thiết bị, Các robot (đội máy), **OTA & phiên bản**, Pilot/nghiệm thu. **Không** thấy bé, kết quả, hội thoại hay cảnh báo của nhà nào |

Vai trò lấy từ *custom claim* `role` (+ `hid`) của Firebase Auth (gán bằng `bridge/scripts/set_role.mjs`); menu chỉ là tiện lợi —
**quyền thật do Firebase rules ép** (bảng đầy đủ ở `FIREBASE.md` mục 3). Thầy cô / cán bộ tâm lý không còn là vai trò riêng: phụ huynh làm các việc đó cho gia đình mình.

## Các màn hình

### Phase 1 – Cơ bản
| Màn hình | Chức năng | Task |
|---|---|---|
| 🏠 Tổng quan | Mặt robot theo trạng thái, pin, Wi-Fi, chế độ, firmware, RAM, khoảng cách ToF, chống rơi, **sức khoẻ từng module**, phụ đề gần nhất | P1-04, P1-15..18 |
| 🕹️ Lái | 5 nút “giữ để chạy”, thanh tốc độ, phím W A S D/Space, **dừng khẩn cấp luôn hiện**; tự dừng khi thả tay/mất focus/đổi tab | P1-05, P1-08, P1-19 |
| 🎭 Vui chơi | 11 biểu cảm, **robot nói** (TTS + phụ đề ≤ 120 ký tự), đánh thức/ngủ | P1-14..18 |
| ⚙️ Cài đặt | Tốc độ tối đa, âm lượng (≤ 80 %), độ sáng, kiểu/cỡ/khoảng cách mắt, đảo chiều bánh, tên đánh thức, khởi động lại, nhật ký sự kiện | báo cáo 5.2, 5.5 |

### Phase 2 – Hệ thống
| Màn hình | Chức năng | Task |
|---|---|---|
| 🤖 Các robot | Bảng toàn bộ robot (online, pin, phiên bản, chế độ), chọn robot | P2-05 |
| 🧭 Chế độ & tự hành | 3 luồng (từ xa / tự hành / theo lịch); tự khám phá, tuần tra, về trạm sạc; luật an toàn khi mất kết nối; bảng ưu tiên trạng thái | P2-01, 06..09, 18 |
| 🗓️ Lịch trình | Tạo/bật/tắt/xoá lịch lặp (biểu cảm, nói, đánh thức, ngủ, tự hành, bài học); lưu Firebase → đồng bộ microSD | P2-10..13 |
| 💬 Hội thoại | Persona, chủ đề cho phép/chặn, bộ lọc, độ dài; **độ trễ STT/LLM/TTS** so với mục tiêu 2,5 s; lời thoại trực tiếp (mặc định tắt, tắt là xoá) | P2-14..17 |

### Phase 3 – Thương mại
| Màn hình | Chức năng | Task |
|---|---|---|
| ⬆️ Cập nhật OTA | Phiên bản/kênh, bật beta, kiểm tra ngay, thanh tiến trình, danh sách bản phát hành, **thu hồi/khôi phục**, phiên bản toàn đội robot | P3-02, 03, 20 |
| 🧒 Học sinh & thẻ NFC | Danh sách lớp, mã thẻ, **đồng ý của người giám hộ**, xuất CSV | P3-08, 10 |
| 📚 Nội dung tiếng Anh | Chủ đề, từ vựng (+emoji), ngân hàng câu hỏi, phiên bản gói nội dung | P3-04 |
| 🎓 Điều khiển bài học | Hình thức (từ vựng/nghe nói/hỏi đáp/kể chuyện), chủ đề, độ khó, chế độ nhiều em xoay vòng, quy tắc nghiệp vụ | P3-06, 07 |
| 📈 Tiến độ học tập | Số em học, độ chính xác, từ đã học, nhớ sau 7 ngày, từ hay sai, hộp ôn tập, **xuất CSV** | P3-09, G2/G3 |
| 💛 Cảm xúc & cảnh báo | Cảnh báo xanh/vàng/đỏ, banner đỏ chưa xử lý, xử lý + ghi chú, người nhận cảnh báo | P3-11, G4 |
| 👪 Con của tôi | Cổng phụ huynh: tiến độ, buổi học, thông báo, tải CSV | P3-09 |
| 🔐 Riêng tư & nhật ký | Thống kê đồng ý, chính sách lưu giữ, **xoá dữ liệu học sinh**, nhật ký truy cập bất biến, danh mục tuân thủ | P3-10 |
| 🧪 Pilot & nghiệm thu | 11 hạng mục nghiệm thu từ báo cáo, KPI G1–G4, phản hồi người dùng thử | P3-13, 17, 19 |

## Cái gì thật, cái gì chưa

Web đã hoàn chỉnh về **giao diện + luồng dữ liệu phía cloud** (demo chạy đủ mọi chức năng). Một số chức năng cần phần còn lại của hệ thống mới có dữ liệu thật:

| Phụ thuộc | Cần ai làm | Ảnh hưởng màn hình |
|---|---|---|
| Firmware nhận `cmd/say`, `cmd/lesson` (đã có đường vào Convo: `CMD_CONVO_APP`) | Ý + AI team | Vui chơi (nói), Bài học |
| Tự hành `CMD_MOTION_AUTO` (đã có đường vào Motion) | Tâm | Chế độ & tự hành |
| Robot/gateway ghi `sessions`, `vocab_progress`, `alerts` (kèm `guardianUids`) | AI team + Ý | Tiến độ, Cảm xúc, Con của tôi |
| Robot ghi `devices/<id>/convo/lines` (khi bật hiện lời thoại) | Ý | Hội thoại |
| Gói nội dung tải xuống robot | Ý (P3-04) | Nội dung |
| Telemetry thêm `tof`, `cliff`, `lat{stt,llm,tts}`, `auto` | Tâm / Ý | Tổng quan, Hội thoại |
| NFC: robot gửi mã thẻ → tra học sinh offline | Tâm (P3-08) | Học sinh & thẻ |

Tức là: nếu chưa có dữ liệu, màn hình hiện “Chưa có …” chứ không lỗi.

## Thêm một màn hình mới (cho người khác trong nhóm)

1. Tạo `web/js/v-<tên>.js`:
```js
(function () {
  const { h, ui } = MR;
  MR.view({ id: 'tenmoi', title: 'Tên màn hình', icon: '🧩', phase: 2, roles: ['parent'],
    mount(root, ctx) {
      const box = h('div');
      root.append(ui.card('Tiêu đề', box));
      ctx.onDevice((s) => { box.textContent = 'Trạng thái: ' + s.state; });     // nhận trạng thái robot, tự gỡ khi rời màn hình
      ctx.sub(ctx.api.onSchedules(ctx.devId(), (rows) => {/* … */}));          // mọi on*() bọc trong ctx.sub để tự huỷ
    } });
})();
```
2. Thêm `<script src="js/v-<tên>.js"></script>` vào `web/index.html`.
3. Cần dữ liệu mới → thêm hàm vào **cả** `api-demo.js` và `api-firebase.js` (cùng chữ ký; danh sách ở đầu file) + rules trong `firebase/`.

Quy tắc: dùng `h()` (textContent) thay vì `innerHTML` để dữ liệu từ cloud không chèn được HTML (chống XSS); mọi lệnh điều khiển đi qua `api.command` (xem `docs/RULES.md` mục D).
