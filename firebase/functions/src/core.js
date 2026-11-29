// Phần THUẦN của Cloud Function tài khoản bé (không gọi mạng) → test được: test/core.test.js
import { randomInt } from 'node:crypto';

export const DOMAIN = 'hs.mini-robot.local';
export const MIN_RESET_MS = 30_000;
const WEAK = new Set(['000000', '111111', '222222', '333333', '444444', '555555', '666666', '777777', '888888', '999999', '123456', '654321', '121212', '112233', '123123']);

/** PIN 6 số ngẫu nhiên (CSPRNG), bỏ các PIN dễ đoán. */
export function genPin(rand = (n) => randomInt(0, n)) {
  for (;;) { const p = String(rand(1_000_000)).padStart(6, '0'); if (!WEAK.has(p)) return p; }
}

export const normCode = (c) => String(c ?? '').trim().toLowerCase();
export const validCode = (c) => /^[a-z0-9]{3,20}$/.test(normCode(c));
export const emailFor = (code) => `${normCode(code)}@${DOMAIN}`;

/** Người gọi phải là phụ huynh có hid. Ném {code,msg} nếu không. */
export function assertParent(auth) {
  if (!auth) throw err('unauthenticated', 'Cần đăng nhập');
  const t = auth.token || {};
  if (t.role !== 'parent' || !t.hid) throw err('permission-denied', 'Chỉ phụ huynh được tạo tài khoản cho bé');
  return { uid: auth.uid, hid: t.hid };
}

/** Kiểm tra hồ sơ bé trước khi tạo/đặt lại. */
export function assertStudent(st, hid, now = Date.now()) {
  if (!st) throw err('not-found', 'Không tìm thấy bé');
  if (st.hid !== hid) throw err('permission-denied', 'Bé không thuộc nhà của bạn');          // chặn truy cập chéo nhà
  if (!st.consent) throw err('failed-precondition', 'Cần có đồng ý của người giám hộ (consent) trước khi tạo tài khoản');
  if (!validCode(st.code)) throw err('failed-precondition', 'Mã bé phải gồm 3–20 chữ/số không dấu (vd HS001)');
  if (st.pinResetAt && now - st.pinResetAt < MIN_RESET_MS) throw err('resource-exhausted', 'Vừa đặt lại PIN, thử lại sau ít giây');
  return normCode(st.code);
}

/** Tài khoản Auth đã tồn tại với claims của nhà/bé khác → không được chiếm. */
export function assertOwnership(user, hid, studentId) {
  if (!user) return;
  const c = user.customClaims || {};
  if (c.hid !== hid || c.studentId !== studentId) throw err('already-exists', 'Mã này đã được dùng ở nơi khác, hãy đổi mã bé');
}

export const claimsFor = (hid, studentId) => ({ role: 'student', hid, studentId });

export function err(code, msg) { const e = new Error(msg); e.code = code; return e; }
