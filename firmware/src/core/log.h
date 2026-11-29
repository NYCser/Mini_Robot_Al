#pragma once
// Log thống nhất:  LOGI("TAG", "fmt", ...)  -> "[12345][I][TAG] ..."
// Không dùng Serial.print rải rác; log cũng có thể được đẩy lên cloud (core sẽ hook sau).
#include <Arduino.h>
#define LOG_(lvl, tag, fmt, ...) Serial.printf("[%lu][" lvl "][%s] " fmt "\n", (unsigned long)millis(), tag, ##__VA_ARGS__)
#define LOGE(tag, fmt, ...) LOG_("E", tag, fmt, ##__VA_ARGS__)
#define LOGW(tag, fmt, ...) LOG_("W", tag, fmt, ##__VA_ARGS__)
#define LOGI(tag, fmt, ...) LOG_("I", tag, fmt, ##__VA_ARGS__)
#define LOGD(tag, fmt, ...) LOG_("D", tag, fmt, ##__VA_ARGS__)
