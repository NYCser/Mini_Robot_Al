#pragma once
// Đường dừng khẩn cấp: MODULE SAFETY ĐƯỢC PHÉP gọi hàm này trực tiếp (ngoại lệ duy nhất của luật
// "module không gọi nhau", xem docs/RULES.md #2) để dừng động cơ ≤ 100 ms.
// Yêu cầu khi Tâm cài đặt:  an toàn đa luồng (không mutex có thể bị giữ), không block, không malloc.
void motion_hard_stop();
