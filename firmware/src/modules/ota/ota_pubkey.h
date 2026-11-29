#pragma once
// Khoá CÔNG KHAI ECDSA P-256 dùng để kiểm chữ ký firmware. Khoá RIÊNG không bao giờ vào repo.
// Dưới đây là khoá DEV (tools/ota/keys/dev_public.pem). Trước khi phát hành thật:
//   1) tạo cặp khoá production (docs/OTA.md mục 6), 2) thay PEM này, 3) cất khoá riêng offline.
static const char OTA_PUBLIC_KEY_PEM[] =
"-----BEGIN PUBLIC KEY-----\n"
"MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEZZrZwIT90U29xU3unQeg4/eHl/Zx\n"
"0AH79QYhZcKmvzrB+dzf+de/h44PpbC6b5gIHyqzP1/CqjVv/zeIv9rlcg==\n"
"-----END PUBLIC KEY-----\n";
