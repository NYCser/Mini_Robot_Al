// ============================================================================
//  Safety module   |   Chủ: Tâm   |   Task timeline: P1-06, P1-07, P1-09
//
//  Đọc cliff (PIN_CLIFF_IR), ToF (I2C bus 1), nút ESTOP. Publish EVT_SAFETY_CLIFF / OBSTACLE / SLOW / CLEAR / ESTOP.
//   NGOẠI LỆ DUY NHẤT được phép: gọi motion_hard_stop() trực tiếp (khai báo trong modules/motion/motion_hw.h) để đạt <=100 ms
//   rồi VẪN publish event để orchestrator đổi state. Mọi thứ khác đi qua bus.
//
//  ĐÂY LÀ KHUNG. Viết code của bạn trong file này (và thêm file khác trong thư mục này).
//  Đọc docs/RULES.md trước. Không sửa file ngoài thư mục modules/safety/ (trừ pinmap.h/events.h qua PR).
// ============================================================================
#include "core/module.h"
#include "core/log.h"
#include "app_config.h"
#include "pinmap.h"

class SafetyModule : public Module {
public:
    const ModuleConfig& config() const override {
        //                                     name   id        stack  prio core tick_ms critical
        static const ModuleConfig c = { "safety", MOD_SAFETY, 3072, 9, 1, 10, true };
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

Module* create_safety_module() { return new SafetyModule(); }
