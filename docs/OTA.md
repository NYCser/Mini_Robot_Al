# Thiết kế OTA (task P3-02, P3-03, P3-20 · chủ: Ý)

Yêu cầu gốc (báo cáo 5.7): *OTA qua Wi-Fi, có kênh chính thức & thử nghiệm; chỉ chạy bản mới sau khi kiểm tra chữ ký/băm;
tự quay về bản cũ nếu khởi động lỗi; không cập nhật khi pin dưới ngưỡng; hiển thị “đang cập nhật, đừng tắt”;
nghiệm thu: OTA 20 lần liên tiếp không hỏng, rút nguồn giữa chừng vẫn khởi động lại được bản cũ.*

Code: `firmware/src/modules/ota/` (`ota_module.cpp`, `ota_boot.cpp`, `ota_pubkey.h`) · `tools/ota/publish.mjs` · `bridge/src/index.js` (`syncOffers`).

## 1. Tổng quan luồng

```mermaid
sequenceDiagram
  autonumber
  actor Dev as Ý (người phát hành)
  participant Tool as tools/ota/publish.mjs
  participant ST as Firebase Storage
  participant FS as Firestore<br/>firmware_releases
  participant BR as bridge
  participant MQ as MQTT broker
  participant R as Robot (ota_module)
  participant O as Orchestrator

  Dev->>Tool: --bin firmware.bin --version 0.2.0 --channel beta
  Tool->>Tool: SHA-256 + ký ECDSA P-256 (khoá riêng)
  Tool->>ST: upload .bin (URL có token)
  Tool->>FS: ghi manifest {version, url, sha256, sig, size, status:active}
  FS-->>BR: onSnapshot
  BR->>MQ: retain mrobot/v1/_all/ota/offer/beta
  MQ-->>R: offer (khi robot online / vừa kết nối)
  R->>R: version > hiện tại? kênh hợp lệ? không phải bản từng rollback?
  R->>O: EVT_OTA_WANT
  O->>O: Wi-Fi OK? pin ≥ 30% (hoặc đang sạc)? state IDLE/SLEEP?
  O->>R: CMD_OTA_GO (state → UPDATING, OLED "đang cập nhật")
  R->>ST: HTTPS GET (stream)
  loop từng 1460 B
    R->>R: esp_ota_write(slot kia) + SHA-256 tăng dần
  end
  R->>R: hash == manifest? chữ ký ECDSA hợp lệ? esp_ota_end OK?
  R->>R: ghi NVS pending=1, prev=<slot cũ> → set boot sang slot mới
  R->>R: reboot
  Note over R: Boot bản mới: ota_boot_check() đếm lần boot
  R->>R: chạy khỏe 30 s (Wi-Fi + MQTT + module critical OK) → ota_confirm()
  R->>MQ: ota/status {ev:"confirmed"}
```

## 2. Bố cục flash (16 MB) – `firmware/partitions.csv`

| Phân vùng | Kích thước | Dùng cho |
|---|---|---|
| `nvs` | 20 KB | cấu hình, cờ OTA (`pending/tries/prev/bad`) |
| `otadata` | 8 KB | bootloader biết slot nào đang chạy |
| `app0` / `app1` | **4 MB × 2** | hai slot firmware (A/B) – đang chạy A thì ghi B |
| `storage` | ~8 MB | LittleFS: web trên robot, bài học, âm thanh |
| `coredump` | 64 KB | dấu vết crash |

Firmware hiện ~0,9 MB → dư chỗ cho wake word/model. **Bảng phân vùng không cập nhật qua OTA**:
chốt trước khi giao robot ra ngoài; nếu buộc phải đổi thì nạp lại bằng USB.

## 3. An toàn & toàn vẹn

### 3.1 Ký số (ECDSA P-256 + SHA-256)
- Khoá riêng: do người phát hành giữ **offline** (không vào git, không lên Firebase). Khoá công khai nhúng trong firmware (`ota_pubkey.h`).
- Robot tự tính SHA-256 khi tải, so với manifest, rồi `mbedtls_pk_verify` chữ ký DER trên hash đó. Sai một trong hai → bỏ, **không bao giờ** đổi slot.
- Hệ quả: dù kẻ xấu dựng server giả, sửa Firestore, hay có link Storage, **không thể** nạp firmware lạ. (Giả định khoá riêng không lộ.)
- Đã kiểm: chữ ký Node (`publish.mjs`) được `openssl dgst -verify` chấp nhận (`tools/ota/test/sign.test.js`) – cùng định dạng mbedtls đọc.
- ⚠ Cặp khoá trong repo là **khoá DEV**. Tạo khoá production trước khi phát hành thật (mục 6).

