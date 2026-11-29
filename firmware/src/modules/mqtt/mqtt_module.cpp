// ============================================================================
//  MQTT module (Ý). Cầu nối DUY NHẤT giữa bus nội bộ và mạng. Topic/payload: docs/MQTT_TOPICS.md
//  Module khác không biết MQTT tồn tại -> đổi giao thức sau này chỉ sửa file này.
// ============================================================================
#include "core/module.h"
#include "core/log.h"
#include "app_config.h"
#include <WiFi.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include <esp_system.h>
#if __has_include("secrets.h")
#include "secrets.h"
#endif

class MqttModule : public Module {
public:
    const ModuleConfig& config() const override {
        static const ModuleConfig c = { "mqtt", MOD_MQTT, 8192, 4, 0, 20, false };
        return c;
    }

    bool begin() override {
        uint64_t mac = ESP.getEfuseMac();
        snprintf(id_, sizeof(id_), DEVICE_ID_PREFIX "%02x%02x", (uint8_t)(mac >> 32), (uint8_t)(mac >> 40));
        snprintf(base_, sizeof(base_), MQTT_ROOT "/%s", id_);
        client_.setClient(net_);
        client_.setServer(MQTT_HOST, MQTT_PORT);
        client_.setBufferSize(1536);
        client_.setKeepAlive(15);
        client_.setCallback([](char* t, uint8_t* p, unsigned int n) { self_->onMessage(t, p, n); });
        self_ = this;
        LOGI("MQTT", "deviceId=%s", id_);
        return true;
    }

    // Event từ Orchestrator (đã lọc) -> đẩy lên cloud
    void onCommand(Msg& m) override {
        if (!client_.connected()) { bus::blob_free(m); return; }
        char t[96], j[160];
        switch (m.type) {
            case CMD_STATE_CHANGED:
                topic(t, "state");
                snprintf(j, sizeof(j), "{\"state\":\"%s\",\"prev\":\"%s\",\"ts\":%lu}",
                         state_name((State)m.p.state.to), state_name((State)m.p.state.from), (unsigned long)millis());
                client_.publish(t, j, true);                       // retained: web mở lên là thấy ngay
                break;
            case EVT_OTA_PROGRESS:
                topic(t, "ota/progress"); snprintf(j, sizeof(j), "{\"pct\":%u}", m.p.u8[0]); client_.publish(t, j); break;
            case EVT_OTA_DONE: case EVT_OTA_FAILED: case EVT_OTA_ROLLED_BACK: case EVT_OTA_CONFIRMED:
                topic(t, "ota/status");
                snprintf(j, sizeof(j), "{\"ev\":\"%s\",\"code\":%u,\"fw\":\"%s\"}", ota_name(m.type), m.p.u8[0], FW_VERSION);
                client_.publish(t, j, true); break;
            case CMD_NET_PUBLISH_EVT: {                                // who | session | progress (xem events.h)
                if (!(m.flags & MSG_FLAG_BLOB) || !m.p.blob.ptr) break;
                JsonDocument d; if (deserializeJson(d, (const char*)m.p.blob.ptr)) break;
                const char* k = d["k"] | "";
                if (strcmp(k, "who") && strcmp(k, "session") && strcmp(k, "progress")) break;   // danh sách trắng
                d.remove("k"); char buf[512]; size_t n = serializeJson(d, buf, sizeof(buf));
                if (n >= sizeof(buf) - 1) break;
                topic(t, k); client_.publish(t, (const uint8_t*)buf, n, false); break;
            }
            case EVT_BATT_LEVEL: case EVT_MODULE_RECOVER: break;   // telemetry đã có
            default: break;
        }
        // Event quan trọng -> topic event
        switch (m.type) {
            case EVT_SAFETY_ESTOP: case EVT_SAFETY_CLIFF: case EVT_SAFETY_OBSTACLE: case EVT_BATT_LOW:
            case EVT_BATT_CRITICAL: case EVT_MODULE_FAULT: case EVT_TOUCH_TAP: case EVT_AUDIO_WAKEWORD:
                topic(t, "event");
                snprintf(j, sizeof(j), "{\"type\":%u,\"src\":%u,\"v\":%d,\"ms\":%lu}", m.type, m.src, (int)m.p.i32[0], (unsigned long)m.ts_ms);
                client_.publish(t, j);
                break;
            default: break;
        }
        bus::blob_free(m);
    }

