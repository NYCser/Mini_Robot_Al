// ============================================================================
//  OTA module (Ý). Luồng chi tiết + sơ đồ: docs/OTA.md
//
//   MQTT nhận manifest ──EVT_OTA_OFFER_SEEN──> Orchestrator ──> [OTA] so phiên bản
//   [OTA] ──EVT_OTA_WANT──> Orchestrator kiểm (Wi-Fi, pin, state IDLE/SLEEP) ──CMD_OTA_GO──> [OTA]
//   [OTA] tải stream -> ghi slot kia -> SHA-256 -> verify chữ ký ECDSA -> set boot -> reboot
//   Boot mới: ota_boot_check() đếm lần boot; chạy khỏe OTA_CONFIRM_AFTER_MS -> ota_confirm()
// ============================================================================
#include "core/module.h"
#include "core/log.h"
#include "app_config.h"
#include "ota_boot.h"
#include "ota_pubkey.h"

#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <esp_ota_ops.h>
#include <esp_task_wdt.h>
#include <mbedtls/sha256.h>
#include <mbedtls/pk.h>
#include <mbedtls/base64.h>

namespace {

struct Offer {
    bool     valid = false;
    char     version[16] = {0};
    char     channel[8]  = {0};
    char     url[320]    = {0};
    char     sha256[65]  = {0};    // hex thường
    char     sig_b64[160] = {0};   // ECDSA DER, base64
    uint32_t size = 0;
};

bool parse_semver(const char* s, int v[3]) { return sscanf(s, "%d.%d.%d", &v[0], &v[1], &v[2]) == 3; }
// >0 nếu a > b
int  cmp_semver(const char* a, const char* b) {
    int x[3] = {0}, y[3] = {0};
    if (!parse_semver(a, x) || !parse_semver(b, y)) return 0;
    for (int i = 0; i < 3; i++) if (x[i] != y[i]) return x[i] - y[i];
    return 0;
}
void hex(const uint8_t* d, size_t n, char* out) {
    static const char* H = "0123456789abcdef";
    for (size_t i = 0; i < n; i++) { out[2*i] = H[d[i] >> 4]; out[2*i+1] = H[d[i] & 15]; }
    out[2*n] = 0;
}

}  // namespace

class OtaModule : public Module {
public:
    const ModuleConfig& config() const override {
        static const ModuleConfig c = { "ota", MOD_OTA, 10240, 3, 0, 500, false };
        return c;
    }

    bool begin() override {
        String bad;
        if (ota_take_rollback_report(bad)) {
            LOGE("OTA", "đã rollback, phiên bản hỏng: %s", bad.c_str());
            bus::publish_u8(MOD_OTA, EVT_OTA_ROLLED_BACK, 0);
        }
        return true;
    }

    void onCommand(Msg& m) override {
        switch (m.type) {
            case CMD_STATE_CHANGED: state_ = (State)m.p.state.to; break;
            case EVT_OTA_OFFER_SEEN: {                       // orchestrator chuyển manifest từ MQTT
                if (m.flags & MSG_FLAG_BLOB) { parse_offer((const char*)m.p.blob.ptr); bus::blob_free(m); }
                evaluate();
                break;
            }
            case CMD_OTA_OFFER: evaluate(); break;           // "kiểm tra ngay" từ web
            case CMD_OTA_GO:    run_update(); break;
            case CMD_OTA_ABORT:
                busy_ = false;
                retry_at_ = millis() + (m.p.u8[0] == OTAERR_BUSY ? 30000 : 10 * 60000);
                if (m.p.u8[0] != OTAERR_BUSY) bus::publish_u8(MOD_OTA, EVT_OTA_FAILED, m.p.u8[0]);
                break;
            default: break;
        }
    }