### 3.2 Điều kiện cho phép cập nhật (Orchestrator quyết, không phải module OTA)
| Điều kiện | Nguồn |
|---|---|
| Wi-Fi đang nối | `sys_snapshot().wifi_up` |
| Pin ≥ 30 % hoặc đang sạc (chưa có mạch đo pin thì cho qua) | `BATT_OTA_MIN_PCT` |
| State là IDLE hoặc SLEEP (không đang nói/nghe/chạy/tâm sự) | `guard()` của `ST_UPDATING` |
| Phiên bản mới **lớn hơn** hiện tại, chưa từng bị rollback | `cmp_semver`, `ota_is_bad_version` |

Bận thì OTA im lặng thử lại sau 30 s; lỗi thật thì chờ 10 phút (tránh bão thử lại).
Trong lúc cập nhật vẫn có an toàn: `EVT_SAFETY_*` dùng `CAUSE_FORCE` cắt được `UPDATING`; OTA báo `EVT_OTA_FAILED` → state về IDLE.

### 3.3 Rollback (không phụ thuộc cấu hình bootloader)

```
Sau OTA:   NVS {pending=1, tries=0, prev="app0", ver_new="0.2.0"}   rồi set_boot(slot mới)
Mỗi boot:  nếu pending: tries++
              tries > 3  →  set_boot(prev), bad="0.2.0", pending=0, reboot   (ROLLBACK)
Chạy khỏe 30 s  →  pending=0 (CONFIRM) + esp_ota_mark_app_valid_cancel_rollback()
```
- Bản mới crash/treo/WDT/rút nguồn **trước khi được xác nhận** đều làm tăng `tries` → tối đa 3 lần rồi tự về bản cũ.
- “Khỏe” = Wi-Fi + MQTT lên + không module nào `HEALTH_FAILED` + không ở ERROR. Nghĩa là bản mới còn **nhận được OTA tiếp theo** – đây là điều quan trọng nhất (tránh “brick từ xa”).
- Phiên bản đã rollback được nhớ (`bad`) → robot không thử lại đúng bản đó; phải phát hành bản `a.b.c+1`.
- Sau rollback, robot phát `ota/status {ev:"rolled_back"}` để web/nhóm biết.

### 3.4 Ma trận sự cố (đối chiếu nghiệm thu “rút nguồn giữa chừng vẫn khởi động được bản cũ”)

| Sự cố | Điều gì xảy ra | Kết quả |
|---|---|---|
| Rút nguồn / reset **khi đang tải** | slot kia ghi dở, `otadata` chưa đổi | boot lại **bản cũ**, OTA thử lại sau |
| Đứt Wi-Fi giữa chừng | `written != total` → `esp_ota_abort`, báo `OTAERR_HTTP` | giữ bản cũ, thử lại sau 10 phút |
| File hỏng / bị sửa | SHA-256 khác manifest → `OTAERR_HASH` | giữ bản cũ |
| Manifest + file đều bị thay (kẻ tấn công) | chữ ký sai → `OTAERR_SIGNATURE` | giữ bản cũ |
| `size` không khớp slot / HTTP ≠ 200 | `OTAERR_SIZE` / `OTAERR_HTTP` | giữ bản cũ |
| Rút nguồn **ngay sau** set_boot, trước khi chạy | boot bản mới, `tries=1` | tiếp tục (xác nhận sau 30 s) |
| Bản mới boot-loop / treo | `tries` vượt 3 | **rollback tự động** |
| Bản mới chạy được nhưng mất Wi-Fi/MQTT | không đạt “khỏe” → không confirm → mỗi lần reset `tries++` | rollback sau 3 lần reset |
| Hết pin giữa chừng | như rút nguồn | bản cũ |

## 4. Manifest (Firestore `firmware_releases/<ver>-<channel>` và payload MQTT offer)

```json
{
  "version": "0.2.0", "channel": "beta",
  "url": "https://firebasestorage.googleapis.com/v0/b/…/o/firmware%2Fbeta%2Fmini-robot-0.2.0.bin?alt=media&token=…",
  "sha256": "9f2c…(64 hex)", "sig": "MEUCIQ…(base64 DER)", "size": 934120,
  "notes": "…", "status": "active", "rollout": {}
}
```
MQTT chỉ chuyển 6 trường (`version, channel, url, sha256, sig, size`).

## 5. Quy trình phát hành

