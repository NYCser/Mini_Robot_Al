// ============================================================================
//  Display module   |   Chủ: Khoa   |   Task timeline: P1-15, P1-16, P1-18
//
//  Task riêng ~30 fps. Nhận CMD_DISP_EXPRESSION/SUBTITLE/PROGRESS/LED. Orchestrator đã tự gửi CMD_DISP_EXPRESSION mỗi khi đổi state.
//   CMD_DISP_PROGRESS dùng để vẽ thanh tiến trình OTA ('đang cập nhật, đừng tắt').
//
//  ĐÂY LÀ KHUNG. Viết code của bạn trong file này (và thêm file khác trong thư mục này).
//  Đọc docs/RULES.md trước. Không sửa file ngoài thư mục modules/display/ (trừ pinmap.h/events.h qua PR).
// ============================================================================
#include "core/module.h"
#include "core/log.h"
#include "app_config.h"
#include "pinmap.h"

class DisplayModule : public Module {
public:
    const ModuleConfig& config() const override {
        //                                     name   id        stack  prio core tick_ms critical
        static const ModuleConfig c = { "display", MOD_DISPLAY, 6144, 4, 1, 33, false };
        return c;
    }

    bool begin() override {
        // TODO(Khoa): khởi tạo phần cứng. Trả false nếu ngoại vi hỏng (module sẽ báo EVT_MODULE_FAULT).
        return true;
    }

    void onCommand(Msg& m) override {
        switch (m.type) {
            case CMD_STATE_CHANGED:
                // m.p.state.to là State mới. Đổi hành vi nếu cần (vd: ngủ thì giảm tốc độ vòng lặp).
                break;
            // TODO(Khoa): xử lý các CMD_* của module này (xem events.h)
            default: break;
        }
        bus::blob_free(m);   // luôn gọi: an toàn khi không có blob
    }

    void tick() override {
        // TODO(Khoa): việc định kỳ. KHÔNG block lâu. Muốn báo gì: bus::publish(...)
    }

    Health health() override { return HEALTH_OK; }   // TODO: trả HEALTH_FAILED khi ngoại vi không phản hồi
};

Module* create_display_module() { return new DisplayModule(); }
