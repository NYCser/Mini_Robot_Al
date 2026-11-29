#pragma once
// ============================================================================
//  pinmap.h - DUY NHẤT nơi được khai báo chân GPIO. (Nguồn: BAOCAO mục 11.4)
//  Đổi chân -> sửa ở đây + cập nhật docs/ARCHITECTURE.md bảng pinmap.
//  Chân đánh dấu TODO: người phụ trách điền khi chốt mạch.
//  ESP32-S3 N16R8: KHÔNG dùng GPIO 26-32 (flash), 33-37 (octal PSRAM), 19/20 (USB).
// ============================================================================

// --- Micro INMP441 (I2S_NUM_0, RX) ---
#define PIN_MIC_WS      4
#define PIN_MIC_SCK     5
#define PIN_MIC_SD      6

// --- Loa MAX98357A (I2S_NUM_1, TX) ---
#define PIN_SPK_DOUT    7
#define PIN_SPK_BCLK    15
#define PIN_SPK_LRC     16

// --- OLED SSD1306 (I2C bus 0) ---
#define PIN_OLED_SDA    41
#define PIN_OLED_SCL    42
#define OLED_I2C_ADDR   0x3C

// --- Driver động cơ TC1508A: 2 chân / motor (PWM vào cả 2 chân IN) ---
#define PIN_MOT_L_IN1   11
#define PIN_MOT_L_IN2   12
#define PIN_MOT_R_IN3   13
#define PIN_MOT_R_IN4   14

// --- Cảm biến chạm TTP223 + đèn trang trí ---
#define PIN_TOUCH_OUT   17
#define PIN_LED_DECO_1  38
#define PIN_LED_DECO_2  18

// --- ToF VL6180X / TOF050C (I2C bus 1) ---
#define PIN_TOF_SDA     1
#define PIN_TOF_SCL     2

// --- TODO (chưa có trong báo cáo, người phụ trách điền) ---
#define PIN_BATT_ADC    -1   // TODO Tâm: chân ADC chia áp đo pin (hoặc INA219 qua I2C)
#define PIN_CLIFF_IR    -1   // TODO Tâm: IR chống rơi hướng xuống
#define PIN_ESTOP_BTN   -1   // TODO Tâm: nút dừng khẩn cấp vật lý
#define PIN_SD_CS       -1   // TODO Khoa: microSD (nếu SPI) - Phase 2
