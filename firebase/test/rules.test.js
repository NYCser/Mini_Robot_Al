// Kiểm thử Firestore + RTDB rules bằng Firebase Emulator:  cd firebase && npm test
// Ma trận quyền: docs/FIREBASE.md mục 3. 3 vai trò: parent (theo hid), student (theo studentId), admin (chỉ sản phẩm).
import { readFileSync } from 'node:fs';
import { before, after, describe, test } from 'node:test';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, addDoc, collection, query, where, serverTimestamp } from 'firebase/firestore';
import { ref, get, set, push } from 'firebase/database';

let env;
const P1 = { role: 'parent', hid: 'h1' }, P2 = { role: 'parent', hid: 'h2' };
const S1 = { role: 'student', hid: 'h1', studentId: 's1' };
const ADMIN = { role: 'admin' };
const fsOf = (uid, claims) => (claims ? env.authenticatedContext(uid, claims) : env.unauthenticatedContext()).firestore();
const dbOf = (uid, claims) => (claims ? env.authenticatedContext(uid, claims) : env.unauthenticatedContext()).database();

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-minirobot',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
    database: { rules: readFileSync('database.rules.json', 'utf8') },
  });
  await env.withSecurityRulesDisabled(async (ctx) => {
    const f = ctx.firestore(); const w = (p, d) => setDoc(doc(f, p), d);
    await w('devices/d1', { hid: 'h1', name: 'Robot nhà 1' }); await w('devices/d2', { hid: 'h2', name: 'Robot nhà 2' });
    await w('devices/d1/events/e1', { type: 'x', at: 1 });
    await w('device_configs/d1', { hid: 'h1', volume: 50 });
    await w('schedules/sc1', { hid: 'h1', deviceId: 'd1', name: 'Sáng' });
    await w('schedules/tpl1', { hid: 'h1', deviceId: 'd1', name: 'Giờ đánh răng', time: '20:00', days: [0], action: { type: 'say', text: 'Đánh răng nào!' }, kidPick: true, enabled: true });
    await w('schedules/tplBad', { hid: 'h1', deviceId: 'd1', name: 'Khởi động lại', time: '20:00', days: [0], action: { type: 'reboot' }, kidPick: true, enabled: true });
    await w('schedules/tplOff', { hid: 'h1', deviceId: 'd1', name: 'Riêng', time: '20:00', days: [0], action: { type: 'say', text: 'riêng' }, kidPick: false, enabled: true });
    await w('schedules/kid1', { hid: 'h1', deviceId: 'd1', name: 'Nhắc học', time: '17:00', days: [1], studentId: 's1', createdBy: 'student', action: { type: 'remind', template: 'study' }, enabled: true });
    await w('schedules/kid2', { hid: 'h1', deviceId: 'd1', name: 'Của bạn', time: '18:00', days: [1], studentId: 's2', createdBy: 'student', action: { type: 'remind', template: 'study' }, enabled: true });
    await w('schedules/kidLocked', { hid: 'h1', deviceId: 'd1', name: 'Bị khoá', time: '19:00', days: [1], studentId: 's1', createdBy: 'student', locked: true, action: { type: 'remind', template: 'water' }, enabled: false });
    await w('students/s1', { hid: 'h1', nick: 'Bông', consent: true, prefs: {}, scheduleAllowed: true }); await w('students/s2', { hid: 'h1', nick: 'Sóc', consent: true });   // s2: bố mẹ chưa bật quyền đặt lịch
    await w('students/x1', { hid: 'h2', nick: 'Khác', consent: true });
    await w('vocab_sets/v1', { hid: 'h1', topic: 'Animals', words: [] }); await w('vocab_sets/v2', { hid: 'h2', topic: 'Other', words: [] });
    await w('sessions/ss1', { hid: 'h1', studentId: 's1', kind: 'vocab', words: 5, right: 3, wrong: 2, via: 'voice', confirmed: false });
    await w('sessions/ss2', { hid: 'h1', studentId: 's2', kind: 'vocab', words: 5, right: 4, wrong: 1 });
    await w('sessions/ss3', { hid: 'h2', studentId: 'x1', kind: 'vocab', words: 5, right: 4, wrong: 1 });
    await w('vocab_progress/s1_cat', { hid: 'h1', studentId: 's1', word: 'cat', right: 1, wrong: 0 }); await w('vocab_progress/s2_dog', { hid: 'h1', studentId: 's2', word: 'dog', right: 1, wrong: 0 });
    await w('alerts/a1', { hid: 'h1', studentId: 's1', level: 'red', status: 'new', note: '', summary: 's' }); await w('alerts/a2', { hid: 'h2', studentId: 'x1', level: 'red', status: 'new', note: '', summary: 's' });
    await w('access_log/l1', { hid: 'h1', uid: 'p1', what: 'x' });
    await w('firmware_releases/r1', { version: '0.2.0', channel: 'stable', status: 'active' });
    await w('settings/h1_privacy', { hid: 'h1', retentionDays: 30 }); await w('settings/pilot', { checks: {} });
    await w('tutor_chats/s1/messages/m1', { who: 'child', text: 'hi', at: 1 }); await w('tutor_chats/s2/messages/m2', { who: 'child', text: 'hi', at: 1 });
    const r = ctx.database();
    await set(ref(r, 'devices/d1'), { hid: 'h1', status: { online: true }, telemetry: { state: 'IDLE' }, state: { state: 'IDLE' }, ota: { status: 'x' }, who: { studentId: 's1', via: 'rfid', conf: 1 }, convo: { lines: { a: { text: 'hi' } } } });
    await set(ref(r, 'devices/d2'), { hid: 'h2', status: { online: true }, telemetry: { state: 'IDLE' } });
  });
});
after(async () => { await env?.cleanup(); });

