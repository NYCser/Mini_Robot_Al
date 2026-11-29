#include "state_machine.h"
#include "app_config.h"

struct StateInfo {
    const char* name;
    uint8_t     prio;        // 1 = cao nhất
    uint32_t    timeout_ms;  // 0 = không
    State       timeout_to;
};

// Bảng theo BAOCAO mục 4.1. UPDATING là bổ sung (xem docs/OTA.md).
static const StateInfo K[ST_COUNT] = {
    /* BOOT        */ {"BOOT",        0, TO_BOOT_MS,          ST_IDLE},
    /* ERROR       */ {"ERROR",       1, 0,                   ST_ERROR},
    /* OBSTACLE    */ {"OBSTACLE",    1, TO_OBSTACLE_MS,      ST_IDLE},
    /* LOW_BATTERY */ {"LOW_BATTERY", 2, 0,                   ST_LOW_BATTERY},
    /* UPDATING    */ {"UPDATING",    2, 0,                   ST_UPDATING},  // thoát bằng DONE/reboot
    /* CONFIDING   */ {"CONFIDING",   3, 60u * 1000u,         ST_IDLE},
    /* LISTENING   */ {"LISTENING",   4, TO_LISTENING_MS,     ST_IDLE},
    /* SPEAKING    */ {"SPEAKING",    4, TO_SPEAKING_MS,      ST_IDLE},
    /* LESSON      */ {"LESSON",      5, 10u * 60u * 1000u,   ST_IDLE},
    /* MOVING      */ {"MOVING",      6, 10u * 1000u,         ST_IDLE},
    /* INTERACTING */ {"INTERACTING", 6, TO_INTERACTING_MS,   ST_IDLE},
    /* PROGRAM     */ {"PROGRAM",     7, 5u * 60u * 1000u,    ST_IDLE},
    /* IDLE        */ {"IDLE",        8, TO_IDLE_TO_SLEEP_MS, ST_SLEEP},
    /* SLEEP       */ {"SLEEP",       9, 0,                   ST_SLEEP},
};

const char* state_name(State s)          { return s < ST_COUNT ? K[s].name : "?"; }
uint8_t     state_priority(State s)      { return s < ST_COUNT ? K[s].prio : 255; }
uint32_t    state_timeout_ms(State s)    { return s < ST_COUNT ? K[s].timeout_ms : 0; }
State       state_timeout_target(State s){ return s < ST_COUNT ? K[s].timeout_to : ST_IDLE; }

bool state_allows_motion(State s) {
    switch (s) {
        case ST_MOVING: case ST_IDLE: case ST_SLEEP: case ST_INTERACTING:
        case ST_PROGRAM: case ST_LESSON: case ST_LOW_BATTERY: return true;  // LOW_BATT: orchestrator giới hạn tốc độ
        default: return false;   // BOOT, ERROR, OBSTACLE, UPDATING, CONFIDING, LISTENING, SPEAKING
    }
}

void sm_init(StateMachine& m, SmHook hook, uint32_t now_ms) {
    m.cur = ST_BOOT; m.entered_ms = now_ms; m.hook = hook;
    m.log_head = 0; m.log_count = 0;
}

static void enter(StateMachine& m, State to, Cause c, uint32_t now) {
    State from = m.cur;
    m.cur = to; m.entered_ms = now;
    m.log[m.log_head] = {from, to, c, now};
    m.log_head = (m.log_head + 1) % 32;
    if (m.log_count < 32) m.log_count++;
    if (m.hook) m.hook(from, to, c, now);
}

// Điều kiện vào riêng của từng state (guard)
static bool guard(const StateMachine& m, State to) {
    switch (to) {
        case ST_UPDATING: return m.cur == ST_IDLE || m.cur == ST_SLEEP;  // không cập nhật khi đang nói/chạy/lo âu
        case ST_BOOT:     return false;                                  // BOOT chỉ lúc bật nguồn
        default:          return true;
    }
}

bool sm_request(StateMachine& m, State to, Cause cause, uint32_t now) {
    if (to == m.cur || to >= ST_COUNT) return false;
    if (cause == CAUSE_FORCE) { enter(m, to, cause, now); return true; }
    if (!guard(m, to)) return false;
    // BOOT chỉ đi tiếp được sang IDLE (xong) hoặc ERROR
    if (m.cur == ST_BOOT) {
        if (to != ST_IDLE && to != ST_ERROR) return false;
        enter(m, to, cause, now); return true;
    }
    if (cause == CAUSE_DONE || cause == CAUSE_TIMEOUT) { enter(m, to, cause, now); return true; }
    // CAUSE_EVENT: ưu tiên mới phải cao hơn hoặc bằng (số nhỏ hơn hoặc bằng)
    if (state_priority(to) <= state_priority(m.cur)) { enter(m, to, cause, now); return true; }
    return false;
}

bool sm_done(StateMachine& m, State finished, uint32_t now) {
    if (m.cur != finished) return false;
    // ERROR không tự hết bằng DONE: phải do orchestrator xử lý hồi phục (FORCE/EVENT)
    if (finished == ST_ERROR || finished == ST_BOOT) return false;
    enter(m, ST_IDLE, CAUSE_DONE, now);
    return true;
}

bool sm_tick(StateMachine& m, uint32_t now) {
    uint32_t to = state_timeout_ms(m.cur);
    if (!to) return false;
    if ((uint32_t)(now - m.entered_ms) < to) return false;
    State tgt = state_timeout_target(m.cur);
    if (tgt == m.cur) return false;
    enter(m, tgt, CAUSE_TIMEOUT, now);
    return true;
}
