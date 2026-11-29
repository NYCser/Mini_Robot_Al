#!/usr/bin/env node
// Tạo / đặt lại tài khoản đăng nhập cho HỌC SINH (không cần email thật, không cần SĐT).
//   Học sinh đăng nhập bằng: Mã học sinh (students/<id>.code, vd HS001) + PIN 6 số.
//   Bên dưới là Firebase Auth email nội bộ  <code>@hs.mini-robot.local  + custom claims {role:'student', studentId}.
//
//   GOOGLE_APPLICATION_CREDENTIALS=serviceAccount.json node create_student_accounts.mjs [--hid h-nguyen-01] [--reset] [--out pins.csv]
//     (mặc định: chỉ tạo cho em CHƯA có tài khoản; --reset: đặt PIN mới cho tất cả em được chọn)
//   Kết quả: file CSV  Mã,Biệt danh,Lớp,PIN  → in ra thẻ/giấy phát cho các em rồi XOÁ file. PIN không lưu ở đâu khác.
//   Chỉ tạo cho em đã có `consent: true` (đồng ý của người giám hộ) — khớp chính sách riêng tư.
import admin from 'firebase-admin';
import { randomInt } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const hidArg = arg('--hid'), cls = arg('--class'), reset = process.argv.includes('--reset'), out = arg('--out') || 'student_pins.csv';
admin.initializeApp();
const db = admin.firestore(), auth = admin.auth();

const snap = await db.collection('students').get();
const rows = [['Mã', 'Biệt danh', 'Lớp', 'PIN']];
for (const d of snap.docs) {
  const s = d.data();
  if (!s.hid) { console.warn(`Bỏ qua ${d.id}: chưa có hid`); continue; }
  if (hidArg && s.hid !== hidArg) continue;
  if (cls && s.class !== cls) continue;
  if (!s.code) { console.warn(`Bỏ qua ${d.id}: chưa có mã học sinh`); continue; }
  if (!s.consent) { console.warn(`Bỏ qua ${s.code}: chưa có đồng ý của người giám hộ`); continue; }
  const email = `${String(s.code).trim().toLowerCase()}@hs.mini-robot.local`;
  let user = null; try { user = await auth.getUserByEmail(email); } catch { /* chưa có */ }
  if (user && !reset) { console.log(`Đã có: ${s.code} (dùng --reset để đổi PIN)`); continue; }
  const pin = String(randomInt(0, 1000000)).padStart(6, '0');
  if (user) await auth.updateUser(user.uid, { password: pin });
  else user = await auth.createUser({ email, password: pin, displayName: s.nick || s.code });
  await auth.setCustomUserClaims(user.uid, { role: 'student', studentId: d.id, hid: s.hid });
  rows.push([s.code, s.nick || '', s.class || '', pin]);
  console.log(`${user ? 'OK' : 'OK'}: ${s.code}`);
}
if (rows.length > 1) { writeFileSync(out, rows.map((r) => r.join(',')).join('\n') + '\n', { mode: 0o600 }); console.log(`\nĐã ghi ${rows.length - 1} PIN vào ${out} (quyền 600). In ra rồi xoá file này.`); }
else console.log('Không có tài khoản mới.');
