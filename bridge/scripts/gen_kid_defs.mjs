#!/usr/bin/env node
// Nguồn sự thật: bridge/src/kid_defs.json. Web dùng bản sinh ra: web/js/kid-defs.js (chạy lại lệnh này khi sửa JSON; test sẽ báo nếu quên).
import { readFileSync, writeFileSync } from 'node:fs';
export const webFile = new URL('../../web/js/kid-defs.js', import.meta.url);
export const render = () => '/* TỰ SINH từ bridge/src/kid_defs.json bằng `node bridge/scripts/gen_kid_defs.mjs` — ĐỪNG sửa tay. */\nMR.KID_DEFS = ' + JSON.stringify(JSON.parse(readFileSync(new URL('../src/kid_defs.json', import.meta.url), 'utf8')), null, 1) + ';\n';
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) { writeFileSync(webFile, render()); console.log('Đã ghi web/js/kid-defs.js'); }