    void tick() override {
        uint32_t now = millis();
        // Thử lại định kỳ khi có bản mới mà trước đó bận
        if (offer_.valid && !busy_ && retry_at_ && now >= retry_at_ &&
            (state_ == ST_IDLE || state_ == ST_SLEEP)) { retry_at_ = 0; evaluate(); }

        // Xác nhận bản mới chạy khỏe
        if (!confirmed_ && ota_is_pending() && now > OTA_CONFIRM_AFTER_MS) {
            SystemSnapshot s = sys_snapshot();
            bool healthy = s.wifi_up && s.mqtt_up && s.state != ST_ERROR;
            for (int i = 1; i < MOD_COUNT && healthy; i++)
                if (module_started((ModuleId)i) && module_health((ModuleId)i) == HEALTH_FAILED) healthy = false;
            if (healthy) {
                ota_confirm(); confirmed_ = true;
                LOGI("OTA", "bản %s được xác nhận", FW_VERSION);
                bus::publish_u8(MOD_OTA, EVT_OTA_CONFIRMED, 0);
            }
        }
    }

private:
    Offer  offer_;
    State  state_ = ST_BOOT;
    bool   busy_ = false, confirmed_ = false;
    uint32_t retry_at_ = 0;

    void parse_offer(const char* json) {
        JsonDocument d;
        if (deserializeJson(d, json)) { LOGW("OTA", "manifest không phải JSON"); return; }
        Offer o;
        strlcpy(o.version, d["version"] | "", sizeof(o.version));
        strlcpy(o.channel, d["channel"] | "stable", sizeof(o.channel));
        strlcpy(o.url,     d["url"] | "", sizeof(o.url));
        strlcpy(o.sha256,  d["sha256"] | "", sizeof(o.sha256));
        strlcpy(o.sig_b64, d["sig"] | "", sizeof(o.sig_b64));
        o.size = d["size"] | 0;
        int tmp[3];
        if (!parse_semver(o.version, tmp) || !*o.url || strlen(o.sha256) != 64 || !*o.sig_b64 || !o.size) {
            LOGW("OTA", "manifest thiếu trường"); return;
        }
        // Kênh: robot stable chỉ nhận "stable"; robot beta nhận cả hai, lấy bản cao hơn.
        bool beta_robot = sys_snapshot().ota_channel == 1;
        if (!strcmp(o.channel, "beta") && !beta_robot) return;
        if (offer_.valid && cmp_semver(offer_.version, o.version) >= 0) return;   // đã có offer tốt hơn
        o.valid = true; offer_ = o;
        LOGI("OTA", "nhận offer %s (%s)", o.version, o.channel);
    }

    void evaluate() {
        if (!offer_.valid || busy_) return;
        if (cmp_semver(offer_.version, FW_VERSION) <= 0) { offer_.valid = false; return; }  // không lùi/không trùng
        if (ota_is_bad_version(offer_.version)) { LOGW("OTA", "%s từng rollback, bỏ qua", offer_.version); offer_.valid = false; return; }
        busy_ = true;
        retry_at_ = millis() + 60000;                         // nếu Orchestrator không trả lời thì hỏi lại sau 60s
        bus::publish(MOD_OTA, EVT_OTA_WANT);
    }

    void fail(OtaError e, esp_ota_handle_t h = 0) {
        if (h) esp_ota_abort(h);
        LOGE("OTA", "THẤT BẠI code=%d", e);
        busy_ = false; retry_at_ = millis() + 10 * 60000;
        bus::publish_u8(MOD_OTA, EVT_OTA_FAILED, e);
    }

