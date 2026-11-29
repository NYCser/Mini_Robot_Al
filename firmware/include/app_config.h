#pragma once
// ============================================================================
//  app_config.h - hằng số toàn hệ thống. Đổi ở đây, KHÔNG hard-code trong module.
//  Chủ file: Ý (kiến trúc). Module khác muốn thêm hằng số riêng -> đặt trong
//  file config của module mình (vd modules/motion/motion_config.h).
// ============================================================================
#include <stdint.h>

// ---- Phiên bản firmware (semver). Tăng MỖI LẦN phát hành OTA. ----
#define FW_VERSION_MAJOR 0
#define FW_VERSION_MINOR 1
#define FW_VERSION_PATCH 0
#define FW_VERSION       "0.1.0"
#ifndef FW_CHANNEL
#define FW_CHANNEL       "stable"   // "stable" | "beta" (set bởi platformio env)
#endif

// ---- Định danh MQTT ----
#define MQTT_ROOT        "mrobot/v1"        // topic: mrobot/v1/<deviceId>/...
#define DEVICE_ID_PREFIX "mr-"              // deviceId = "mr-" + 4 hex cuối MAC

// ---- An toàn (từ báo cáo mục 5.1, 5.4, 5.6) ----
#define CMD_DEADMAN_MS        400   // quá 400 ms không có lệnh "giữ" -> tự dừng
#define SAFETY_STOP_MAX_MS    100   // dừng động cơ <= 100 ms
#define OBSTACLE_SLOW_CM       30   // giảm tốc
#define OBSTACLE_STOP_CM       10   // dừng
#define BATT_WARN_PCT          20   // cảnh báo
#define BATT_LIMIT_PCT         10   // hạn chế động cơ
#define BATT_OTA_MIN_PCT       30   // không OTA nếu pin dưới mức này

// ---- Timeout trạng thái (ms). 0 = không timeout. Xem core/state_machine.cpp ----
#define TO_IDLE_TO_SLEEP_MS   (60u * 1000u)
#define TO_LISTENING_MS       (8u * 1000u)
#define TO_SPEAKING_MS        (30u * 1000u)
#define TO_OBSTACLE_MS        (2u * 1000u)
#define TO_INTERACTING_MS     (3u * 1000u)
#define TO_BOOT_MS            (8u * 1000u)

// ---- Telemetry ----
#define TELEMETRY_PERIOD_MS   2000
#define HEARTBEAT_PERIOD_MS   10000

// ---- OTA ----
#define OTA_CONFIRM_AFTER_MS  (30u * 1000u) // chạy khỏe liên tục chừng này mới "chốt" bản mới
#define OTA_MAX_BOOT_TRIES    3             // reset quá số lần này khi chưa chốt -> rollback
