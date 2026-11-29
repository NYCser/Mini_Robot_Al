// ============================================================================
//  Orchestrator = "bộ não" duy nhất. Nhận MỌI event, chạy state machine, phát CMD.
//  Chủ file: Ý. Người khác KHÔNG sửa logic ở đây; muốn thêm phản ứng cho event của
//  mình -> thêm 1 dòng vào bảng RULES[] bên dưới (PR nhỏ, dễ review).
// ============================================================================
#include "orchestrator.h"
#include "state_machine.h"
#include "module.h"
#include "log.h"
#include "app_config.h"

static StateMachine g_sm;
static SystemSnapshot g_snap = {};
static uint32_t g_last_activity = 0;

// ---------------------------------------------------------------------------
//  Bảng luật: event -> state đích (cause=EVENT, state machine tự kiểm ưu tiên)
// ---------------------------------------------------------------------------
struct Rule { MsgType evt; State to; Cause cause; };
static const Rule RULES[] = {
    // An toàn: luôn thắng (FORCE)
    { EVT_SAFETY_ESTOP,    ST_ERROR,       CAUSE_FORCE },
    { EVT_SAFETY_CLIFF,    ST_OBSTACLE,    CAUSE_FORCE },
    { EVT_SAFETY_OBSTACLE, ST_OBSTACLE,    CAUSE_FORCE },
    // Pin
    { EVT_BATT_LOW,        ST_LOW_BATTERY, CAUSE_EVENT },
    // Tương tác
    { EVT_TOUCH_TAP,       ST_INTERACTING, CAUSE_EVENT },
    { EVT_TOUCH_LONG,      ST_INTERACTING, CAUSE_EVENT },
    { EVT_AUDIO_WAKEWORD,  ST_LISTENING,   CAUSE_EVENT },
    { EVT_AUDIO_VAD_START, ST_LISTENING,   CAUSE_EVENT },
    { EVT_CONVO_REPLY,     ST_SPEAKING,    CAUSE_EVENT },
    // >>> THÊM LUẬT CỦA MODULE MỚI Ở ĐÂY (giữ thứ tự theo nhóm) <<<
};

// Event "xong việc" -> trả state về IDLE
struct DoneRule { MsgType evt; State finished; };
static const DoneRule DONE[] = {
    { EVT_AUDIO_SPEAK_DONE, ST_SPEAKING },
    { EVT_AUDIO_VAD_END,    ST_LISTENING },
    { EVT_SAFETY_CLEAR,     ST_OBSTACLE  },
    { EVT_CHARGER_ON,       ST_LOW_BATTERY },
    { EVT_OTA_FAILED,       ST_UPDATING  },
};

// ---------------------------------------------------------------------------
static Expression expression_for(State s) {
    switch (s) {
        case ST_BOOT: return EXP_BOOT;        case ST_ERROR: return EXP_ERROR;
        case ST_OBSTACLE: return EXP_SURPRISED; case ST_LOW_BATTERY: return EXP_LOW_BATT;
        case ST_UPDATING: return EXP_UPDATING; case ST_CONFIDING: return EXP_COMFORT;
        case ST_LISTENING: return EXP_LISTENING; case ST_SPEAKING: return EXP_SPEAKING;
        case ST_MOVING: return EXP_FOCUS;     case ST_INTERACTING: return EXP_HAPPY;
        case ST_SLEEP: return EXP_SLEEP;      default: return EXP_NORMAL;
    }
}

static void publish_snapshot() {
    g_snap.state = g_sm.cur;
    g_snap.uptime_s = millis() / 1000;
    sys_snapshot_update(g_snap);
}

