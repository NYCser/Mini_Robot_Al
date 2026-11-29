#!/usr/bin/env node
// Gán custom claims cho tài khoản Firebase Auth.
//   GOOGLE_APPLICATION_CREDENTIALS=serviceAccount.json node set_role.mjs <email> <admin|parent> [hid]
//   - admin  : quản lý sản phẩm / OTA (không cần hid)
//   - parent : chủ một nhà; BẮT BUỘC có hid (mã nhà, vd h-nguyen-01). Mọi dữ liệu của nhà mang hid này.
// Tài khoản của bé tạo bằng create_student_accounts.mjs (claims role=student + studentId + hid).
import admin from 'firebase-admin';

const [email, role, hid] = process.argv.slice(2);
if (!email || !['admin', 'parent'].includes(role) || (role === 'parent' && !/^[a-z0-9-]{3,40}$/.test(hid || ''))) {
  console.error('Cách dùng: set_role.mjs <email> <admin|parent> [hid]   (parent bắt buộc hid: chữ thường, số, dấu gạch)'); process.exit(2);
}
admin.initializeApp();
const user = await admin.auth().getUserByEmail(email);
await admin.auth().setCustomUserClaims(user.uid, role === 'parent' ? { role, hid } : { role });
console.log(`OK: ${email} -> role=${role}${hid ? ' hid=' + hid : ''}. Người dùng cần đăng xuất/đăng nhập lại để nhận quyền mới.`);