| Bước | Lệnh | Ý nghĩa |
|---|---|---|
| 1. Tăng version | sửa `FW_VERSION*` trong `app_config.h` | semver, phải lớn hơn bản đang chạy |
| 2. Build | `cd firmware && pio run -e robot` (beta: `-e robot_beta`) | file: `.pio/build/<env>/firmware.bin` (**app image**, không phải bản “merged”) |
| 3. Canary | `node tools/ota/publish.mjs … --channel beta --devices mr-a1b2` | chỉ 1–2 robot nhận (topic riêng từng robot) |
| 4. Quan sát | web → Cài đặt → thấy `confirmed`; telemetry ổn 1 giờ | |
| 5. Mở rộng | phát hành version kế tiếp (vd `0.2.1`) **không** có `--devices` | robot bật “nhận bản beta” đều nhận (canary chỉ mở rộng bằng bản mới, không sửa bản cũ) |
| 6. Stable | build `-e robot` (kênh `stable` nhúng trong binary), `--channel stable` | mọi robot nhận |
| 7. Thu hồi | Web (admin) đặt `status: revoked` → bridge xoá offer retained | robot chưa tải sẽ không tải nữa. Robot đã cài **không** tự lùi → phát bản `+1` đã sửa |

Ví dụ đầy đủ:
```bash
cd tools/ota && npm i
export GOOGLE_APPLICATION_CREDENTIALS=~/keys/serviceAccount.json FIREBASE_STORAGE_BUCKET=<project>.appspot.com
node publish.mjs --bin ../../firmware/.pio/build/robot_beta/firmware.bin --version 0.2.0 \
     --channel beta --key ~/keys/ota_prod_private.pem --pub keys/prod_public.pem \
     --notes "Thêm biểu cảm" --devices mr-a1b2          # bỏ --devices khi mở rộng
node publish.mjs … --dry-run                               # chỉ in manifest, không upload
```
Tool từ chối: file không phải app image ESP32 (byte đầu ≠ 0xE9), version trùng, kênh sai, chữ ký không khớp `--pub`.

Kênh: robot `stable` chỉ nhận offer `stable`; robot `beta` (bật bằng nút trên web, lệnh `ota_channel`) nhận cả hai và lấy bản **cao hơn**.
Lưu ý: lựa chọn kênh hiện giữ trong RAM (snapshot) → mất khi reset. **TODO(Ý)**: lưu vào NVS ở `storage`.

## 6. Tạo khoá production (làm một lần, trước khi giao robot)

```bash
openssl ecparam -name prime256v1 -genkey -noout -out ota_prod_private.pem   # CẤT OFFLINE, sao lưu 2 nơi
openssl ec -in ota_prod_private.pem -pubout -out ota_prod_public.pem
# dán nội dung ota_prod_public.pem vào firmware/src/modules/ota/ota_pubkey.h rồi build + nạp USB
```
Mất khoá riêng = không thể phát hành OTA nữa (phải nạp USB lại toàn bộ). Lộ khoá riêng = kẻ xấu ký được firmware → phải thay khoá bằng USB.
Cho phép xoay khoá về sau: nhúng 2 khoá công khai và chấp nhận một trong hai (chưa làm).

## 7. Việc còn lại / giới hạn đã biết (trung thực)

- **Chưa chạy trên phần cứng.** Firmware biên dịch thành công (`pio run -e robot`, flash 22 %, RAM 14 %), logic state machine test trên PC, ký/kiểm chữ ký test Node↔OpenSSL.
  Phần OTA tải/ghi/rollback **cần thử trên board thật**: kịch bản nghiệm thu 20 lần liên tiếp + rút nguồn ở các mốc 10 %, 50 %, 99 %.
- TLS đang `setInsecure()` (không kiểm chứng chỉ máy chủ) vì tính toàn vẹn/xác thực nguồn đã do chữ ký đảm bảo; vẫn nên pin CA của `firebasestorage.googleapis.com` (TODO).
- **Chống hạ cấp (anti-rollback):** robot từ chối version ≤ hiện tại, nhưng chưa có bộ đếm ở eFuse. Chấp nhận được cho giai đoạn này.
- **Secure Boot + Flash Encryption** của ESP32-S3: đề xuất bật cho bản thương mại (Phase 3). Bật là **không đảo ngược** → thử trên 1 board trước; khi bật, khoá ký OTA vẫn riêng với khoá secure boot.
- OTA hiện chỉ cho firmware. Nội dung học (từ vựng/ảnh/âm thanh) sẽ là gói dữ liệu riêng vào LittleFS (cùng cơ chế manifest + chữ ký) – chưa làm.
- Hai robot chung `_all` offer: nếu muốn nhóm theo lớp/đợt, thêm topic `ota/offer` theo nhóm (cơ chế `rollout.devices` đã đủ cho canary).
- Tải đồng loạt nhiều robot cùng lúc có thể nghẽn Wi-Fi lớp: thêm trễ ngẫu nhiên 0–5 phút trước khi `EVT_OTA_WANT` (TODO).
