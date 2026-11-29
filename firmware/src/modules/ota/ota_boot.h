#pragma once
#include <Arduino.h>
// Cơ chế rollback phần mềm (độc lập sdkconfig, chạy được trên Arduino core):
//   OTA xong -> ghi pending=1,tries=0,prev=<slot cũ>, set boot sang slot mới.
//   Mỗi lần boot khi pending: tries++. Quá OTA_MAX_BOOT_TRIES mà chưa được "confirm" -> quay về slot cũ.
//   Sau OTA_CONFIRM_AFTER_MS chạy khỏe (Wi-Fi + MQTT + module critical OK) -> ota_confirm().
void ota_boot_check();                                  // gọi đầu setup()
void ota_mark_pending(const char* prev_label, const char* new_version);
void ota_confirm();
bool ota_is_pending();
bool ota_take_rollback_report(String& bad_version);     // true 1 lần sau khi vừa rollback
bool ota_is_bad_version(const char* version);           // phiên bản từng bị rollback -> không thử lại
