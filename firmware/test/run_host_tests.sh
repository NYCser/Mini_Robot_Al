#!/usr/bin/env bash
# Test logic thuần trên PC (không cần board). Chạy: ./test/run_host_tests.sh
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=$(mktemp -d)
g++ -std=gnu++17 -Wall -Wextra -Iinclude -Isrc \
    test/test_state_machine.cpp src/core/state_machine.cpp -o "$OUT/t_sm"
"$OUT/t_sm"
