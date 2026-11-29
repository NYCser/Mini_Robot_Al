#pragma once
// State machine THUẦN C++ (không phụ thuộc Arduino/FreeRTOS) -> test được trên PC.
// Quy tắc theo BAOCAO mục 4.2. Chỉ Orchestrator được gọi sm_*; module khác chỉ nhận
// CMD_STATE_CHANGED hoặc đọc sys_snapshot().
#include <stdint.h>
#include <stddef.h>

enum State : uint8_t {
    ST_BOOT = 0, ST_ERROR, ST_OBSTACLE, ST_LOW_BATTERY, ST_UPDATING,
    ST_CONFIDING, ST_LISTENING, ST_SPEAKING, ST_LESSON, ST_MOVING,
    ST_INTERACTING, ST_PROGRAM, ST_IDLE, ST_SLEEP, ST_COUNT
};

// Lý do chuyển trạng thái
enum Cause : uint8_t {
    CAUSE_EVENT = 0,   // có sự kiện: chỉ đi nếu ưu tiên mới >= ưu tiên hiện tại
    CAUSE_DONE,        // module báo xong việc của state hiện tại -> được xuống ưu tiên thấp
    CAUSE_TIMEOUT,     // hết thời gian chờ -> được xuống ưu tiên thấp
    CAUSE_FORCE,       // an toàn / lỗi: luôn thắng (chỉ Orchestrator dùng cho safety)
};

const char*   state_name(State s);
uint8_t       state_priority(State s);      // 1 = cao nhất, 0 = chỉ lúc BOOT
uint32_t      state_timeout_ms(State s);    // 0 = không timeout
State         state_timeout_target(State s);

typedef void (*SmHook)(State from, State to, Cause cause, uint32_t now_ms);

struct StateMachine {
    State    cur;
    uint32_t entered_ms;
    SmHook   hook;
    struct Log { State from, to; Cause cause; uint32_t t; } log[32];  // vòng nhật ký
    uint8_t  log_head, log_count;
};

void  sm_init(StateMachine& m, SmHook hook, uint32_t now_ms);
// Trả true nếu đã chuyển. Từ chối trả false (không phải lỗi).
bool  sm_request(StateMachine& m, State to, Cause cause, uint32_t now_ms);
// Module xong việc state `finished` -> về IDLE (chỉ hiệu lực nếu đang đúng ở `finished`).
bool  sm_done(StateMachine& m, State finished, uint32_t now_ms);
// Gọi định kỳ (~50-100 ms) để xử lý timeout.
bool  sm_tick(StateMachine& m, uint32_t now_ms);
// Có cho phép robot chạy động cơ ở state này không?
bool  state_allows_motion(State s);
