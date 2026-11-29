#pragma once
// Event bus: MỘT hàng đợi sự kiện vào Orchestrator + MỘT hộp thư lệnh cho mỗi module.
#include <Arduino.h>
#include "events.h"

namespace bus {

void  init();

// ---- Module -> Orchestrator ----
// An toàn trong task và ISR-safe nếu dùng publish_from_isr. Không block (timeout 0): đầy -> bỏ + đếm.
bool  publish(ModuleId src, MsgType type);
bool  publish(ModuleId src, const Msg& m);
bool  publish_u8(ModuleId src, MsgType type, uint8_t a);
bool  publish_blob(ModuleId src, MsgType type, const char* json);   // copy json vào heap, bên nhận free
bool  publish_from_isr(ModuleId src, MsgType type);

// ---- Orchestrator -> Module (module KHÔNG gọi hàm này trực tiếp; dùng publish) ----
bool  send(ModuleId dst, const Msg& m);
bool  send(ModuleId dst, MsgType type);
bool  send_u8(ModuleId dst, MsgType type, uint8_t a);
void  broadcast(const Msg& m);

// ---- Nhận ----
bool  recv_event(Msg& out, uint32_t timeout_ms);                    // chỉ Orchestrator
bool  recv_cmd(ModuleId self, Msg& out, uint32_t timeout_ms);       // chỉ module runner

// ---- Blob (payload lớn: JSON, chuỗi). Chủ sở hữu chuyển cho bên nhận. ----
char* blob_dup(const char* s, uint16_t* out_len = nullptr);
void  blob_free(Msg& m);                                            // bên nhận gọi sau khi dùng xong

uint32_t dropped_count();   // số msg bị rớt do đầy queue (hiện ở telemetry để debug)

}  // namespace bus
