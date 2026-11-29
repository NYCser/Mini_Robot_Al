// ============================================================================
//  Motion module   |   Chủ: Tâm   |   Task timeline: P1-05, P1-08
//
//  Nhận CMD_MOTION_DRIVE{left,right,ttl_ms}: PWM 2 kênh, tăng/giảm tốc theo dốc, deadman (quá ttl_ms không có lệnh mới -> tự dừng + publish EVT_MOTION_DEADMAN).
//   Nhận CMD_MOTION_STOP / CMD_MOTION_LIMIT. Dừng <=100 ms. Chân: PIN_MOT_* trong pinmap.h.
//
//  ĐÂY LÀ KHUNG. Viết code của bạn trong file này (và thêm file khác trong thư mục này).
//  Đọc docs/RULES.md trước. Không sửa file ngoài thư mục modules/motion/ (trừ pinmap.h/events.h qua PR).
// ============================================================================
#include "core/module.h"
#include "core/log.h"
#include "app_config.h"
#include "pinmap.h"
#include "motion_hw.h"

// Đường dừng khẩn cấp (safety gọi trực tiếp). TODO(Tâm): thay bằng cài đặt thật; tạm thời kéo cả 4 chân driver về LOW.
void motion_hard_stop() {
    const int pins[] = { PIN_MOT_L_IN1, PIN_MOT_L_IN2, PIN_MOT_R_IN3, PIN_MOT_R_IN4 };
    for (int p : pins) { pinMode(p, OUTPUT); digitalWrite(p, LOW); }
}

class MotionModule : public Module {
public:
    const ModuleConfig& config() const override {
        //                                     name   id        stack  prio core tick_ms critical
        static const ModuleConfig c = { "motion", MOD_MOTION, 4096, 6, 1, 10, true };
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

Module* create_motion_module() { return new MotionModule(); }
