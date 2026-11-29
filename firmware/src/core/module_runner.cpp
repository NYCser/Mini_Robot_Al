// Tạo task cho từng module, bọc try/health, nuôi task watchdog. Người dùng KHÔNG sửa file này.
#include "module.h"
#include <esp_task_wdt.h>
#include "log.h"

static Module* g_mod[MOD_COUNT] = {nullptr};
static bool    g_started[MOD_COUNT] = {false};
static volatile Health g_health[MOD_COUNT];

static SemaphoreHandle_t g_snap_mx = nullptr;
static SystemSnapshot    g_snap = {};
SystemSnapshot sys_snapshot() {
    SystemSnapshot s;
    if (g_snap_mx) xSemaphoreTake(g_snap_mx, portMAX_DELAY);
    s = g_snap;
    if (g_snap_mx) xSemaphoreGive(g_snap_mx);
    return s;
}
void sys_snapshot_update(const SystemSnapshot& s) {
    if (!g_snap_mx) g_snap_mx = xSemaphoreCreateMutex();
    xSemaphoreTake(g_snap_mx, portMAX_DELAY); g_snap = s; xSemaphoreGive(g_snap_mx);
}

Health module_health(ModuleId id) { return id < MOD_COUNT ? g_health[id] : HEALTH_FAILED; }
bool   module_started(ModuleId id) { return id < MOD_COUNT && g_started[id]; }

static void module_task(void* arg) {
    Module* m = (Module*)arg;
    const ModuleConfig& c = m->config();
    esp_task_wdt_add(nullptr);                       // task WDT: module treo -> reset có kiểm soát
    uint32_t last_health = 0;
    for (;;) {
        Msg msg;
        if (bus::recv_cmd(c.id, msg, c.tick_ms)) {      // chờ lệnh tối đa tick_ms
            do { m->onCommand(msg); } while (bus::recv_cmd(c.id, msg, 0));   // rồi xả hết hàng đợi
        }
        m->tick();
        uint32_t now = millis();
        if (now - last_health > 1000) {
            last_health = now;
            Health h = m->health();
            if (h != g_health[c.id]) {
                g_health[c.id] = h;
                Msg ev; memset(&ev, 0, sizeof(ev));
                ev.type = (h == HEALTH_OK) ? EVT_MODULE_RECOVER : EVT_MODULE_FAULT;
                ev.p.fault.module = c.id; ev.p.fault.code = h;
                bus::publish(c.id, ev);
            }
        }
        esp_task_wdt_reset();
    }
}

void modules_start_all() {
    for (int i = 0; i < MODULE_LIST_COUNT; i++) {
        if (!MODULE_LIST[i].enabled) continue;
        Module* m = MODULE_LIST[i].create();
        const ModuleConfig& c = m->config();
        g_mod[c.id] = m;
        bool ok = m->begin();
        g_health[c.id] = ok ? HEALTH_OK : HEALTH_FAILED;
        LOGI("MOD", "%-10s begin: %s", c.name, ok ? "OK" : "FAIL");
        if (!ok) {
            Msg ev; memset(&ev, 0, sizeof(ev));
            ev.type = EVT_MODULE_FAULT; ev.p.fault.module = c.id; ev.p.fault.code = HEALTH_FAILED;
            bus::publish(c.id, ev);
            if (c.critical) continue;           // critical hỏng: không chạy task, orchestrator sẽ vào ERROR
        }
        BaseType_t r = (c.core < 0)
            ? xTaskCreate(module_task, c.name, c.stack_bytes, m, c.priority, nullptr)
            : xTaskCreatePinnedToCore(module_task, c.name, c.stack_bytes, m, c.priority, nullptr, c.core);
        g_started[c.id] = (r == pdPASS);
        if (r != pdPASS) LOGE("MOD", "%s: không tạo được task (thiếu RAM?)", c.name);
    }
}