    void tick() override {
        bool wifi = WiFi.status() == WL_CONNECTED;
        if (!wifi) { if (up_) setUp(false); return; }
        if (!client_.connected()) {
            if (up_) setUp(false);
            uint32_t now = millis();
            if (now >= next_try_) {
                next_try_ = now + backoff_;
                if (connect()) { backoff_ = 1000; setUp(true); }
                else backoff_ = min<uint32_t>(backoff_ * 2, 30000);   // lùi dần, tối đa 30s
            }
            return;
        }
        client_.loop();
        uint32_t now = millis();
        if (now - last_tele_ >= TELEMETRY_PERIOD_MS) { last_tele_ = now; telemetry(); }
    }

    Health health() override { return (WiFi.status() == WL_CONNECTED && !client_.connected()) ? HEALTH_DEGRADED : HEALTH_OK; }

private:
    static MqttModule* self_;
    WiFiClient net_; PubSubClient client_;
    char id_[12], base_[40];
    bool up_ = false; uint32_t next_try_ = 0, backoff_ = 1000, last_tele_ = 0;

    void topic(char* out, const char* suffix) { snprintf(out, 96, "%s/%s", base_, suffix); }
    static const char* ota_name(uint16_t t) {
        return t == EVT_OTA_DONE ? "done" : t == EVT_OTA_FAILED ? "failed" : t == EVT_OTA_ROLLED_BACK ? "rolled_back" : "confirmed";
    }

    void setUp(bool v) {
        up_ = v;
        bus::publish(MOD_MQTT, v ? EVT_NET_UP : EVT_NET_DOWN);
        if (v) LOGI("MQTT", "đã kết nối"); else LOGW("MQTT", "mất kết nối");
    }

    bool connect() {
        char will[96]; topic(will, "status");
        if (!client_.connect(id_, MQTT_USER, MQTT_PASS, will, 1, true, "{\"online\":false}")) return false;
        char t[96];
        topic(t, "status");
        char j[160]; snprintf(j, sizeof(j), "{\"online\":true,\"fw\":\"%s\",\"ch\":\"%s\",\"id\":\"%s\"}", FW_VERSION, FW_CHANNEL, id_);
        client_.publish(t, j, true);
        topic(t, "cmd/#");            client_.subscribe(t, 0);
        topic(t, "config/set");       client_.subscribe(t, 1);
        topic(t, "schedule/set");     client_.subscribe(t, 1);
        snprintf(t, sizeof(t), MQTT_ROOT "/_all/ota/offer/+"); client_.subscribe(t, 1);   // offer chung mọi robot
        topic(t, "ota/offer/+");      client_.subscribe(t, 1);                              // offer riêng robot (canary)
        return true;
    }

    void telemetry() {
        SystemSnapshot s = sys_snapshot();
        JsonDocument d;
        d["state"] = state_name(s.state); d["mode"] = (int)s.mode;
        if (s.batt_pct != 255) d["batt"] = s.batt_pct;
        d["chg"] = s.charging; d["rssi"] = WiFi.RSSI();
        d["heap"] = ESP.getFreeHeap(); d["psram"] = ESP.getFreePsram();
        d["up"] = s.uptime_s; d["fw"] = FW_VERSION; d["ch"] = FW_CHANNEL; d["drop"] = bus::dropped_count();
        uint16_t bad = 0; for (int i = 1; i < MOD_COUNT; i++) if (module_started((ModuleId)i) && module_health((ModuleId)i) != HEALTH_OK) bad |= 1 << i;
        d["unhealthy"] = bad;
        char buf[320]; size_t n = serializeJson(d, buf, sizeof(buf));
        char t[96]; topic(t, "telemetry");
        client_.publish(t, (const uint8_t*)buf, n, false);
    }

