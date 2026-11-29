// ============================================================================
//  Power module   |   Chủ: Tâm   |   Task timeline: P1-03, P1-04
//
//  Đo pin (ADC chia áp / INA219), lọc median, đổi %. Publish EVT_BATT_LEVEL định kỳ, EVT_BATT_LOW (<=20%), EVT_BATT_CRITICAL (<=10%), EVT_CHARGER_ON/OFF.
//
//  ĐÂY LÀ KHUNG. Viết code của bạn trong file này (và thêm file khác trong thư mục này).
//  Đọc docs/RULES.md trước. Không sửa file ngoài thư mục modules/power/ (trừ pinmap.h/events.h qua PR).
// ============================================================================
#include "core/module.h"
#include "core/log.h"
#include "app_config.h"
#include "pinmap.h"

class PowerModule : public Module {
public:
    const ModuleConfig& config() const override {
        //                                     name   id        stack  prio core tick_ms critical
        static const ModuleConfig c = { "power", MOD_POWER, 3072, 3, 1, 500, false };
        return c;
    }

    bool begin() override {
        // TODO(Tâm): khởi tạo phần cứng. Trả false nếu ngoại vi hỏng (module sẽ báo EVT_MODULE_FAULT).
        return true;
    }

    void onCommand(Msg& m) override {
        switch (m.type) {
            case CMD_STATE_CHANGED:
                // m.p.state.to là State mới. Đổi hành vi nếu cần (vd: ngủ thì giảm tốc độ vòng lặp).
                break;
            // TODO(Tâm): xử lý các CMD_* của module này (xem events.h)
            default: break;
        }
        bus::blob_free(m);   // luôn gọi: an toàn khi không có blob
    }

    void tick() override {
        // TODO(Tâm): việc định kỳ. KHÔNG block lâu. Muốn báo gì: bus::publish(...)
    }

    Health health() override { return HEALTH_OK; }   // TODO: trả HEALTH_FAILED khi ngoại vi không phản hồi
};

Module* create_power_module() { return new PowerModule(); }
