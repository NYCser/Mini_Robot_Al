// Chạy trên PC:  cd firmware && ./test/run_host_tests.sh
#include <cassert>
#include <cstdio>
#include "core/state_machine.h"
#include "app_config.h"

static int hooks = 0;
static void hook(State, State, Cause, uint32_t) { hooks++; }
#define CHECK(x) do { if(!(x)) { printf("FAIL line %d: %s\n", __LINE__, #x); return 1; } } while(0)

int main() {
    StateMachine m; uint32_t t = 0;
    sm_init(m, hook, t);
    CHECK(m.cur == ST_BOOT);
    CHECK(!sm_request(m, ST_MOVING, CAUSE_EVENT, t));          // BOOT chỉ sang IDLE/ERROR
    CHECK(sm_request(m, ST_IDLE, CAUSE_DONE, t));
    CHECK(sm_request(m, ST_MOVING, CAUSE_EVENT, t));           // ưu tiên 6 cao hơn IDLE(8)
    CHECK(!sm_request(m, ST_SLEEP, CAUSE_EVENT, t));           // không xuống thấp bằng event
    CHECK(sm_request(m, ST_OBSTACLE, CAUSE_EVENT, t));         // an toàn cắt ngang
    CHECK(!sm_request(m, ST_MOVING, CAUSE_EVENT, t));          // MOVING(6) < OBSTACLE(1): từ chối
    t += TO_OBSTACLE_MS; CHECK(sm_tick(m, t)); CHECK(m.cur == ST_IDLE);   // hết timeout -> IDLE

    // Ưu tiên bằng nhau được phép: LISTENING <-> SPEAKING
    CHECK(sm_request(m, ST_LISTENING, CAUSE_EVENT, t));
    CHECK(sm_request(m, ST_SPEAKING, CAUSE_EVENT, t));
    CHECK(!sm_request(m, ST_LESSON, CAUSE_EVENT, t));          // LESSON(5) thấp hơn SPEAKING(4)
    CHECK(sm_done(m, ST_SPEAKING, t)); CHECK(m.cur == ST_IDLE);
    CHECK(!sm_done(m, ST_SPEAKING, t));                        // đã rời state đó

    // CONFIDING không bị trò chơi/di chuyển ngắt
    CHECK(sm_request(m, ST_CONFIDING, CAUSE_EVENT, t));
    CHECK(!sm_request(m, ST_LESSON, CAUSE_EVENT, t));
    CHECK(!sm_request(m, ST_MOVING, CAUSE_EVENT, t));
    CHECK(sm_request(m, ST_OBSTACLE, CAUSE_FORCE, t));         // ...nhưng an toàn thì có
    sm_done(m, ST_OBSTACLE, t);

    // IDLE lâu -> SLEEP; chạm đánh thức
    t += TO_IDLE_TO_SLEEP_MS; CHECK(sm_tick(m, t)); CHECK(m.cur == ST_SLEEP);
    CHECK(sm_request(m, ST_INTERACTING, CAUSE_EVENT, t));

    // UPDATING chỉ vào được từ IDLE/SLEEP
    sm_done(m, ST_INTERACTING, t);
    CHECK(sm_request(m, ST_UPDATING, CAUSE_EVENT, t));
    CHECK(!sm_request(m, ST_LISTENING, CAUSE_EVENT, t));       // LISTENING(4) thấp hơn UPDATING(2)
    CHECK(sm_request(m, ST_ERROR, CAUSE_FORCE, t));            // lỗi/an toàn vẫn cắt được OTA
    CHECK(!sm_done(m, ST_ERROR, t));                           // ERROR không tự DONE
    CHECK(sm_request(m, ST_IDLE, CAUSE_FORCE, t));             // orchestrator hồi phục có chủ đích

    // UPDATING bị từ chối khi đang nói
    CHECK(sm_request(m, ST_SPEAKING, CAUSE_EVENT, t));
    CHECK(!sm_request(m, ST_UPDATING, CAUSE_EVENT, t));

    CHECK(m.log_count > 0 && hooks > 0);
    printf("state machine: ALL PASS (%d transitions)\n", hooks);
    return 0;
}