describe('Firestore · phụ huynh (parent) — quản lý cả nhà, không chạm nhà khác', () => {
  const f = () => fsOf('p1', P1);
  test('đọc mọi bé/buổi học/cảnh báo của nhà mình (query theo hid)', async () => {
    await assertSucceeds(getDocs(query(collection(f(), 'students'), where('hid', '==', 'h1'))));
    await assertSucceeds(getDocs(query(collection(f(), 'sessions'), where('hid', '==', 'h1'))));
    await assertSucceeds(getDocs(query(collection(f(), 'alerts'), where('hid', '==', 'h1'))));
    await assertSucceeds(getDoc(doc(f(), 'students/s2')));
  });
  test('KHÔNG đọc dữ liệu nhà khác', async () => {
    await assertFails(getDoc(doc(f(), 'students/x1'))); await assertFails(getDoc(doc(f(), 'sessions/ss3'))); await assertFails(getDoc(doc(f(), 'alerts/a2')));
    await assertFails(getDocs(collection(f(), 'students')));                                   // query không giới hạn hid
    await assertFails(getDoc(doc(f(), 'devices/d2')));
  });
  test('thêm/sửa/xoá bé trong nhà mình; không tạo bé gắn hid nhà khác', async () => {
    await assertSucceeds(setDoc(doc(f(), 'students/new1'), { hid: 'h1', nick: 'Mới', consent: true }));
    await assertSucceeds(updateDoc(doc(f(), 'students/s2'), { card: 'NFC-1' }));
    await assertFails(setDoc(doc(f(), 'students/new2'), { hid: 'h2', nick: 'Lạ' }));
    await assertFails(updateDoc(doc(f(), 'students/s2'), { hid: 'h2' }));                      // không chuyển nhà
    await assertSucceeds(deleteDoc(doc(f(), 'students/new1')));
  });
  test('XOÁ lịch sử học của nhà mình (sessions/progress)', async () => {
    await assertSucceeds(deleteDoc(doc(f(), 'sessions/ss2'))); await assertSucceeds(deleteDoc(doc(f(), 'vocab_progress/s2_dog')));
    await assertFails(deleteDoc(doc(f(), 'sessions/ss3')));
  });
  test('sessions: chỉ sửa gán bé (studentId/confirmed/via), không sửa điểm', async () => {
    await assertSucceeds(updateDoc(doc(f(), 'sessions/ss1'), { studentId: 's2', confirmed: true, via: 'manual' }));
    await assertFails(updateDoc(doc(f(), 'sessions/ss1'), { right: 5 }));
    await assertFails(addDoc(collection(f(), 'sessions'), { hid: 'h1', studentId: 's1', kind: 'vocab', words: 5, right: 5, wrong: 0 }));   // không tự bịa buổi học
  });
  test('CẢNH BÁO: xem + chỉ cập nhật status/note; không tạo, không xoá, không sửa nội dung', async () => {
    await assertSucceeds(updateDoc(doc(f(), 'alerts/a1'), { status: 'closed', note: 'đã nói chuyện với con', handledAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(f(), 'alerts/a1'), { summary: 'sửa nội dung', level: 'green' }));
    await assertFails(addDoc(collection(f(), 'alerts'), { hid: 'h1', studentId: 's1', level: 'green', status: 'new' }));
    await assertFails(deleteDoc(doc(f(), 'alerts/a1')));
  });
  test('nhật ký truy cập: đọc + tạo (đúng uid), KHÔNG sửa/xoá', async () => {
    await assertSucceeds(getDocs(query(collection(f(), 'access_log'), where('hid', '==', 'h1'))));
    await assertSucceeds(addDoc(collection(f(), 'access_log'), { hid: 'h1', uid: 'p1', what: 'xem báo cáo' }));
    await assertFails(addDoc(collection(f(), 'access_log'), { hid: 'h1', uid: 'ai-khac', what: 'giả mạo' }));
    await assertFails(updateDoc(doc(f(), 'access_log/l1'), { what: 'sửa' })); await assertFails(deleteDoc(doc(f(), 'access_log/l1')));
  });
  test('lịch, cấu hình robot, cài đặt riêng của nhà; không đụng settings của nhà khác/pilot', async () => {
    await assertSucceeds(setDoc(doc(f(), 'schedules/sc2'), { hid: 'h1', deviceId: 'd1', name: 'Tối' })); await assertSucceeds(deleteDoc(doc(f(), 'schedules/sc1')));
    await assertSucceeds(setDoc(doc(f(), 'device_configs/d1'), { hid: 'h1', volume: 60 }));
    await assertSucceeds(setDoc(doc(f(), 'settings/h1_privacy'), { hid: 'h1', retentionDays: 14 }));
    await assertFails(setDoc(doc(f(), 'settings/h2_privacy'), { hid: 'h2' })); await assertFails(setDoc(doc(f(), 'settings/pilot'), { checks: { x: true } }));
  });
  test('OTA: chỉ xem; không đổi phiên bản/trạng thái', async () => {
    await assertSucceeds(getDoc(doc(f(), 'firmware_releases/r1'))); await assertFails(updateDoc(doc(f(), 'firmware_releases/r1'), { status: 'revoked' }));
  });
  test('đọc lịch sử chat gia sư của bé trong nhà; không ghi', async () => {
    await assertSucceeds(getDoc(doc(f(), 'tutor_chats/s1/messages/m1')));
    await assertFails(addDoc(collection(f(), 'tutor_chats/s1/messages'), { who: 'child', text: 'x' }));
  });
  test('parent nhà 2 không đọc được gì của nhà 1', async () => {
    const g = fsOf('p2', P2); await assertFails(getDoc(doc(g, 'students/s1'))); await assertFails(getDoc(doc(g, 'alerts/a1'))); await assertFails(deleteDoc(doc(g, 'sessions/ss1')));
  });
});

describe('Firestore · bé (student) — chỉ kết quả của mình, không xoá, không xem quản lý', () => {
  const f = () => fsOf('stu1', S1);
  test('đọc hồ sơ/buổi học/tiến độ của MÌNH', async () => {
    await assertSucceeds(getDoc(doc(f(), 'students/s1')));
    await assertSucceeds(getDocs(query(collection(f(), 'sessions'), where('studentId', '==', 's1'))));
    await assertSucceeds(getDocs(query(collection(f(), 'vocab_progress'), where('studentId', '==', 's1'))));
    await assertSucceeds(getDocs(query(collection(f(), 'vocab_sets'), where('hid', '==', 'h1'))));
    await assertSucceeds(getDocs(query(collection(f(), 'tutor_chats/s1/messages'))));
  });
  test('KHÔNG đọc bạn/anh chị em, nhà khác', async () => {
    await assertFails(getDoc(doc(f(), 'students/s2'))); await assertFails(getDoc(doc(f(), 'sessions/ss2'))); await assertFails(getDoc(doc(f(), 'vocab_progress/s2_dog')));
    await assertFails(getDocs(collection(f(), 'sessions'))); await assertFails(getDocs(query(collection(f(), 'sessions'), where('hid', '==', 'h1'))));
    await assertFails(getDoc(doc(f(), 'tutor_chats/s2/messages/m2'))); await assertFails(getDoc(doc(f(), 'vocab_sets/v2')));
  });
  test('KHÔNG xem cảnh báo, nhật ký truy cập, cài đặt, OTA', async () => {
    await assertFails(getDoc(doc(f(), 'alerts/a1'))); await assertFails(getDocs(query(collection(f(), 'alerts'), where('studentId', '==', 's1'))));
    await assertFails(getDocs(query(collection(f(), 'access_log'), where('hid', '==', 'h1')))); await assertFails(getDoc(doc(f(), 'settings/h1_privacy')));
    await assertFails(getDoc(doc(f(), 'firmware_releases/r1'))); await assertFails(getDoc(doc(f(), 'device_configs/d1'))); await assertFails(getDoc(doc(f(), 'schedules/sc1')));
  });
  test('KHÔNG xoá gì (lịch sử, hồ sơ, chat, nhật ký)', async () => {
    await assertFails(deleteDoc(doc(f(), 'sessions/ss1'))); await assertFails(deleteDoc(doc(f(), 'vocab_progress/s1_cat'))); await assertFails(deleteDoc(doc(f(), 'students/s1')));
    await assertFails(deleteDoc(doc(f(), 'tutor_chats/s1/messages/m1'))); await assertFails(deleteDoc(doc(f(), 'access_log/l1')));
  });
  test('chỉ sửa prefs của mình; không đổi consent/thẻ/hid/tên', async () => {
    await assertSucceeds(updateDoc(doc(f(), 'students/s1'), { prefs: { avatar: '🦊', dailyGoal: 10 } }));
    await assertFails(updateDoc(doc(f(), 'students/s1'), { consent: false })); await assertFails(updateDoc(doc(f(), 'students/s1'), { card: 'NFC-9', hid: 'h2' }));
    await assertFails(updateDoc(doc(f(), 'students/s2'), { prefs: {} }));
  });
  test('làm bài: ghi buổi quiz + tiến độ CỦA MÌNH; không ghi cho bạn/loại khác/quá lớn', async () => {
    await assertSucceeds(addDoc(collection(f(), 'sessions'), { hid: 'h1', studentId: 's1', kind: 'quiz', words: 6, right: 4, wrong: 2 }));
    await assertFails(addDoc(collection(f(), 'sessions'), { hid: 'h1', studentId: 's2', kind: 'quiz', words: 6, right: 4, wrong: 2 }));
    await assertFails(addDoc(collection(f(), 'sessions'), { hid: 'h1', studentId: 's1', kind: 'vocab', words: 6, right: 4, wrong: 2 }));
    await assertFails(addDoc(collection(f(), 'sessions'), { hid: 'h1', studentId: 's1', kind: 'quiz', words: 999, right: 999, wrong: 0 }));
    await assertFails(addDoc(collection(f(), 'sessions'), { hid: 'h2', studentId: 's1', kind: 'quiz', words: 6, right: 4, wrong: 2 }));
    await assertSucceeds(setDoc(doc(f(), 'vocab_progress/s1_bird'), { hid: 'h1', studentId: 's1', word: 'bird', right: 1, wrong: 0 }));
    await assertFails(setDoc(doc(f(), 'vocab_progress/s2_bird'), { hid: 'h1', studentId: 's2', word: 'bird', right: 1, wrong: 0 }));
    await assertFails(updateDoc(doc(f(), 'sessions/ss1'), { right: 5 }));
  });
  test('gia sư AI: chỉ hỏi (who=child, ≤200 ký tự) vào chat của mình; không giả danh gia sư', async () => {
    await assertSucceeds(addDoc(collection(f(), 'tutor_chats/s1/messages'), { who: 'child', text: 'cat là gì?' }));
    await assertFails(addDoc(collection(f(), 'tutor_chats/s1/messages'), { who: 'tutor', text: 'trả lời giả' }));
    await assertFails(addDoc(collection(f(), 'tutor_chats/s1/messages'), { who: 'child', text: 'x'.repeat(201) }));
    await assertFails(addDoc(collection(f(), 'tutor_chats/s2/messages'), { who: 'child', text: 'hi' }));
  });
  test('thấy robot của nhà (xem), không sửa', async () => {
    await assertSucceeds(getDocs(query(collection(f(), 'devices'), where('hid', '==', 'h1')))); await assertFails(updateDoc(doc(f(), 'devices/d1'), { name: 'x' }));
  });
});

describe('Firestore · bé tự đặt lịch cho robot (có giới hạn)', () => {
  const f = () => fsOf('stu1', S1);
  const kid = (o = {}) => ({ hid: 'h1', deviceId: 'd1', name: 'Nhắc uống nước', time: '16:30', days: [1, 2, 3], studentId: 's1', createdBy: 'student', action: { type: 'remind', template: 'water' }, enabled: true, ...o });
  test('đặt được lịch an toàn của mình khi bố mẹ đã bật quyền', async () => {
    await assertSucceeds(addDoc(collection(f(), 'schedules'), kid()));
    await assertSucceeds(addDoc(collection(f(), 'schedules'), kid({ action: { type: 'expression', exp: 2 } })));
    await assertSucceeds(addDoc(collection(f(), 'schedules'), kid({ action: { type: 'lesson', topic: 'Animals', kind: 'vocab', level: 1 } })));
    await assertSucceeds(addDoc(collection(f(), 'schedules'), kid({ action: { type: 'alarm', tone: 'bird', phrase: 'a1', volume: 'mid', snooze: 5 } })));   // BÁO THỨC
  });
  test('LỊCH MẪU của phụ huynh: bé chọn lại được (giữ nguyên việc + tên); sửa việc/tên, mẫu tắt chia sẻ, mẫu nguy hiểm đều bị chặn', async () => {
    const tpl = { name: 'Giờ đánh răng', action: { type: 'say', text: 'Đánh răng nào!' }, templateId: 'tpl1' };
    await assertSucceeds(addDoc(collection(f(), 'schedules'), kid({ ...tpl, time: '20:15' })));
    await assertFails(addDoc(collection(f(), 'schedules'), kid({ ...tpl, action: { type: 'say', text: 'bé tự sửa' } })));
    await assertFails(addDoc(collection(f(), 'schedules'), kid({ ...tpl, name: 'Tên khác' })));
    await assertFails(addDoc(collection(f(), 'schedules'), kid({ name: 'Riêng', action: { type: 'say', text: 'riêng' }, templateId: 'tplOff' })));
    await assertFails(addDoc(collection(f(), 'schedules'), kid({ name: 'Khởi động lại', action: { type: 'reboot' }, templateId: 'tplBad' })));
    await assertFails(addDoc(collection(f(), 'schedules'), kid({ ...tpl, templateId: 'khong-co' })));
    await assertFails(addDoc(collection(f(), 'schedules'), { ...kid(), name: tpl.name, action: tpl.action }));   // say trần (không có templateId) không được
  });
  test('bé đọc được lịch mẫu cho chọn (kidPick), không đọc lịch riêng của phụ huynh', async () => {
    await assertSucceeds(getDocs(query(collection(f(), 'schedules'), where('hid', '==', 'h1'), where('kidPick', '==', true))));
    await assertSucceeds(getDoc(doc(f(), 'schedules/tpl1'))); await assertFails(getDoc(doc(f(), 'schedules/sc1'))); await assertFails(getDoc(doc(f(), 'schedules/tplOff')));
    await assertFails(updateDoc(doc(f(), 'schedules/tpl1'), { enabled: false })); await assertFails(deleteDoc(doc(f(), 'schedules/tpl1')));
  });
  test('KHÔNG đặt: nói tự do, tự hành, reboot, ngủ/dậy, ngoài 06:00–21:00, tên dài, lịch cho bạn, thiếu danh tính bé', async () => {
    for (const action of [{ type: 'say', text: 'bất kỳ' }, { type: 'auto', kind: 'explore' }, { type: 'reboot' }, { type: 'sleep' }, { type: 'mode', mode: 1 }])
      await assertFails(addDoc(collection(f(), 'schedules'), kid({ action })));
    for (const time of ['05:59', '21:01', '23:00', '00:30']) await assertFails(addDoc(collection(f(), 'schedules'), kid({ time })));
    await assertFails(addDoc(collection(f(), 'schedules'), kid({ name: 'x'.repeat(41) })));
    await assertFails(addDoc(collection(f(), 'schedules'), kid({ studentId: 's2' })));
    await assertFails(addDoc(collection(f(), 'schedules'), kid({ createdBy: 'parent' })));
    await assertFails(addDoc(collection(f(), 'schedules'), kid({ hid: 'h2' })));
    await assertFails(addDoc(collection(f(), 'schedules'), kid({ locked: false }))); await assertFails(addDoc(collection(f(), 'schedules'), kid({ kidPick: true })));
    await assertFails(addDoc(collection(f(), 'schedules'), kid({ days: [] })));
  });
  test('bé chưa được bố mẹ bật quyền (s2) không đặt được', async () => {
    await assertFails(addDoc(collection(fsOf('stu2', { role: 'student', hid: 'h1', studentId: 's2' }), 'schedules'), kid({ studentId: 's2' })));
  });
  test('chỉ thấy/sửa lịch của mình: bật-tắt + xoá; không đổi nội dung, không đụng lịch bạn/phụ huynh', async () => {
    await assertSucceeds(getDocs(query(collection(f(), 'schedules'), where('hid', '==', 'h1'), where('studentId', '==', 's1'))));
    await assertFails(getDocs(query(collection(f(), 'schedules'), where('hid', '==', 'h1'))));
    await assertFails(getDoc(doc(f(), 'schedules/sc1'))); await assertFails(getDoc(doc(f(), 'schedules/kid2')));
    await assertSucceeds(updateDoc(doc(f(), 'schedules/kid1'), { enabled: false }));
    await assertFails(updateDoc(doc(f(), 'schedules/kid1'), { time: '23:00' })); await assertFails(updateDoc(doc(f(), 'schedules/kid1'), { action: { type: 'say', text: 'x' } }));
    await assertFails(updateDoc(doc(f(), 'schedules/kid2'), { enabled: false })); await assertFails(updateDoc(doc(f(), 'schedules/sc1'), { enabled: false }));
    await assertFails(deleteDoc(doc(f(), 'schedules/sc1'))); await assertFails(deleteDoc(doc(f(), 'schedules/kid2')));
    await assertSucceeds(deleteDoc(doc(f(), 'schedules/kid1')));
  });
  test('lịch bị phụ huynh khoá: bé không bật lại được', async () => {
    await assertFails(updateDoc(doc(f(), 'schedules/kidLocked'), { enabled: true }));
  });
  test('phụ huynh thấy, khoá, tắt, xoá lịch của bé; bé không tự mở quyền cho mình', async () => {
    const p = fsOf('p1', P1);
    await assertFails(updateDoc(doc(fsOf('stu2', { role: 'student', hid: 'h1', studentId: 's2' }), 'students/s2'), { scheduleAllowed: true }));   // bé không tự bật quyền (s2 đang tắt)
    await assertSucceeds(getDoc(doc(p, 'schedules/kid2'))); await assertSucceeds(updateDoc(doc(p, 'schedules/kid2'), { locked: true, enabled: false })); await assertSucceeds(deleteDoc(doc(p, 'schedules/kid2')));
    await assertSucceeds(updateDoc(doc(p, 'students/s2'), { scheduleAllowed: true }));
  });
});

describe('Firestore · quản trị sản phẩm (admin) — chỉ thiết bị/OTA, KHÔNG dữ liệu nhà/bé', () => {
  const f = () => fsOf('ad', ADMIN);
  test('đọc mọi thiết bị, release; đổi tên/kênh thiết bị; thu hồi/khôi phục firmware', async () => {
    await assertSucceeds(getDocs(collection(f(), 'devices'))); await assertSucceeds(getDocs(collection(f(), 'firmware_releases')));
    await assertSucceeds(updateDoc(doc(f(), 'devices/d1'), { otaChannel: 'beta' }));
    await assertSucceeds(updateDoc(doc(f(), 'firmware_releases/r1'), { status: 'revoked' }));
    await assertFails(updateDoc(doc(f(), 'firmware_releases/r1'), { version: '9.9.9' })); await assertFails(addDoc(collection(f(), 'firmware_releases'), { version: '1.0.0' }));
    await assertFails(deleteDoc(doc(f(), 'firmware_releases/r1')));
  });
  test('KHÔNG đọc bé, buổi học, tiến độ, cảnh báo, chat, nhật ký, sự kiện, cấu hình nhà', async () => {
    for (const p of ['students/s1', 'sessions/ss1', 'vocab_progress/s1_cat', 'alerts/a1', 'tutor_chats/s1/messages/m1', 'access_log/l1', 'devices/d1/events/e1', 'device_configs/d1', 'schedules/sc1', 'settings/h1_privacy', 'vocab_sets/v1'])
      await assertFails(getDoc(doc(f(), p)));
    await assertFails(getDocs(collection(f(), 'students'))); await assertFails(getDocs(collection(f(), 'alerts')));
  });
  test('KHÔNG xoá/sửa dữ liệu nhà; chỉ ghi settings/pilot', async () => {
    await assertFails(deleteDoc(doc(f(), 'sessions/ss1'))); await assertFails(updateDoc(doc(f(), 'alerts/a1'), { status: 'closed' }));
    await assertSucceeds(setDoc(doc(f(), 'settings/pilot'), { checks: { web: true } }));
  });
});

describe('Firestore · chưa đăng nhập / role lạ', () => {
  test('không đọc/ghi gì', async () => {
    const f = fsOf(null, null); await assertFails(getDoc(doc(f, 'students/s1'))); await assertFails(getDoc(doc(f, 'firmware_releases/r1'))); await assertFails(setDoc(doc(f, 'students/z'), { hid: 'h1' }));
  });
  test('tài khoản không role (teacher cũ) bị khoá', async () => {
    const f = fsOf('t1', { role: 'teacher', hid: 'h1' }); await assertFails(getDoc(doc(f, 'students/s1'))); await assertFails(getDoc(doc(f, 'devices/d1')));
  });
  test('parent thiếu hid không đọc được gì', async () => {
    const f = fsOf('p9', { role: 'parent' }); await assertFails(getDocs(query(collection(f, 'students'), where('hid', '==', 'h1'))));
  });
});

describe('Realtime Database', () => {
  test('parent đọc robot của nhà mình (gồm who, hội thoại), không đọc nhà khác', async () => {
    const d = dbOf('p1', P1); await assertSucceeds(get(ref(d, 'devices/d1'))); await assertSucceeds(get(ref(d, 'devices/d1/who'))); await assertSucceeds(get(ref(d, 'devices/d1/convo/lines')));
    await assertFails(get(ref(d, 'devices/d2')));
  });
  test('admin chỉ đọc nhánh kỹ thuật; KHÔNG đọc who/convo/cả robot', async () => {
    const d = dbOf('ad', ADMIN);
    for (const p of ['status', 'telemetry', 'state', 'ota']) await assertSucceeds(get(ref(d, 'devices/d1/' + p)));
    await assertFails(get(ref(d, 'devices/d1/who'))); await assertFails(get(ref(d, 'devices/d1/convo/lines'))); await assertFails(get(ref(d, 'devices/d1')));
  });
  test('bé đọc robot nhà mình; không đọc nhà khác', async () => {
    const d = dbOf('stu1', S1); await assertSucceeds(get(ref(d, 'devices/d1/status'))); await assertFails(get(ref(d, 'devices/d2/status')));
  });
  test('parent điều khiển robot nhà mình (lái, lệnh), không nhà khác; drive ngoài khoảng bị chặn', async () => {
    const d = dbOf('p1', P1);
    await assertSucceeds(set(ref(d, 'devices/d1/control/drive'), { l: 50, r: 50, ttl: 400 }));
    await assertFails(set(ref(d, 'devices/d1/control/drive'), { l: 500, r: 50, ttl: 400 }));
    await assertSucceeds(push(ref(d, 'devices/d1/control/cmd_queue'), { type: 'say', params: { text: 'xin chào' } }));
    await assertSucceeds(push(ref(d, 'devices/d1/control/cmd_queue'), { type: 'enroll_voice', params: { studentId: 's1' } }));
    await assertFails(push(ref(d, 'devices/d1/control/cmd_queue'), { type: 'rm_rf' }));
    await assertFails(set(ref(d, 'devices/d2/control/drive'), { l: 10, r: 10, ttl: 400 }));
  });
  test('bé: chỉ expression/wake trên robot nhà mình; không lái/nói/reboot/robot khác', async () => {
    const d = dbOf('stu1', S1);
    await assertSucceeds(push(ref(d, 'devices/d1/control/cmd_queue'), { type: 'expression', params: { exp: 2 } })); await assertSucceeds(push(ref(d, 'devices/d1/control/cmd_queue'), { type: 'wake' }));
    for (const type of ['say', 'reboot', 'lesson', 'ota_check', 'estop']) await assertFails(push(ref(d, 'devices/d1/control/cmd_queue'), { type, params: { text: 'x' } }));
    await assertFails(set(ref(d, 'devices/d1/control/drive'), { l: 10, r: 10, ttl: 400 })); await assertFails(push(ref(d, 'devices/d2/control/cmd_queue'), { type: 'wake' }));
  });
  test('admin: chỉ lệnh OTA từ xa; không lái, không nói, không đăng ký giọng', async () => {
    const d = dbOf('ad', ADMIN);
    await assertSucceeds(push(ref(d, 'devices/d1/control/cmd_queue'), { type: 'ota_check' })); await assertSucceeds(push(ref(d, 'devices/d1/control/cmd_queue'), { type: 'ota_channel', params: { channel: 'beta' } }));
    for (const type of ['say', 'reboot', 'enroll_voice', 'expression']) await assertFails(push(ref(d, 'devices/d1/control/cmd_queue'), { type, params: {} }));
    await assertFails(set(ref(d, 'devices/d1/control/drive'), { l: 10, r: 10, ttl: 400 }));
  });
  test('chưa đăng nhập: không đọc/ghi', async () => {
    const d = dbOf(null, null); await assertFails(get(ref(d, 'devices/d1/status'))); await assertFails(push(ref(d, 'devices/d1/control/cmd_queue'), { type: 'wake' }));
  });
});
