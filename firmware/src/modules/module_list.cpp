// ============================================================================
//  module_list.cpp - ĐĂNG KÝ MODULE. Mỗi module đúng 1 dòng.
//  Làm xong module của bạn: bỏ comment/đổi enabled=true cho đúng dòng của bạn.
//  Mỗi người chỉ sửa DÒNG CỦA MÌNH -> merge không conflict.
// ============================================================================
#include "core/module.h"

// Mỗi module cung cấp 1 hàm factory (khai báo ở file module tương ứng)
Module* create_motion_module();     // Tâm
Module* create_safety_module();     // Tâm
Module* create_power_module();      // Tâm
Module* create_display_module();    // Khoa
Module* create_audio_module();      // Khoa / Ý
Module* create_touch_module();      // Khoa
Module* create_webui_module();      // Khoa
Module* create_storage_module();    // Khoa
Module* create_wifi_module();       // Ý
Module* create_mqtt_module();       // Ý
Module* create_ota_module();        // Ý
Module* create_scheduler_module();  // Ý (Phase 2)
Module* create_convo_module();      // Ý + AI team

const ModuleEntry MODULE_LIST[] = {
    //  factory                  enabled   owner
    { create_storage_module,     true  },  // Khoa
    { create_wifi_module,        true  },  // Ý
    { create_mqtt_module,        true  },  // Ý
    { create_ota_module,         true  },  // Ý
    { create_power_module,       false },  // Tâm   -> true khi xong P1-04
    { create_motion_module,      false },  // Tâm   -> true khi xong P1-05
    { create_safety_module,      false },  // Tâm   -> true khi xong P1-06/07/08
    { create_display_module,     false },  // Khoa  -> true khi xong P1-15
    { create_audio_module,       false },  // Khoa  -> true khi xong P1-14
    { create_touch_module,       false },  // Khoa  -> true khi xong P1-17
    { create_webui_module,       false },  // Khoa  -> true khi xong P1-19
    { create_scheduler_module,   false },  // Ý     -> Phase 2
    { create_convo_module,       false },  // Ý     -> Phase 1/2
};
const int MODULE_LIST_COUNT = sizeof(MODULE_LIST) / sizeof(MODULE_LIST[0]);
