#include "ota_boot.h"
#include <Preferences.h>
#include <esp_ota_ops.h>
#include <esp_partition.h>
#include "app_config.h"
#include "core/log.h"

static const char* NS = "ota";

void ota_boot_check() {
    Preferences p; p.begin(NS, false);
    if (p.getBool("pending", false)) {
        uint8_t tries = p.getUChar("tries", 0) + 1;
        p.putUChar("tries", tries);
        LOGW("OTA", "bản mới chưa được xác nhận, lần boot thứ %u/%u", tries, OTA_MAX_BOOT_TRIES);
        if (tries > OTA_MAX_BOOT_TRIES) {
            String prev = p.getString("prev", "");
            const esp_partition_t* part = prev.length()
                ? esp_partition_find_first(ESP_PARTITION_TYPE_APP, ESP_PARTITION_SUBTYPE_ANY, prev.c_str()) : nullptr;
            if (part && esp_ota_set_boot_partition(part) == ESP_OK) {
                p.putString("bad", p.getString("ver_new", ""));   // nhớ phiên bản hỏng
                p.putBool("pending", false);
                p.putBool("rolled", true);
                LOGE("OTA", "ROLLBACK về %s", prev.c_str());
                p.end(); delay(100); ESP.restart();
            }
            LOGE("OTA", "không rollback được (slot cũ=%s)", prev.c_str());
        }
    }
    p.end();
}

void ota_mark_pending(const char* prev_label, const char* new_version) {
    Preferences p; p.begin(NS, false);
    p.putString("prev", prev_label); p.putString("ver_new", new_version);
    p.putUChar("tries", 0); p.putBool("pending", true);
    p.end();
}

void ota_confirm() {
    Preferences p; p.begin(NS, false);
    p.putBool("pending", false); p.putUChar("tries", 0);
    p.end();
    esp_ota_mark_app_valid_cancel_rollback();   // vô hại nếu bootloader không bật rollback
}

bool ota_is_pending() { Preferences p; p.begin(NS, true); bool v = p.getBool("pending", false); p.end(); return v; }

bool ota_take_rollback_report(String& bad) {
    Preferences p; p.begin(NS, false);
    bool r = p.getBool("rolled", false);
    if (r) { bad = p.getString("bad", ""); p.putBool("rolled", false); }
    p.end(); return r;
}

bool ota_is_bad_version(const char* version) {
    Preferences p; p.begin(NS, true);
    bool bad = p.getString("bad", "") == version;
    p.end(); return bad;
}
