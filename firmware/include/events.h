#pragma once
// ============================================================================
//  events.h - HỢP ĐỒNG GIỮA CÁC MODULE. Module KHÔNG gọi nhau, chỉ trao đổi Msg.
//
//   Module --EVT_*--> [event queue duy nhất] --> Orchestrator --CMD_*--> Module
//
//  Mỗi module có KHỐI ID RIÊNG (xem bảng). Thêm event/command mới: chỉ thêm
//  vào khối của MÌNH -> không bao giờ conflict khi merge. Cần event liên module
//  mới phải mở PR sửa file này và tag Ý duyệt.
// ============================================================================
#include <stdint.h>

// ---- Định danh module (cũng là chỉ số hộp thư lệnh) ----
enum ModuleId : uint8_t {
    MOD_CORE = 0,      // orchestrator
    MOD_MOTION,        // Tâm  : động cơ, deadman
    MOD_SAFETY,        // Tâm  : cliff + ToF + e-stop (đường dừng khẩn cấp)
    MOD_POWER,         // Tâm  : đo pin, sạc
    MOD_DISPLAY,       // Khoa : OLED, biểu cảm, phụ đề, LED
    MOD_AUDIO,         // Khoa/Ý : loa, mic, VAD
    MOD_TOUCH,         // Khoa : cảm biến chạm
    MOD_WEBUI,         // Khoa : web điều khiển trên robot (LAN)
    MOD_STORAGE,       // Khoa : microSD / LittleFS / NVS config
    MOD_WIFI,          // Ý    : kết nối Wi-Fi, provisioning
    MOD_MQTT,          // Ý    : MQTT <-> bus
    MOD_OTA,           // Ý    : cập nhật firmware
    MOD_SCHEDULER,     // Ý    : lịch trình (Phase 2)
    MOD_CONVO,         // Ý/AI : hội thoại, STT/TTS client
    MOD_COUNT
};

// ---- Loại message ----
//  0x0000-0x00FF : CORE (dùng chung)
//  0x0100-0x01FF : MOTION      0x0200-0x02FF : SAFETY     0x0300-0x03FF : POWER
//  0x0400-0x04FF : DISPLAY     0x0500-0x05FF : AUDIO      0x0600-0x06FF : TOUCH
//  0x0700-0x07FF : WEBUI       0x0800-0x08FF : STORAGE    0x0900-0x09FF : WIFI
//  0x0A00-0x0AFF : MQTT        0x0B00-0x0BFF : OTA        0x0C00-0x0CFF : SCHEDULER
//  0x0D00-0x0DFF : CONVO
//  Quy ước: EVT_* = module -> orchestrator ("việc đã xảy ra").
//           CMD_* = orchestrator -> module  ("hãy làm").
enum MsgType : uint16_t {
    MSG_NONE = 0,

    // ===== CORE =====
    CMD_STATE_CHANGED   = 0x0001,  // p.state {from,to,cause}; gửi TỚI MỌI module
    CMD_SHUTDOWN        = 0x0002,  // chuẩn bị reset/ngủ sâu
    EVT_MODULE_FAULT    = 0x0010,  // p.fault {module, code}; module tự báo lỗi ngoại vi
    EVT_MODULE_RECOVER  = 0x0011,
    EVT_USER_ACTIVITY   = 0x0012,  // bất kỳ tương tác -> reset đồng hồ SLEEP

    // ===== MOTION (Tâm) =====
    CMD_MOTION_DRIVE    = 0x0100,  // p.drive {left,right,ttl_ms} -100..100 %
    CMD_MOTION_STOP     = 0x0101,
    CMD_MOTION_LIMIT    = 0x0102,  // p.u8[0] = % tốc độ tối đa
    CMD_MOTION_AUTO     = 0x0103,  // p.u8[0] = 0 explore, 1 patrol, 2 dock (Phase 2)
    EVT_MOTION_STARTED  = 0x0110,
    EVT_MOTION_STOPPED  = 0x0111,
    EVT_MOTION_DEADMAN  = 0x0112,  // hết ttl, tự dừng

    // ===== SAFETY (Tâm) =====
    EVT_SAFETY_ESTOP    = 0x0200,  // nút / lệnh dừng khẩn cấp
    EVT_SAFETY_CLIFF    = 0x0201,  // mép bàn
    EVT_SAFETY_OBSTACLE = 0x0202,  // p.u16[0] = khoảng cách mm
    EVT_SAFETY_SLOW     = 0x0203,  // vật cản gần: giảm tốc
    EVT_SAFETY_CLEAR    = 0x0204,  // hết nguy hiểm

