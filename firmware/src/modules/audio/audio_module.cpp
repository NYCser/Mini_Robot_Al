// ============================================================================
//  Audio module   |   Chủ: Khoa (loa) / Ý (mic, VAD)   |   Task timeline: P1-12, P1-14
//
//  I2S_NUM_0 thu mic (PIN_MIC_*), I2S_NUM_1 phát loa (PIN_SPK_*). Đệm vòng PSRAM. Publish EVT_AUDIO_VAD_START/END, EVT_AUDIO_SPEAK_DONE.
//   Nhận CMD_AUDIO_CHIME/VOLUME/STOP. Giới hạn âm lượng tối đa cho trẻ em.
//
//  ĐÂY LÀ KHUNG. Viết code của bạn trong file này (và thêm file khác trong thư mục này).
//  Đọc docs/RULES.md trước. Không sửa file ngoài thư mục modules/audio/ (trừ pinmap.h/events.h qua PR).
// ============================================================================
#include "core/module.h"
#include "core/log.h"
#include "app_config.h"
#include "pinmap.h"

class AudioModule : public Module {
public:
    const ModuleConfig& config() const override {
        //                                     name   id        stack  prio core tick_ms critical
        static const ModuleConfig c = { "audio", MOD_AUDIO, 8192, 5, 1, 10, false };
        return c;
    }

    bool begin() override {
        // TODO(Khoa (loa) / Ý (mic, VAD)): khởi tạo phần cứng. Trả false nếu ngoại vi hỏng (module sẽ báo EVT_MODULE_FAULT).
        return true;
    }

    void onCommand(Msg& m) override {
        switch (m.type) {
            case CMD_STATE_CHANGED:
                // m.p.state.to là State mới. Đổi hành vi nếu cần (vd: ngủ thì giảm tốc độ vòng lặp).
                break;
            // TODO(Khoa (loa) / Ý (mic, VAD)): xử lý các CMD_* của module này (xem events.h)
            default: break;
        }
        bus::blob_free(m);   // luôn gọi: an toàn khi không có blob
    }

    void tick() override {
        // TODO(Khoa (loa) / Ý (mic, VAD)): việc định kỳ. KHÔNG block lâu. Muốn báo gì: bus::publish(...)
    }

    Health health() override { return HEALTH_OK; }   // TODO: trả HEALTH_FAILED khi ngoại vi không phản hồi
};

Module* create_audio_module() { return new AudioModule(); }