// Hook gọi mỗi khi đổi state: cập nhật snapshot + phát CMD_STATE_CHANGED cho mọi module.
static void on_transition(State from, State to, Cause cause, uint32_t now) {
    LOGI("SM", "%s -> %s (cause=%d)", state_name(from), state_name(to), cause);
    g_snap.prev_state = from;
    publish_snapshot();

    Msg m; memset(&m, 0, sizeof(m));
    m.type = CMD_STATE_CHANGED; m.src = MOD_CORE; m.ts_ms = now;
    m.p.state.from = from; m.p.state.to = to; m.p.state.cause = cause;
    bus::broadcast(m);

    // Hành vi mặc định theo state (module làm gì thì tuỳ module, đây chỉ là "hãy làm")
    bus::send_u8(MOD_DISPLAY, CMD_DISP_EXPRESSION, expression_for(to));
    if (!state_allows_motion(to)) bus::send(MOD_MOTION, CMD_MOTION_STOP);
    if (to == ST_OBSTACLE || to == ST_ERROR) bus::send_u8(MOD_AUDIO, CMD_AUDIO_CHIME, to == ST_ERROR ? CHIME_ERROR : CHIME_WARN);
    if (to == ST_LOW_BATTERY) { bus::send_u8(MOD_MOTION, CMD_MOTION_LIMIT, 40); g_snap.speed_limit = 40; }
    if (to == ST_ERROR)       { Msg led = {}; led.type = CMD_DISP_LED; led.p.u8[0] = 255; bus::send(MOD_DISPLAY, led); }
}

// ---------------------------------------------------------------------------
//  Lệnh từ mạng/web: kiểm tra điều kiện rồi ĐỔI THÀNH CMD cho module đích.
// ---------------------------------------------------------------------------
static void handle_net_command(Msg& ev) {
    const auto& c = ev.p.cmd;
    switch (c.kind) {
        case NETCMD_DRIVE: {
            if (!g_snap.safety_clear || g_sm.cur == ST_ERROR || g_sm.cur == ST_UPDATING) {
                bus::send(MOD_MOTION, CMD_MOTION_STOP); return;
            }
            if (g_sm.cur == ST_SLEEP) sm_request(g_sm, ST_IDLE, CAUSE_EVENT, millis());
            if (!state_allows_motion(g_sm.cur) && g_sm.cur != ST_IDLE) { return; }
            sm_request(g_sm, ST_MOVING, CAUSE_EVENT, millis());
            Msg m = {}; m.type = CMD_MOTION_DRIVE; m.src = MOD_CORE;
            int16_t lim = g_snap.speed_limit ? g_snap.speed_limit : 100;
            auto clamp = [&](int16_t v) { return (int8_t)constrain(v, -lim, lim); };
            m.p.drive.left = clamp(c.a); m.p.drive.right = clamp(c.b);
            m.p.drive.ttl_ms = c.ttl_ms ? min<uint16_t>(c.ttl_ms, 1000) : CMD_DEADMAN_MS;
            bus::send(MOD_MOTION, m);
            break;
        }
        case NETCMD_STOP:  bus::send(MOD_MOTION, CMD_MOTION_STOP); sm_done(g_sm, ST_MOVING, millis()); break;
        case NETCMD_ESTOP: bus::send(MOD_MOTION, CMD_MOTION_STOP); sm_request(g_sm, ST_ERROR, CAUSE_FORCE, millis()); break;
        case NETCMD_EXPRESSION: bus::send_u8(MOD_DISPLAY, CMD_DISP_EXPRESSION, (uint8_t)c.a); break;
        case NETCMD_MODE:
            g_snap.mode = (RunMode)constrain(c.a, 0, 2); publish_snapshot();
            if (g_snap.mode == MODE_AUTO) bus::send_u8(MOD_MOTION, CMD_MOTION_AUTO, (uint8_t)constrain(c.b, 0, 2));   // b = explore/patrol/dock
            else bus::send(MOD_MOTION, CMD_MOTION_STOP);
            break;
        case NETCMD_WAKE:  if (g_sm.cur == ST_SLEEP) sm_request(g_sm, ST_IDLE, CAUSE_EVENT, millis()); break;
        case NETCMD_SLEEP: sm_request(g_sm, ST_SLEEP, CAUSE_DONE, millis()); break;
        case NETCMD_REBOOT: { Msg sd = {}; sd.type = CMD_SHUTDOWN; bus::broadcast(sd); } delay(300); ESP.restart(); break;
        case NETCMD_OTA_CHECK:       bus::send(MOD_OTA, CMD_OTA_OFFER); break;      // OTA tự hỏi lại manifest
        case NETCMD_OTA_SET_CHANNEL: g_snap.ota_channel = (uint8_t)c.a; publish_snapshot(); break;
    }
    bus::blob_free(ev);
}

