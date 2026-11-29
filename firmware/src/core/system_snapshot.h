#pragma once
// Ảnh chụp trạng thái hệ thống: CHỈ Orchestrator ghi, mọi module được đọc (copy an toàn).
#include <stdint.h>
#include "state_machine.h"

enum RunMode : uint8_t { MODE_REMOTE = 0, MODE_AUTO, MODE_SCHEDULE };

struct SystemSnapshot {
    State    state;
    State    prev_state;
    RunMode  mode;
    uint8_t  batt_pct;       // 255 = chưa biết
    bool     charging;
    bool     wifi_up;
    bool     mqtt_up;
    bool     storage_ok;
    bool     safety_clear;   // không có vật cản/mép bàn đang kích hoạt
    uint8_t  speed_limit;    // % tối đa hiện hành
    int8_t   rssi;
    uint8_t  ota_channel;    // 0 stable, 1 beta
    uint32_t uptime_s;
};

SystemSnapshot sys_snapshot();   // thread-safe copy
// Chỉ core/orchestrator.cpp được include và dùng hàm này:
void sys_snapshot_update(const SystemSnapshot& s);
