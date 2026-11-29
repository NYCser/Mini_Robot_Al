import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sanitizeKidItem, buildRobotSchedules, KID_MAX, DEFS } from '../src/kid_schedule.js';
import { render, webFile } from '../scripts/gen_kid_defs.mjs';

const st = { hid: 'h1', nick: 'Bông', consent: true, scheduleAllowed: true, prefs: {} };
const ctx = { student: st, topics: ['Animals'] };
const base = { id: 'a', deviceId: 'd1', hid: 'h1', studentId: 's1', createdBy: 'student', name: 'x', time: '07:00', days: [1, 2], enabled: true };
const mk = (action, o = {}) => sanitizeKidItem({ ...base, action, ...o }, ctx);

test('web/js/kid-defs.js khớp kid_defs.json (nếu fail: chạy node scripts/gen_kid_defs.mjs)', () => { assert.equal(readFileSync(webFile, 'utf8'), render()); });

test('BÁO THỨC: chuông + câu nói + âm lượng + báo lại', () => {
  const r = mk({ type: 'alarm', tone: 'bird', phrase: 'a1', volume: 'mid', snooze: 5 });
  assert.deepEqual(r[0].action, { type: 'alarm', tone: 'bird', text: 'Dậy thôi Bông ơi, trời sáng rồi!', volume: 65, snoozeMin: 5 });
  for (const bad of [{ tone: 'siren' }, { phrase: 'tuỳ ý' }, { volume: 'max' }, { snooze: 60 }]) assert.equal(mk({ type: 'alarm', tone: 'bird', phrase: 'a1', volume: 'mid', snooze: 0, ...bad }), null);
});
test('NHẮC HỌC: số phút chèn vào câu', () => {
  assert.equal(mk({ type: 'remind', kind: 'study', phrase: 'p1', minutes: 10 })[0].action.text, 'Bông ơi, đến giờ học 10 phút rồi nhé!');
  assert.equal(mk({ type: 'remind', kind: 'study', phrase: 'p1', minutes: 99 }), null);
});
test('UỐNG NƯỚC: lặp mỗi X phút đến giờ kết thúc → nhiều việc', () => {
  const r = mk({ type: 'remind', kind: 'water', every: 60, until: '10:00' }); assert.deepEqual(r.map((x) => x.time), ['07:00', '08:00', '09:00', '10:00']);
  assert.equal(mk({ type: 'remind', kind: 'water', every: 60, until: '06:30' }), null); assert.equal(mk({ type: 'remind', kind: 'water', every: 60, until: '22:00' }), null);
  assert.ok(mk({ type: 'remind', kind: 'water', every: 60, until: '21:00' }, { time: '06:00' }).length <= 12);
});
test('VẬN ĐỘNG / KHEN: mỗi loại câu riêng; khen kèm mặt vui', () => {
  assert.match(mk({ type: 'remind', kind: 'stretch', move: 'jump' })[0].action.text, /Nhảy tại chỗ/);
  const c = mk({ type: 'remind', kind: 'cheer', style: 'smart' }); assert.equal(c.length, 2); assert.deepEqual(c[1].action, { type: 'expression', exp: 2 });
});
test('ĐI NGỦ: lời chúc, tuỳ chọn cho robot đi ngủ sau 2 phút', () => {
  const r = mk({ type: 'remind', kind: 'bedtime', wish: 'w2', sleepAfter: true }, { time: '20:30' }); assert.equal(r.length, 2); assert.equal(r[1].time, '20:32'); assert.deepEqual(r[1].action, { type: 'sleep' });
  assert.equal(mk({ type: 'remind', kind: 'bedtime', wish: 'w1', sleepAfter: false }).length, 1);
});
test('MẶT VUI: biểu cảm trong danh sách, chào kèm theo tuỳ chọn', () => {
  assert.equal(mk({ type: 'expression', exp: 4, greet: true }).length, 2); assert.equal(mk({ type: 'expression', exp: 10, greet: false }), null);
});
test('ÔN TỪ: chủ đề thuộc nhà, kiểu bài + mức độ hợp lệ, chỉ gắn cho chính bé', () => {
  assert.deepEqual(mk({ type: 'lesson', topic: 'Animals', kind: 'quiz', level: 2 })[0].action, { type: 'lesson', topic: 'Animals', kind: 'quiz', level: 2, students: ['s1'] });
  for (const a of [{ topic: 'Lạ' }, { kind: 'hack' }, { level: 9 }]) assert.equal(mk({ type: 'lesson', topic: 'Animals', kind: 'vocab', level: 1, ...a }), null);
});
test('chặn loại khác (say tự do, auto, reboot, sleep trần…) và chữ tự do', () => {
  for (const a of [{ type: 'say', text: 'bất kỳ' }, { type: 'auto', kind: 'explore' }, { type: 'reboot' }, { type: 'sleep' }, { type: 'remind', kind: 'study', phrase: 'p1', minutes: 5, text: 'x' }, { type: 'remind', kind: 'zzz' }]) {
    const r = mk(a); assert.ok(r === null || r.every((x) => x.action.type !== 'say' || !String(x.action.text).includes('bất kỳ')));
  }
  assert.equal(mk({ type: 'say', text: 'x' }), null); assert.equal(mk({ type: 'auto', kind: 'explore' }), null); assert.equal(mk({ type: 'reboot' }), null);
});
test('khung giờ, ngày, quyền, consent', () => {
  const a = { type: 'remind', kind: 'cheer', style: 'kind' };
  for (const time of ['05:59', '21:01', '25:00', 'abc']) assert.equal(mk(a, { time }), null);
  assert.equal(mk(a, { days: [7] }), null); assert.equal(mk(a, { days: [] }), null);
  assert.equal(sanitizeKidItem({ ...base, action: a }, { ...ctx, student: { ...st, scheduleAllowed: false } }), null); assert.equal(sanitizeKidItem({ ...base, action: a }, { ...ctx, student: { ...st, consent: false } }), null);
});
test('tên bé được làm sạch trước khi vào câu nói', () => {
  const r = sanitizeKidItem({ ...base, action: { type: 'remind', kind: 'cheer', style: 'kind' } }, { ...ctx, student: { ...st, prefs: { callName: 'Bông <b>hack</b>' } } });
  assert.ok(!r[0].action.text.includes('<'));
});
test('LỊCH MẪU CỦA PHỤ HUYNH: bé chọn lại, giữ nguyên việc; không sửa được; phải bật kidPick', () => {
  const tpl = { id: 'T1', hid: 'h1', deviceId: 'd1', name: 'Giờ đánh răng', time: '20:00', days: [0], enabled: true, kidPick: true, action: { type: 'say', text: 'Đánh răng nào cả nhà ơi!' } };
  const inst = { ...base, id: 'k1', name: 'Giờ đánh răng', templateId: 'T1', action: tpl.action, time: '20:15' };
  const out = buildRobotSchedules([tpl, inst], { s1: st }, {}); const kid = out.find((x) => x.id === 'k1#0');
  assert.deepEqual(kid.action, tpl.action); assert.equal(kid.time, '20:15');
  assert.equal(buildRobotSchedules([tpl, { ...inst, action: { type: 'say', text: 'đã sửa' } }], { s1: st }, {}).some((x) => String(x.id).startsWith('k1')), false);
  assert.equal(buildRobotSchedules([{ ...tpl, kidPick: false }, inst], { s1: st }, {}).some((x) => String(x.id).startsWith('k1')), false);
  assert.equal(buildRobotSchedules([{ ...tpl, action: { type: 'reboot' } }, { ...inst, action: { type: 'reboot' } }], { s1: st }, {}).some((x) => String(x.id).startsWith('k1')), false);
  assert.equal(buildRobotSchedules([{ ...tpl, hid: 'h2' }, inst], { s1: st }, {}).some((x) => String(x.id).startsWith('k1')), false);
});
test('buildRobotSchedules: giữ lịch phụ huynh, tối đa 5 lịch/bé, bỏ khoá/tắt/khác nhà', () => {
  const kid = (i, extra = {}) => ({ ...base, id: 'k' + i, action: { type: 'remind', kind: 'cheer', style: 'kind' }, ...extra });
  const parent = { id: 'p1', deviceId: 'd1', hid: 'h1', name: 'Sáng', time: '07:00', days: [1], action: { type: 'say', text: 'Chào buổi sáng' }, enabled: true, kidPick: true };
  const out = buildRobotSchedules([parent, ...[1, 2, 3, 4, 5, 6, 7].map((i) => kid(i)), kid(8, { id: 'z', locked: true }), kid(9, { id: 'y', enabled: false }), kid(10, { id: 'w', hid: 'h2' })], { s1: st }, { h1: ['Animals'] });
  assert.equal(new Set(out.filter((x) => x.id.includes('#')).map((x) => x.id.split('#')[0])).size, KID_MAX);
  assert.ok(out.some((x) => x.id === 'p1' && x.action.text === 'Chào buổi sáng' && x.kidPick === undefined)); assert.ok(!out.some((x) => /^(z|y|w)#/.test(x.id)));
});
test('DEFS: mọi câu mẫu có chỗ chèn tên', () => {
  const all = [...Object.values(DEFS.alarmPhrases), ...Object.values(DEFS.study.phrases), DEFS.water.phrase, ...Object.values(DEFS.stretch.moves).map((m) => m.text), ...Object.values(DEFS.cheer.styles).map((m) => m.text), ...Object.values(DEFS.bedtime.wishes), DEFS.greet];
  for (const t of all) assert.ok(t.includes('{name}'), t);
});