// ---------------------------------------------------------------------------
//  OTA: orchestrator là cổng kiểm tra điều kiện (trạng thái + pin) trước khi tải.
// ---------------------------------------------------------------------------
static void handle_ota_want() {
    bool batt_ok = g_snap.charging || g_snap.batt_pct == 255 /*chưa có mạch đo*/ || g_snap.batt_pct >= BATT_OTA_MIN_PCT;
    if (!g_snap.wifi_up)  { LOGW("OTA", "không có Wi-Fi"); bus::send_u8(MOD_OTA, CMD_OTA_ABORT, OTAERR_NO_WIFI); return; }
    if (!batt_ok)         { LOGW("OTA", "pin thấp"); bus::send_u8(MOD_OTA, CMD_OTA_ABORT, OTAERR_BATTERY); return; }
    if (sm_request(g_sm, ST_UPDATING, CAUSE_EVENT, millis())) {
        bus::send(MOD_OTA, CMD_OTA_GO);
    } else {
        // đang bận (nói/chạy/lắng nghe): OTA sẽ hỏi lại sau khi robot IDLE
        bus::send_u8(MOD_OTA, CMD_OTA_ABORT, OTAERR_BUSY);
    }
}

// ---------------------------------------------------------------------------
static void dispatch(Msg& ev) {
    uint32_t now = millis();

    // 1) Cập nhật snapshot từ event thông tin
    switch (ev.type) {
        case EVT_BATT_LEVEL:  g_snap.batt_pct = ev.p.batt.pct; g_snap.charging = ev.p.batt.charging; publish_snapshot(); break;
        case EVT_WIFI_UP:     g_snap.wifi_up = true;  publish_snapshot(); break;
        case EVT_WIFI_DOWN:   g_snap.wifi_up = false; g_snap.mqtt_up = false; publish_snapshot(); break;
        case EVT_NET_UP:      g_snap.mqtt_up = true;  publish_snapshot(); break;
        case EVT_NET_DOWN:    g_snap.mqtt_up = false; publish_snapshot(); break;
        case EVT_STORAGE_READY: g_snap.storage_ok = true; publish_snapshot(); break;
        case EVT_SAFETY_CLEAR:  g_snap.safety_clear = true; publish_snapshot(); break;
        case EVT_SAFETY_CLIFF: case EVT_SAFETY_OBSTACLE: case EVT_SAFETY_ESTOP:
            g_snap.safety_clear = false; publish_snapshot(); break;
        case EVT_BATT_CRITICAL: g_snap.speed_limit = 25; bus::send_u8(MOD_MOTION, CMD_MOTION_LIMIT, 25); publish_snapshot(); break;
        default: break;
    }

    // 2) Mất kết nối điều khiển: dừng động cơ (deadman trong motion đã lo, đây là lớp thứ 2)
    if (ev.type == EVT_NET_DOWN && g_sm.cur == ST_MOVING) bus::send(MOD_MOTION, CMD_MOTION_STOP);

    // 3) Mọi tương tác của người dùng -> reset đồng hồ ngủ
    if (ev.type == EVT_TOUCH_TAP || ev.type == EVT_TOUCH_LONG || ev.type == EVT_AUDIO_WAKEWORD ||
        ev.type == EVT_NET_COMMAND || ev.type == EVT_USER_ACTIVITY) {
        g_last_activity = now;
        if (g_sm.cur == ST_SLEEP) sm_request(g_sm, ST_IDLE, CAUSE_EVENT, now);
        else if (g_sm.cur == ST_IDLE) g_sm.entered_ms = now;     // gia hạn IDLE -> SLEEP
    }

    // 4) Luật cố định
    for (auto& r : RULES) if (r.evt == ev.type) { sm_request(g_sm, r.to, r.cause, now); break; }
    for (auto& d : DONE)  if (d.evt == ev.type) { sm_done(g_sm, d.finished, now); }

    // 5) Event có xử lý riêng
    switch (ev.type) {
        case EVT_NET_COMMAND: case EVT_WEBUI_COMMAND: handle_net_command(ev); return;   // handle_* đã free blob
        case EVT_OTA_OFFER_SEEN: bus::send(MOD_OTA, ev); return;                          // chuyển nguyên blob
        case CMD_NET_PUBLISH_EVT: bus::send(MOD_MQTT, ev); return;                         // module (vd Convo) nhờ MQTT đăng who/session/progress; blob chuyển nguyên
        case EVT_NET_APP:      ev.type = CMD_CONVO_APP;      bus::send(MOD_CONVO, ev);     return;
        case EVT_NET_CONFIG:   ev.type = CMD_STORAGE_CONFIG; bus::send(MOD_STORAGE, ev); return;
        case EVT_NET_SCHEDULE: ev.type = CMD_SCHED_RELOAD;   bus::send(MOD_SCHEDULER, ev); return;
        case EVT_OTA_WANT:    handle_ota_want(); break;
        case EVT_OTA_PROGRESS: bus::send_u8(MOD_DISPLAY, CMD_DISP_PROGRESS, ev.p.u8[0]); break;
        case EVT_MODULE_FAULT: {
            const ModuleConfig* cfg = nullptr; (void)cfg;
            // module critical hỏng => ERROR. (danh sách critical nằm trong ModuleConfig; đơn giản: Safety/Motion/Power)
            if (ev.p.fault.code == HEALTH_FAILED &&
                (ev.p.fault.module == MOD_SAFETY || ev.p.fault.module == MOD_MOTION)) {
                sm_request(g_sm, ST_ERROR, CAUSE_FORCE, now);
            }
            break;
        }
        case EVT_NET_UP: case EVT_STORAGE_READY:
            if (g_sm.cur == ST_BOOT) sm_request(g_sm, ST_IDLE, CAUSE_DONE, now);
            break;
        default: break;
    }

    // 6) Chuyển tiếp event ra cloud (telemetry sự kiện) — MQTT module tự lọc loại nào cần gửi
    if (!(ev.flags & MSG_FLAG_BLOB)) bus::send(MOD_MQTT, ev);   // event có blob không forward (blob chỉ 1 chủ)
    bus::blob_free(ev);
}

static void orchestrator_task(void*) {
    uint32_t last_tick = 0, last_hb = 0;
    for (;;) {
        Msg ev;
        if (bus::recv_event(ev, 50)) dispatch(ev);
        uint32_t now = millis();
        if (now - last_tick >= 50) { last_tick = now; sm_tick(g_sm, now); }
        if (now - last_hb >= 1000) { last_hb = now; publish_snapshot(); }
    }
}

void orchestrator_start() {
    g_snap.batt_pct = 255; g_snap.safety_clear = true; g_snap.speed_limit = 100; g_snap.mode = MODE_REMOTE;
    g_snap.ota_channel = (strcmp(FW_CHANNEL, "beta") == 0) ? 1 : 0;
    sm_init(g_sm, on_transition, millis());
    publish_snapshot();
    xTaskCreatePinnedToCore(orchestrator_task, "orch", 6144, nullptr, 8, nullptr, 1);
}
