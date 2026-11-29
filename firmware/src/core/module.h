#pragma once
// ============================================================================
//  Module = đơn vị code của MỘT người. Mỗi module chạy trong 1 FreeRTOS task riêng
//  do ModuleRunner tạo; người viết chỉ kế thừa class Module và điền 4 hàm.
//
//  Vòng đời:   begin()  ->  loop { nhận CMD (chờ tối đa tickMs) -> onCommand() ; tick() }
//  Quy tắc cứng (xem docs/RULES.md):
//    - KHÔNG gọi hàm của module khác. Muốn báo gì -> bus::publish(...).
//    - KHÔNG block lâu trong tick()/onCommand() (> ~20 ms) trừ module có cấu hình riêng
//      (OTA/Convo có task riêng stack lớn và tự chịu trách nhiệm).
//    - Đọc trạng thái hệ thống qua sys_snapshot(), KHÔNG tự suy ra từ module khác.
// ============================================================================
#include <Arduino.h>
#include "events.h"
#include "event_bus.h"
#include "system_snapshot.h"

enum Health : uint8_t { HEALTH_OK = 0, HEALTH_DEGRADED, HEALTH_FAILED };

struct ModuleConfig {
    const char* name;
    ModuleId    id;
    uint16_t    stack_bytes;   // stack task
    uint8_t     priority;      // FreeRTOS prio (xem bảng trong docs/ARCHITECTURE.md)
    int8_t      core;          // 0, 1, hoặc -1 = bất kỳ
    uint16_t    tick_ms;       // chu kỳ tick() (cũng là timeout chờ lệnh)
    bool        critical;      // true: begin() lỗi -> hệ thống vào ERROR; false: chạy suy giảm
};

class Module {
public:
    virtual ~Module() {}
    virtual const ModuleConfig& config() const = 0;
    // Khởi tạo phần cứng. Trả false nếu ngoại vi hỏng.
    virtual bool   begin() = 0;
    // Nhận lệnh từ Orchestrator. Nhớ bus::blob_free(msg) nếu msg có blob.
    virtual void   onCommand(Msg& msg) = 0;
    // Công việc định kỳ (đọc cảm biến, vẽ khung hình...). Phải trả về nhanh.
    virtual void   tick() {}
    // Tự đánh giá sức khoẻ; Orchestrator hỏi định kỳ và đưa vào telemetry.
    virtual Health health() { return HEALTH_OK; }
};

// Dùng bởi main.cpp / registry
void   modules_start_all();          // begin() + tạo task cho mọi module trong module_list.cpp
Health module_health(ModuleId id);
bool   module_started(ModuleId id);

// Danh sách module: khai báo trong modules/module_list.cpp (mỗi module 1 dòng)
struct ModuleEntry { Module* (*create)(); bool enabled; };
extern const ModuleEntry MODULE_LIST[];
extern const int MODULE_LIST_COUNT;