    // ===== POWER (Tâm) =====
    EVT_BATT_LEVEL      = 0x0300,  // p.batt {pct, mv, charging}
    EVT_BATT_LOW        = 0x0301,  // <= BATT_WARN_PCT
    EVT_BATT_CRITICAL   = 0x0302,  // <= BATT_LIMIT_PCT
    EVT_CHARGER_ON      = 0x0303,
    EVT_CHARGER_OFF     = 0x0304,

    // ===== DISPLAY (Khoa) =====
    CMD_DISP_EXPRESSION = 0x0400,  // p.u8[0] = Expression
    CMD_DISP_SUBTITLE   = 0x0401,  // p.blob = char* (utf8, null-terminated)
    CMD_DISP_PROGRESS   = 0x0402,  // p.u8[0] = 0..100 (dùng cho OTA)
    CMD_DISP_LED        = 0x0403,  // p.u8[0..2] = r,g,b

    // ===== AUDIO =====
    CMD_AUDIO_CHIME     = 0x0500,  // p.u8[0] = Chime
    CMD_AUDIO_VOLUME    = 0x0501,
    CMD_AUDIO_STOP      = 0x0502,
    EVT_AUDIO_VAD_START = 0x0510,
    EVT_AUDIO_VAD_END   = 0x0511,
    EVT_AUDIO_WAKEWORD  = 0x0512,
    EVT_AUDIO_SPEAK_DONE= 0x0513,

    // ===== TOUCH (Khoa) =====
    EVT_TOUCH_TAP       = 0x0600,
    EVT_TOUCH_LONG      = 0x0601,  // xoa đầu (chạm kéo dài)

    // ===== WEBUI (Khoa) =====
    EVT_WEBUI_COMMAND   = 0x0700,  // lệnh từ web LAN, cùng format với EVT_NET_COMMAND

    // ===== STORAGE (Khoa) =====
    CMD_STORAGE_CONFIG  = 0x0810,  // blob JSON cấu hình cần áp dụng/lưu
    EVT_STORAGE_READY   = 0x0800,
    EVT_STORAGE_FAIL    = 0x0801,

    // ===== WIFI (Ý) =====
    EVT_WIFI_UP         = 0x0900,
    EVT_WIFI_DOWN       = 0x0901,
    EVT_WIFI_PROVISION  = 0x0902,  // đang ở chế độ AP cấu hình

    // ===== MQTT (Ý) =====
    EVT_NET_UP          = 0x0A00,  // MQTT connected
    EVT_NET_DOWN        = 0x0A01,
    EVT_NET_COMMAND     = 0x0A10,  // p.cmd {kind, a, b, ttl_ms} (KHÔNG có blob)
    EVT_NET_CONFIG      = 0x0A11,  // blob JSON cấu hình -> Orchestrator chuyển cho Storage
    EVT_NET_SCHEDULE    = 0x0A12,  // blob JSON lịch trình -> Orchestrator chuyển cho Scheduler
    EVT_NET_APP         = 0x0A13,  // blob JSON lệnh ứng dụng {say|lesson}: Orchestrator chuyển cho Convo
    CMD_NET_PUBLISH_EVT = 0x0A20,  // module nhờ MQTT đăng lên cloud: bus::publish_blob(MOD_x, CMD_NET_PUBLISH_EVT, json). json có "k":"who"|"session"|"progress"
                                   //   who      {k,studentId,via:"rfid"|"voice"|"manual",conf:0..1}  (bé nào đang học; studentId=null khi không rõ)
                                   //   session  {k,studentId,via,conf,topic,kind,start,minutes,words,right,wrong}  (hết 1 buổi học)
                                   //   progress {k,studentId,items:[{word,ok}]}  (kết quả từng từ)
                                   //   Hợp đồng đầy đủ: docs/MQTT_TOPICS.md, docs/IDENTITY.md
    CMD_NET_PUBLISH_LOG = 0x0A21,

