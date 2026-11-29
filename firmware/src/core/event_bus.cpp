#include "event_bus.h"
#include <freertos/queue.h>
#include <string.h>

namespace bus {

static QueueHandle_t g_events = nullptr;
static QueueHandle_t g_cmd[MOD_COUNT] = {nullptr};
static volatile uint32_t g_dropped = 0;

void init() {
    g_events = xQueueCreate(48, sizeof(Msg));
    for (int i = 1; i < MOD_COUNT; i++) g_cmd[i] = xQueueCreate(16, sizeof(Msg));
}

static inline void stamp(Msg& m, ModuleId src, MsgType t) {
    memset(&m, 0, sizeof(m));
    m.type = t; m.src = src; m.ts_ms = millis();
}

bool publish(ModuleId src, const Msg& m) {
    Msg c = m; c.src = src; c.ts_ms = millis();
    if (xQueueSend(g_events, &c, 0) != pdTRUE) {
        g_dropped++;
        if (c.flags & MSG_FLAG_BLOB) free(c.p.blob.ptr);
        return false;
    }
    return true;
}
bool publish(ModuleId src, MsgType type) { Msg m; stamp(m, src, type); return publish(src, m); }
bool publish_u8(ModuleId src, MsgType type, uint8_t a) {
    Msg m; stamp(m, src, type); m.p.u8[0] = a; return publish(src, m);
}
bool publish_blob(ModuleId src, MsgType type, const char* json) {
    Msg m; stamp(m, src, type);
    uint16_t n = 0; char* p = blob_dup(json, &n);
    if (!p) return false;
    m.flags |= MSG_FLAG_BLOB; m.p.blob.ptr = p; m.p.blob.len = n;
    return publish(src, m);
}
bool publish_from_isr(ModuleId src, MsgType type) {
    Msg m; memset(&m, 0, sizeof(m)); m.type = type; m.src = src;
    BaseType_t woken = pdFALSE;
    bool ok = xQueueSendFromISR(g_events, &m, &woken) == pdTRUE;
    if (!ok) g_dropped++;
    if (woken) portYIELD_FROM_ISR();
    return ok;
}

bool send(ModuleId dst, const Msg& m) {
    if (dst == MOD_CORE || dst >= MOD_COUNT || !g_cmd[dst]) return false;
    Msg c = m; c.ts_ms = millis();
    if (xQueueSend(g_cmd[dst], &c, 0) != pdTRUE) {
        g_dropped++;
        if (c.flags & MSG_FLAG_BLOB) free(c.p.blob.ptr);
        return false;
    }
    return true;
}
bool send(ModuleId dst, MsgType type) { Msg m; stamp(m, MOD_CORE, type); return send(dst, m); }
bool send_u8(ModuleId dst, MsgType type, uint8_t a) {
    Msg m; stamp(m, MOD_CORE, type); m.p.u8[0] = a; return send(dst, m);
}
void broadcast(const Msg& m) {
    // Broadcast chỉ dùng cho message KHÔNG có blob (blob chỉ có 1 chủ).
    for (int i = 1; i < MOD_COUNT; i++) send((ModuleId)i, m);
}

bool recv_event(Msg& out, uint32_t timeout_ms) {
    return xQueueReceive(g_events, &out, pdMS_TO_TICKS(timeout_ms)) == pdTRUE;
}
bool recv_cmd(ModuleId self, Msg& out, uint32_t timeout_ms) {
    return xQueueReceive(g_cmd[self], &out, pdMS_TO_TICKS(timeout_ms)) == pdTRUE;
}

char* blob_dup(const char* s, uint16_t* out_len) {
    if (!s) return nullptr;
    size_t n = strlen(s);
    if (n > 4096) n = 4096;                       // giới hạn payload
    char* p = (char*)malloc(n + 1);
    if (!p) return nullptr;
    memcpy(p, s, n); p[n] = 0;
    if (out_len) *out_len = (uint16_t)n;
    return p;
}
void blob_free(Msg& m) {
    if ((m.flags & MSG_FLAG_BLOB) && m.p.blob.ptr) { free(m.p.blob.ptr); m.p.blob.ptr = nullptr; m.flags &= ~MSG_FLAG_BLOB; }
}
uint32_t dropped_count() { return g_dropped; }

}  // namespace bus