    void run_update() {
        if (!offer_.valid) { fail(OTAERR_BAD_MANIFEST); return; }
        LOGI("OTA", "tải %s -> %s", offer_.version, offer_.url);

        const esp_partition_t* next = esp_ota_get_next_update_partition(nullptr);
        const esp_partition_t* run  = esp_ota_get_running_partition();
        if (!next || !run) { fail(OTAERR_WRITE); return; }

        WiFiClientSecure client;
        client.setInsecure();   // Toàn vẹn + xác thực nguồn do CHỮ KÝ ECDSA bảo đảm (kiểm bên dưới). TODO: pin CA.
        HTTPClient http;
        http.setFollowRedirects(HTTPC_STRICT_FOLLOW_REDIRECTS);
        http.setTimeout(15000);
        if (!http.begin(client, offer_.url)) { fail(OTAERR_HTTP); return; }
        int code = http.GET();
        if (code != 200) { LOGE("OTA", "HTTP %d", code); http.end(); fail(OTAERR_HTTP); return; }
        int total = http.getSize();
        if (total <= 0 || (uint32_t)total != offer_.size || (uint32_t)total > next->size) { http.end(); fail(OTAERR_SIZE); return; }

        esp_ota_handle_t h = 0;
        if (esp_ota_begin(next, total, &h) != ESP_OK) { http.end(); fail(OTAERR_WRITE); return; }

        mbedtls_sha256_context sha; mbedtls_sha256_init(&sha); mbedtls_sha256_starts_ret(&sha, 0);
        WiFiClient* s = http.getStreamPtr();
        uint8_t buf[1460];
        int written = 0, last_pct = -1;
        uint32_t last_data = millis();

        while (written < total) {
            esp_task_wdt_reset();
            int avail = s->available();
            if (avail <= 0) {
                if (!http.connected() || millis() - last_data > 15000) break;
                delay(5); continue;
            }
            int n = s->readBytes(buf, min<int>(avail, sizeof(buf)));
            if (n <= 0) continue;
            last_data = millis();
            if (esp_ota_write(h, buf, n) != ESP_OK) { http.end(); mbedtls_sha256_free(&sha); fail(OTAERR_WRITE, h); return; }
            mbedtls_sha256_update_ret(&sha, buf, n);
            written += n;
            int pct = (int)((int64_t)written * 100 / total);
            if (pct != last_pct && pct % 5 == 0) { last_pct = pct; bus::publish_u8(MOD_OTA, EVT_OTA_PROGRESS, pct); }
        }
        http.end();
        uint8_t digest[32];
        mbedtls_sha256_finish_ret(&sha, digest); mbedtls_sha256_free(&sha);

        if (written != total) { fail(OTAERR_HTTP, h); return; }          // đứt giữa chừng: slot đang chạy vẫn nguyên

        char dhex[65]; hex(digest, 32, dhex);
        if (strcasecmp(dhex, offer_.sha256) != 0) { LOGE("OTA", "sai SHA-256"); fail(OTAERR_HASH, h); return; }
        if (!verify_signature(digest))               { LOGE("OTA", "sai chữ ký");  fail(OTAERR_SIGNATURE, h); return; }

        if (esp_ota_end(h) != ESP_OK) { fail(OTAERR_WRITE); return; }     // kiểm header/CRC image
        ota_mark_pending(run->label, offer_.version);                     // GHI TRƯỚC khi đổi slot
        if (esp_ota_set_boot_partition(next) != ESP_OK) { fail(OTAERR_BOOT_SET); return; }

        LOGI("OTA", "OK -> reboot sang %s (%s)", next->label, offer_.version);
        bus::publish(MOD_OTA, EVT_OTA_DONE);
        delay(1500);
        ESP.restart();
    }

    bool verify_signature(const uint8_t digest[32]) {
        uint8_t sig[96]; size_t sl = 0;
        if (mbedtls_base64_decode(sig, sizeof(sig), &sl, (const uint8_t*)offer_.sig_b64, strlen(offer_.sig_b64)) != 0) return false;
        mbedtls_pk_context pk; mbedtls_pk_init(&pk);
        bool ok = mbedtls_pk_parse_public_key(&pk, (const uint8_t*)OTA_PUBLIC_KEY_PEM, sizeof(OTA_PUBLIC_KEY_PEM)) == 0 &&
                  mbedtls_pk_verify(&pk, MBEDTLS_MD_SHA256, digest, 32, sig, sl) == 0;
        mbedtls_pk_free(&pk);
        return ok;
    }
};

Module* create_ota_module() { return new OtaModule(); }
