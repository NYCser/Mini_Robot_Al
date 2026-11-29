# Luật chơi cho cả nhóm (đọc trước khi commit)

Mục tiêu: **mỗi người code trong thư mục của mình, merge không conflict, hệ thống vẫn chạy khi Ý vắng.**

## A. 12 luật cứng của firmware

1. **Chỉ sửa trong `firmware/src/modules/<module của bạn>/`.** Cần đụng ngoài → xem mục C.
2. **Module không gọi hàm của module khác.** Muốn báo → `bus::publish(MOD_xxx, EVT_xxx)`. Muốn biết trạng thái → `sys_snapshot()`.
   *Ngoại lệ duy nhất:* `safety` gọi `motion_hard_stop()` để đạt ≤ 100 ms (rồi vẫn publish event).
3. **Chân GPIO chỉ khai báo trong `include/pinmap.h`.** Không viết số chân trong code module.
4. **Không hằng số “ma thuật”.** Ngưỡng/timeout dùng chung → `app_config.h`; riêng module → `<module>_config.h` trong thư mục bạn.
5. **`tick()` và `onCommand()` không block quá ~20 ms.** Không `delay()` dài, không `while(!xong)`. Việc chậm → state machine nhỏ trong module hoặc task phụ của chính module.
6. **Không `malloc/new` trong vòng lặp nóng**; cấp phát một lần ở `begin()`. Buffer lớn (âm thanh, khung hình) → PSRAM (`ps_malloc`).
7. **Không `Serial.print` rải rác.** Dùng `LOGI/LOGW/LOGE("TAG", ...)` từ `core/log.h`.
8. **Blob phải được free.** Nhận `Msg` có blob → `bus::blob_free(m)` (hàm này an toàn kể cả khi không có blob; `onCommand` mẫu luôn gọi cuối hàm).
9. **Đừng tự đổi state.** Chỉ Orchestrator đổi state. Muốn robot vào/thoát một trạng thái → publish event; cần luật mới → mục C.
10. **Báo lỗi ngoại vi bằng `health()` hoặc `begin()` trả `false`**, không tự `ESP.restart()`. Hệ thống sẽ chạy suy giảm hoặc vào ERROR (báo cáo 5.7).
11. **Mất mạng không được làm hỏng chức năng cục bộ** (báo cáo 3.2, 6): chuyển động, biểu cảm, cảm ứng, bài đã tải phải chạy offline.
12. **Mọi lệnh điều khiển từ ngoài phải có hạn dùng (`ttl_ms`).** Không có `ttl` hợp lệ → dùng 400 ms.

## B. Thêm module mới (5 bước, không đụng file người khác)

1. Tạo `src/modules/<tên>/<tên>_module.cpp` (copy từ khung có sẵn).
2. Đặt `ModuleConfig` (tên, id, stack, prio, core, tick, critical) – bảng prio ở `ARCHITECTURE.md` mục 2.3.
3. Nếu cần ModuleId mới: thêm **một dòng** vào `enum ModuleId` trong `events.h` (trước `MOD_COUNT`).
4. Thêm **một dòng** `Module* create_<tên>_module();` và một dòng vào `MODULE_LIST[]` trong `module_list.cpp`.
5. `enabled = true` khi module đã chạy ổn trên board.

## C. Khi cần sửa file dùng chung (PR riêng, gắn Ý duyệt)

| Cần gì | Sửa ở đâu | Cách làm an toàn |
|---|---|---|
| Event/command mới | `events.h` | Chỉ thêm vào **khối ID của module bạn** (0xNN00–0xNNFF). Không đổi/xoá ID đang có. |
| Đổi chân | `pinmap.h` | Sửa + cập nhật bảng ở `ARCHITECTURE.md` mục 2.5. |
| Robot phản ứng với event của bạn (đổi state) | `orchestrator.cpp` | Thêm **1 dòng** vào bảng `RULES[]` hoặc `DONE[]`. |
| Thêm tham số telemetry | `mqtt_module.cpp::telemetry()` + `docs/MQTT_TOPICS.md` | Chỉ **thêm** trường, không đổi tên. |
| State mới | `state_machine.cpp` + test | Phải thêm test trong `test/test_state_machine.cpp`. |

## D. Thêm lệnh điều khiển mới từ web (đi qua 5 nơi, theo thứ tự)

```
web/js/app.js            api.command(id, 'dance', {...})            (UI)
firebase/database.rules.json   thêm 'dance' vào regex cmd_queue      (quyền)
bridge/src/topics.js     thêm vào CMD_WHITELIST + validateCommand    (kiểm tra tham số)
firmware mqtt_module.cpp  nhánh suffix == "cmd/dance" → netcmd(...)   (MQTT → bus)
firmware events.h        thêm NETCMD_DANCE; orchestrator.cpp xử lý    (bus → module)
```

Lệnh nào không đi đủ 5 nơi sẽ bị chặn ở nơi thiếu (đây là chủ ý, để không ai gửi được lệnh tuỳ ý xuống robot).

## E. Git & quy trình

- Nhánh: `feat/<module>-<việc>` (vd `feat/motion-pwm`), một PR = một việc. `main` luôn build được.
- **Trước khi mở PR:** `cd firmware && pio run -e robot` phải pass; `./test/run_host_tests.sh` pass; nếu đụng bridge: `cd bridge && npm test`.
- Commit nhỏ, thông điệp có prefix module: `motion: thêm ramp tăng tốc`.
- Không commit: `include/secrets.h`, `*.pem` private, `serviceAccount.json`, `.pio/`, `node_modules/` (đã có `.gitignore`).
- Đánh dấu code chưa xong bằng `TODO(tên):`; chưa test trên board ghi rõ trong mô tả PR.

## F. Định nghĩa “xong” của một module

- [ ] `begin()` phát hiện ngoại vi hỏng và trả `false` (thử rút dây).
- [ ] Có log `LOGI` khi khởi động và `LOGW/LOGE` khi lỗi.
- [ ] Đạt tiêu chí nghiệm thu của task trong xlsx (vd P1-05: dừng ≤ 100 ms).
- [ ] Chạy khi **không có Wi-Fi** (nếu module cần chạy offline).
- [ ] Không làm tăng `drop` (số msg rớt) trong telemetry.
- [ ] Chạy 1 giờ liên tục không treo, heap không giảm dần.
- [ ] Đã đổi `enabled = true` trong `module_list.cpp`.

## G. Quy tắc phiên bản & phát hành

- Version dạng semver `a.b.c` trong `app_config.h`. **Chỉ Ý (hoặc người được giao) phát hành OTA.**
- Phát hành theo thứ tự: build → `beta` cho 1–2 robot (`--devices`) → `beta` cả kênh → `stable`.
  Chi tiết: [`OTA.md`](OTA.md) mục 5.
- Không đổi `partitions.csv` sau khi đã có robot ngoài thực địa (không thể sửa qua OTA).
