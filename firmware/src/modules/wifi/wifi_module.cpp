// WiFi module (Ý, task P1-11). Hiện tại: kết nối từ NVS / secrets.h, tự nối lại, báo event.
// TODO P1-11: chế độ AP "MiniRobot-XXXX" + trang chọn Wi-Fi + lưu NVS (provisioning).
#include "core/module.h"
#include "core/log.h"
#include "app_config.h"
#include <WiFi.h>
#include <Preferences.h>
#if __has_include("secrets.h")
#include "secrets.h"
#endif
#ifndef WIFI_DEFAULT_SSID
#define WIFI_DEFAULT_SSID ""
#define WIFI_DEFAULT_PASS ""
#endif

class WifiModule : public Module {
public:
    const ModuleConfig& config() const override {
        static const ModuleConfig c = { "wifi", MOD_WIFI, 4096, 2, 0, 250, false };
        return c;
    }
    bool begin() override {
        Preferences p; p.begin("wifi", true);
        ssid_ = p.getString("ssid", WIFI_DEFAULT_SSID);
        pass_ = p.getString("pass", WIFI_DEFAULT_PASS);
        p.end();
        WiFi.mode(WIFI_STA);
        WiFi.setAutoReconnect(true);
        WiFi.setSleep(false);                 // giảm trễ lệnh điều khiển (<150ms)
        if (ssid_.length()) WiFi.begin(ssid_.c_str(), pass_.c_str());
        else bus::publish(MOD_WIFI, EVT_WIFI_PROVISION);
        return true;
    }
    void onCommand(Msg& m) override { bus::blob_free(m); }
    void tick() override {
        bool up = WiFi.status() == WL_CONNECTED;
        if (up != up_) {
            up_ = up;
            if (up) LOGI("WIFI", "kết nối %s ip=%s", WiFi.SSID().c_str(), WiFi.localIP().toString().c_str()); else LOGW("WIFI", "mất kết nối");
            bus::publish(MOD_WIFI, up ? EVT_WIFI_UP : EVT_WIFI_DOWN);
        }
    }
    Health health() override { return up_ ? HEALTH_OK : HEALTH_DEGRADED; }   // mất Wi-Fi = suy giảm, không phải lỗi
private:
    String ssid_, pass_; bool up_ = false;
};
Module* create_wifi_module() { return new WifiModule(); }