    void ack(const char* cmdid, bool ok, const char* err = "") {
        if (!cmdid || !*cmdid) return;
        char t[96], j[160]; topic(t, "ack");
        snprintf(j, sizeof(j), "{\"id\":\"%s\",\"ok\":%s,\"err\":\"%s\"}", cmdid, ok ? "true" : "false", err);
        client_.publish(t, j);
    }

    void netcmd(NetCmdKind k, int a = 0, int b = 0, uint16_t ttl = 0) {
        Msg m; memset(&m, 0, sizeof(m));
        m.type = EVT_NET_COMMAND; m.src = MOD_MQTT; m.ts_ms = millis();
        m.p.cmd.kind = k; m.p.cmd.a = a; m.p.cmd.b = b; m.p.cmd.ttl_ms = ttl;
        bus::publish(MOD_MQTT, m);
    }

    void onMessage(char* topicStr, uint8_t* payload, unsigned int len) {
        String t(topicStr);
        String suffix = t.startsWith(base_) ? t.substring(strlen(base_) + 1) : t.substring(strlen(MQTT_ROOT "/_all/"));
        // Offer OTA: chuyển nguyên JSON
        if (suffix.startsWith("ota/offer/")) {
            String body((const char*)payload, len);
            bus::publish_blob(MOD_MQTT, EVT_OTA_OFFER_SEEN, body.c_str());
            return;
        }
        JsonDocument d;
        if (deserializeJson(d, payload, len)) { ack(nullptr, false, "bad_json"); return; }
        const char* id = d["id"] | "";
        uint16_t ttl = d["ttl"] | 0;

        if      (suffix == "cmd/drive")      netcmd(NETCMD_DRIVE, d["l"] | 0, d["r"] | 0, ttl);
        else if (suffix == "cmd/stop")       netcmd(NETCMD_STOP);
        else if (suffix == "cmd/estop")      netcmd(NETCMD_ESTOP);
        else if (suffix == "cmd/expression") netcmd(NETCMD_EXPRESSION, d["exp"] | 1);
        else if (suffix == "cmd/mode")       netcmd(NETCMD_MODE, d["mode"] | 0);
        else if (suffix == "cmd/wake")       netcmd(NETCMD_WAKE);
        else if (suffix == "cmd/sleep")      netcmd(NETCMD_SLEEP);
        else if (suffix == "cmd/reboot")     netcmd(NETCMD_REBOOT);
        else if (suffix == "cmd/auto") {                    // a=1 (MODE_AUTO), b = 0 explore | 1 patrol | 2 dock
            String k = (const char*)(d["kind"] | "explore");
            netcmd(NETCMD_MODE, 1, k == "patrol" ? 1 : k == "dock" ? 2 : 0);
        }
        else if (suffix == "cmd/say" || suffix == "cmd/lesson" || suffix == "cmd/enroll_voice" || suffix == "cmd/enroll_card") {   // payload JSON đầy đủ -> Convo (blob)
            JsonDocument app; app["t"] = suffix.substring(4);
            for (JsonPair kv : d.as<JsonObject>()) if (strcmp(kv.key().c_str(), "id")) app[kv.key()] = kv.value();
            char buf[640]; size_t n = serializeJson(app, buf, sizeof(buf));
            if (n >= sizeof(buf) - 1) { ack(id, false, "too_long"); return; }
            bus::publish_blob(MOD_MQTT, EVT_NET_APP, buf);
        }
        else if (suffix == "cmd/ota_check")  netcmd(NETCMD_OTA_CHECK);
        else if (suffix == "cmd/ota_channel")netcmd(NETCMD_OTA_SET_CHANNEL, String((const char*)(d["channel"] | "stable")) == "beta" ? 1 : 0);
        else if (suffix == "config/set" || suffix == "schedule/set") {
            String body((const char*)payload, len);
            bus::publish_blob(MOD_MQTT, suffix == "config/set" ? EVT_NET_CONFIG : EVT_NET_SCHEDULE, body.c_str());
        }
        else { ack(id, false, "unknown_cmd"); return; }
        if (suffix != "cmd/drive") ack(id, true);                           // drive gửi liên tục, không ack
    }
};
MqttModule* MqttModule::self_ = nullptr;
Module* create_mqtt_module() { return new MqttModule(); }