    // ===== OTA (Ý) =====
    EVT_OTA_OFFER_SEEN  = 0x0B00,  // MQTT nhận thông báo bản mới, p.blob = JSON manifest
    CMD_OTA_OFFER       = 0x0B01,  // orchestrator -> OTA: xem xét manifest (blob)
    EVT_OTA_WANT        = 0x0B02,  // OTA muốn cập nhật -> orchestrator kiểm điều kiện
    CMD_OTA_GO          = 0x0B03,  // orchestrator cho phép tải
    CMD_OTA_ABORT       = 0x0B04,
    EVT_OTA_PROGRESS    = 0x0B10,  // p.u8[0] = %
    EVT_OTA_DONE        = 0x0B11,  // sắp reboot sang bản mới
    EVT_OTA_FAILED      = 0x0B12,  // p.u8[0] = OtaError
    EVT_OTA_ROLLED_BACK = 0x0B13,  // phát hiện boot lỗi -> đã quay về bản cũ
    EVT_OTA_CONFIRMED   = 0x0B14,  // bản mới đã chạy khỏe

    // ===== SCHEDULER (Ý) =====
    CMD_SCHED_RELOAD    = 0x0C00,  // kèm blob JSON lịch mới (hoặc không blob = đọc lại từ storage)
    EVT_SCHED_FIRE      = 0x0C10,  // đến giờ chạy 1 hành động

    // ===== CONVO =====
    EVT_CONVO_TEXT_IN   = 0x0D00,
    EVT_CONVO_REPLY     = 0x0D01,
    EVT_CONVO_ACTION    = 0x0D02,
    CMD_CONVO_APP       = 0x0D10,  // blob JSON {"t":"enroll_voice"|"enroll_card","studentId":..} (đăng ký giọng/thẻ cho bé) | {"t":"say","text":..} | {"t":"lesson","topic":..,"kind":..,"level":..,"students":[..]}
};

// ---- Biểu cảm / âm báo (dùng chung giữa Display, Audio, Orchestrator) ----
enum Expression : uint8_t {
    EXP_BOOT, EXP_NORMAL, EXP_HAPPY, EXP_SAD, EXP_SURPRISED, EXP_FOCUS,
    EXP_LISTENING, EXP_SPEAKING, EXP_SLEEP, EXP_LOW_BATT, EXP_ERROR, EXP_UPDATING,
    EXP_LOVE, EXP_GIGGLE, EXP_ANGRY, EXP_CHEER, EXP_COMFORT,
};
enum Chime : uint8_t { CHIME_BOOT, CHIME_OK, CHIME_WARN, CHIME_HAPPY, CHIME_ERROR };

// ---- Lệnh điều khiển từ mạng/web (kind trong p.cmd) ----
enum NetCmdKind : uint8_t {
    NETCMD_DRIVE = 1,   // a=left(-100..100) b=right ; ttl_ms bắt buộc (deadman)
    NETCMD_STOP,
    NETCMD_ESTOP,
    NETCMD_EXPRESSION,  // a = Expression
    NETCMD_MODE,        // a = 0 remote, 1 auto, 2 schedule
    NETCMD_WAKE,
    NETCMD_SLEEP,
    NETCMD_REBOOT,
    NETCMD_OTA_CHECK,
    NETCMD_OTA_SET_CHANNEL, // a = 0 stable, 1 beta
};

enum OtaError : uint8_t {
    OTAERR_NONE, OTAERR_BAD_MANIFEST, OTAERR_BATTERY, OTAERR_BUSY, OTAERR_NO_WIFI,
    OTAERR_HTTP, OTAERR_SIZE, OTAERR_WRITE, OTAERR_HASH, OTAERR_SIGNATURE,
    OTAERR_BOOT_SET, OTAERR_VERSION,
};

// ---- Message: POD cố định 32 byte để đi qua FreeRTOS queue (copy theo giá trị) ----
struct Msg {
    uint16_t type;       // MsgType
    uint8_t  src;        // ModuleId nguồn
    uint8_t  flags;      // bit0: kèm blob (ptr/len hợp lệ)
    uint32_t ts_ms;      // millis() lúc phát
    union {
        uint8_t  u8[20];
        uint16_t u16[10];
        int32_t  i32[5];
        struct { uint8_t from, to, cause; } state;
        struct { int8_t left, right; uint16_t ttl_ms; } drive;
        struct { uint8_t kind; int16_t a, b; uint16_t ttl_ms; } cmd;
        struct { uint8_t pct; uint16_t mv; uint8_t charging; } batt;
        struct { uint8_t module; uint16_t code; } fault;
        struct { void* ptr; uint16_t len; } blob;   // CHỦ SỞ HỮU chuyển cho bên nhận
    } p;
};
static_assert(sizeof(Msg) <= 32, "Msg phải gọn để copy qua queue");

#define MSG_FLAG_BLOB 0x01
