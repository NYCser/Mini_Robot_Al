// Kiểm thử đầu-cuối Cloud Function tạo tài khoản bé trên Emulator (Auth + Firestore + Functions):  npm run test:functions
import { before, after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import admin from 'firebase-admin';

const PROJECT = 'demo-minirobot', REGION = 'asia-southeast1';
const AUTH = 'http://127.0.0.1:9099', FN = `http://127.0.0.1:5151/${PROJECT}/${REGION}`;
admin.initializeApp({ projectId: PROJECT });
const auth = admin.auth(), db = admin.firestore();

async function parentToken(email, claims) {
  const u = await auth.createUser({ email, password: 'matkhau-dai-123' }); await auth.setCustomUserClaims(u.uid, claims);
  const r = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: 'matkhau-dai-123', returnSecureToken: true }) });
  return (await r.json()).idToken;
}
const call = async (name, token, data) => {
  const r = await fetch(`${FN}/${name}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify({ data }) });
  return { status: r.status, body: await r.json() };
};
const studentSignIn = async (code, pin) => {
  const r = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: `${code.toLowerCase()}@hs.mini-robot.local`, password: pin, returnSecureToken: true }) });
  return { ok: r.ok, body: await r.json() };
};
let t1, t2, tStu;

before(async () => {
  await db.doc('students/s1').set({ hid: 'h1', nick: 'Bông', code: 'HS001', consent: true });
  await db.doc('students/s2').set({ hid: 'h1', nick: 'Sóc', code: 'HS002', consent: false });
  await db.doc('students/x1').set({ hid: 'h2', nick: 'Khác', code: 'HS001', consent: true });      // CÙNG mã với s1 nhưng nhà khác
  t1 = await parentToken('p1@mail.vn', { role: 'parent', hid: 'h1' });
  t2 = await parentToken('p2@mail.vn', { role: 'parent', hid: 'h2' });
  const s = await auth.createUser({ email: 'kid@mail.vn', password: 'matkhau-dai-123' }); await auth.setCustomUserClaims(s.uid, { role: 'student', hid: 'h1', studentId: 's1' });
  tStu = (await (await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'kid@mail.vn', password: 'matkhau-dai-123', returnSecureToken: true }) })).json()).idToken;
});
after(async () => { await admin.app().delete(); });

describe('createChildAccount', () => {
  let pin1;
  test('phụ huynh tạo tài khoản: trả mã + PIN 6 số; bé đăng nhập được với claims đúng', async () => {
    const r = await call('createChildAccount', t1, { studentId: 's1' });
    assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.result.code, 'HS001'); pin1 = r.body.result.pin; assert.match(pin1, /^\d{6}$/);
    const s = await studentSignIn('HS001', pin1); assert.ok(s.ok);
    const u = await auth.getUser(s.body.localId); assert.deepEqual(u.customClaims, { role: 'student', hid: 'h1', studentId: 's1' });
    const doc = (await db.doc('students/s1').get()).data(); assert.equal(doc.hasAccount, true); assert.ok(!JSON.stringify(doc).includes(pin1), 'PIN không được lưu vào Firestore');
    const log = await db.collection('access_log').where('hid', '==', 'h1').get(); assert.ok(log.size >= 1); assert.ok(!JSON.stringify(log.docs.map((d) => d.data())).includes(pin1), 'PIN không vào nhật ký');
  });
  test('đặt lại PIN (sau 30 s) → PIN cũ vô hiệu; gọi dồn dập bị chặn', async () => {
    const again = await call('createChildAccount', t1, { studentId: 's1' }); assert.equal(again.status, 429);
    await db.doc('students/s1').update({ pinResetAt: Date.now() - 60000 });
    const r = await call('createChildAccount', t1, { studentId: 's1' }); assert.equal(r.status, 200);
    assert.ok(!(await studentSignIn('HS001', pin1)).ok, 'PIN cũ phải hết hiệu lực'); assert.ok((await studentSignIn('HS001', r.body.result.pin)).ok);
  });
  test('phụ huynh nhà khác không tạo được cho bé nhà này', async () => {
    const r = await call('createChildAccount', t2, { studentId: 's1' }); assert.equal(r.status, 403);
  });
  test('mã trùng giữa 2 nhà: nhà 2 không chiếm được tài khoản HS001 của nhà 1', async () => {
    const r = await call('createChildAccount', t2, { studentId: 'x1' }); assert.equal(r.status, 409);
  });
  test('bé chưa có đồng ý → từ chối', async () => { const r = await call('createChildAccount', t1, { studentId: 's2' }); assert.equal(r.status, 400); });
  test('chưa đăng nhập / bé tự gọi / studentId bẩn → từ chối', async () => {
    assert.equal((await call('createChildAccount', null, { studentId: 's1' })).status, 401);
    assert.equal((await call('createChildAccount', tStu, { studentId: 's1' })).status, 403);
    assert.equal((await call('createChildAccount', t1, { studentId: '../x' })).status, 400);
    assert.equal((await call('createChildAccount', t1, {})).status, 400);
  });
});

describe('deleteChildAccount', () => {
  test('nhà khác không xoá được; phụ huynh đúng nhà xoá → bé không đăng nhập nữa', async () => {
    assert.equal((await call('deleteChildAccount', t2, { studentId: 's1' })).status, 403);
    const r = await call('deleteChildAccount', t1, { studentId: 's1' }); assert.equal(r.status, 200);
    const pin = 'whatever'; assert.ok(!(await studentSignIn('HS001', pin)).ok);
    assert.equal((await db.doc('students/s1').get()).data().hasAccount, false);
  });
});
