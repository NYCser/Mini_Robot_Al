// ============================================================================
//  Cloud Functions (callable) – phụ huynh tạo / đặt lại PIN / xoá tài khoản đăng nhập của bé.
//  Firebase Auth không cho client tự tạo user kèm custom claims → phải làm bằng Admin SDK ở đây.
//  Không bao giờ ghi PIN vào log hay Firestore: chỉ trả về MỘT LẦN cho phụ huynh.
//  Deploy:  cd firebase && firebase deploy --only functions
// ============================================================================
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import admin from 'firebase-admin';
import { genPin, emailFor, assertParent, assertStudent, assertOwnership, claimsFor } from './core.js';

admin.initializeApp();
const db = admin.firestore(), auth = admin.auth();
const OPTS = { region: 'asia-southeast1', maxInstances: 5, enforceAppCheck: false };   // bật App Check khi có (giảm lạm dụng)

const wrap = (fn) => async (req) => {
  try { return await fn(req); }
  catch (e) { if (e instanceof HttpsError) throw e; if (e.code && !String(e.code).includes('/')) throw new HttpsError(e.code, e.message); console.error('lỗi', e.code || '', e.message); throw new HttpsError('internal', 'Lỗi hệ thống'); }
};
const studentId = (d) => { const s = d && d.studentId; if (typeof s !== 'string' || !/^[\w-]{1,40}$/.test(s)) throw new HttpsError('invalid-argument', 'studentId không hợp lệ'); return s; };

/** Tạo tài khoản (nếu chưa có) hoặc đặt PIN mới. Trả {code, pin} — hiển thị một lần. */
export const createChildAccount = onCall(OPTS, wrap(async (req) => {
  const { uid, hid } = assertParent(req.auth); const sid = studentId(req.data);
  const ref = db.doc('students/' + sid); const st = (await ref.get()).data();
  const code = assertStudent(st, hid);
  const email = emailFor(code); const pin = genPin();
  let user = null; try { user = await auth.getUserByEmail(email); } catch (e) { if (e.code !== 'auth/user-not-found') throw e; }
  assertOwnership(user, hid, sid);
  if (user) await auth.updateUser(user.uid, { password: pin, disabled: false });
  else user = await auth.createUser({ email, password: pin, displayName: st.nick || code });
  await auth.setCustomUserClaims(user.uid, claimsFor(hid, sid));
  await auth.revokeRefreshTokens(user.uid);                      // đặt lại PIN → các phiên đăng nhập cũ của bé hết hạn
  await ref.update({ hasAccount: true, pinResetAt: Date.now(), accountUid: user.uid });
  await db.collection('access_log').add({ hid, uid, who: req.auth.token.email || uid, what: (st.hasAccount ? 'Đặt lại PIN cho bé ' : 'Tạo tài khoản cho bé ') + (st.nick || code), at: admin.firestore.FieldValue.serverTimestamp() });
  return { code: st.code, pin };
}));

/** Xoá tài khoản đăng nhập của bé (khi xoá bé hoặc thu hồi quyền). */
export const deleteChildAccount = onCall(OPTS, wrap(async (req) => {
  const { uid, hid } = assertParent(req.auth); const sid = studentId(req.data);
  const ref = db.doc('students/' + sid); const st = (await ref.get()).data();
  if (!st) throw new HttpsError('not-found', 'Không tìm thấy bé');
  if (st.hid !== hid) throw new HttpsError('permission-denied', 'Bé không thuộc nhà của bạn');
  if (st.accountUid) { try { assertOwnership(await auth.getUser(st.accountUid), hid, sid); await auth.deleteUser(st.accountUid); } catch (e) { if (e.code !== 'auth/user-not-found') throw e; } }
  await ref.update({ hasAccount: false, accountUid: admin.firestore.FieldValue.delete() });
  await db.collection('access_log').add({ hid, uid, who: req.auth.token.email || uid, what: 'Xoá tài khoản đăng nhập của bé ' + (st.nick || sid), at: admin.firestore.FieldValue.serverTimestamp() });
  return { ok: true };
}));
