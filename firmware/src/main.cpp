// ============================================================================
//  main.cpp - KHÔNG chứa logic. Chỉ: boot check OTA -> bus -> orchestrator -> modules.
//  Thêm module mới: sửa modules/module_list.cpp (KHÔNG sửa file này).
// ============================================================================
#include <Arduino.h>
#include <esp_task_wdt.h>
#include "app_config.h"
#include "core/log.h"
#include "core/event_bus.h"
#include "core/orchestrator.h"
#include "core/module.h"
#include "modules/ota/ota_boot.h"

void setup() {
    Serial.begin(115200);
    delay(200);
    LOGI("MAIN", "Mini Robot FW %s (%s)", FW_VERSION, FW_CHANNEL);

    // 1) Rollback nếu bản mới hỏng. PHẢI chạy đầu tiên, trước mọi phần cứng.
    ota_boot_check();

    // 2) Task watchdog 10s: module nào treo quá lâu -> reset có log.
    esp_task_wdt_init(10, true);

    // 3) Bus -> Orchestrator -> Modules (đúng thứ tự này)
    bus::init();
    orchestrator_start();
    modules_start_all();

    LOGI("MAIN", "khởi động xong, free heap=%u, psram=%u", ESP.getFreeHeap(), ESP.getFreePsram());
}

void loop() {
    // Task Arduino không làm gì; mọi việc nằm trong task của module.
    vTaskDelay(pdMS_TO_TICKS(1000));
}
