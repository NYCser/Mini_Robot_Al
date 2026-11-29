// Lịch do BÉ tự đặt → lọc/chuẩn hoá trước khi gửi xuống robot. Phần thuần (không mạng), có test: test/kid_schedule.test.js
// Lớp bảo vệ thứ 2 (lớp 1 là Firestore rules): bridge không tin dữ liệu, tự kiểm lại mọi lịch createdBy:'student'.
// MỖI LOẠI LỊCH CÓ BỘ THAM SỐ RIÊNG (báo thức: chuông/âm lượng/báo lại; nhắc học: số phút; uống nước: lặp mỗi X phút; …) –
// danh sách lựa chọn và câu mẫu nằm ở kid_defs.json (web dùng bản sinh ra kid-defs.js). Bé KHÔNG nhập chữ tự do.
import { readFileSync } from 'node:fs';
export const DEFS = JSON.parse(readFileSync(new URL('./kid_defs.json', import.meta.url), 'utf8'));
export const KID_MAX = DEFS.max, KID_FROM = DEFS.from, KID_TO = DEFS.to;
export const KID_EXPR = Object.keys(DEFS.expressions).map(Number);

const cleanName = (n) => String(n ?? '').replace(/[^\p{L}\p{N} ]/gu, '').trim().slice(0, 20) || 'bạn nhỏ';
const timeOk = (t) => typeof t === 'string' && /^\d\d:\d\d$/.test(t) && t >= KID_FROM && t <= KID_TO;
const addMin = (t, m) => { const x = Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) + m; return String(Math.floor(x / 60) % 24).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0'); };
const has = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
const inList = (arr, v) => arr.includes(v);
const fill = (txt, name, min) => txt.replace('{name}', name).replace('{min}', String(min ?? ''));

// ---- mỗi loại một "trình dựng" riêng: nhận action của bé, trả danh sách việc robot [{time offset, action}] hoặc null ----
const BUILD = {
  alarm(a, ctx) {
    if (!has(DEFS.tones, a.tone) || !has(DEFS.alarmPhrases, a.phrase) || !has(DEFS.volumes, a.volume) || !inList(DEFS.snooze, a.snooze)) return null;
    return [{ at: 0, action: { type: 'alarm', tone: a.tone, text: fill(DEFS.alarmPhrases[a.phrase], ctx.name), volume: DEFS.volumes[a.volume], snoozeMin: a.snooze } }];
  },
  remind(a, ctx) {
    switch (a.kind) {
      case 'study':   if (!has(DEFS.study.phrases, a.phrase) || !inList(DEFS.study.minutes, a.minutes)) return null;
                      return [{ at: 0, action: { type: 'say', text: fill(DEFS.study.phrases[a.phrase], ctx.name, a.minutes) } }];
      case 'water': { if (!inList(DEFS.water.every, a.every) || !timeOk(a.until) || a.until < ctx.time) return null;
                      const out = []; for (let m = 0; out.length < 12 && addMin(ctx.time, m) <= a.until && addMin(ctx.time, m) >= ctx.time; m += a.every) out.push({ at: m, action: { type: 'say', text: fill(DEFS.water.phrase, ctx.name) } });
                      return out; }
      case 'stretch': if (!has(DEFS.stretch.moves, a.move)) return null;
                      return [{ at: 0, action: { type: 'say', text: fill(DEFS.stretch.moves[a.move].text, ctx.name) } }];
      case 'cheer':   if (!has(DEFS.cheer.styles, a.style)) return null;
                      return [{ at: 0, action: { type: 'say', text: fill(DEFS.cheer.styles[a.style].text, ctx.name) } }, { at: 0, action: { type: 'expression', exp: 2 } }];
      case 'bedtime': if (!has(DEFS.bedtime.wishes, a.wish) || typeof a.sleepAfter !== 'boolean') return null;
                      return [{ at: 0, action: { type: 'say', text: fill(DEFS.bedtime.wishes[a.wish], ctx.name) } }, ...(a.sleepAfter ? [{ at: 2, action: { type: 'sleep' } }] : [])];
      default: return null;
    }
  },
  expression(a, ctx) {
    if (!KID_EXPR.includes(a.exp) || typeof a.greet !== 'boolean') return null;
    return [{ at: 0, action: { type: 'expression', exp: a.exp } }, ...(a.greet ? [{ at: 0, action: { type: 'say', text: fill(DEFS.greet, ctx.name) } }] : [])];
  },
  lesson(a, ctx) {
    if (typeof a.topic !== 'string' || !ctx.topics.includes(a.topic) || !has(DEFS.lessonKinds, a.kind) || ![1, 2, 3].includes(a.level)) return null;
    return [{ at: 0, action: { type: 'lesson', topic: a.topic, kind: a.kind, level: a.level, students: [ctx.studentId] } }];
  },
};

/** Lịch mẫu của phụ huynh được bé chọn lại: việc giữ NGUYÊN do phụ huynh soạn, chỉ giờ/ngày là của bé. */
function fromTemplate(s, tpl) {
  if (!tpl || tpl.hid !== s.hid || tpl.createdBy === 'student' || tpl.kidPick !== true) return null;
  const ta = tpl.action || {}; if (!DEFS.templateAllowed.includes(ta.type)) return null;
  if (JSON.stringify(ta) !== JSON.stringify(s.action) || tpl.name !== s.name) return null;     // bé không được sửa việc
  return [{ at: 0, action: ta }];
}

/** Biến 1 lịch của bé thành 0..n việc robot hiểu được (có thể nhiều việc: nước lặp lại, đi ngủ = chúc + ngủ…), hoặc null. */
export function sanitizeKidItem(s, { student, topics, template }) {
  if (!student || !student.scheduleAllowed || !student.consent) return null;
  if (!timeOk(s.time) || !Array.isArray(s.days) || !s.days.length || s.days.length > 7 || s.days.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) return null;
  const a = s.action || {}; const name = cleanName((student.prefs && student.prefs.callName) || student.nick);
  let steps = s.templateId ? fromTemplate(s, template) : (has(BUILD, a.type) ? BUILD[a.type](a, { name, topics, time: s.time, studentId: s.studentId }) : null);
  if (!steps || !steps.length) return null;
  return steps.map((p, i) => ({ id: `${s.id}#${i}`, deviceId: s.deviceId, name: String(s.name ?? '').slice(0, 40), time: addMin(s.time, p.at), days: s.days, enabled: true, action: p.action }));
}

/**
 * schedules: mọi lịch (mọi nhà); studentsById: {id: studentDoc}; topicsByHid: {hid: [topic]}.
 * Trả về danh sách gửi robot: lịch phụ huynh giữ nguyên; lịch bé đã lọc/mở rộng, tối đa KID_MAX lịch/bé (cũ nhất trước); bỏ lịch tắt/khoá.
 */
export function buildRobotSchedules(schedules, studentsById, topicsByHid) {
  const out = []; const perKid = {}; const byId = Object.fromEntries(schedules.map((s) => [s.id, s]));
  const sorted = [...schedules].sort((x, y) => String(x.id).localeCompare(String(y.id)));
  for (const s of sorted) {
    if (!s.deviceId || s.enabled === false) continue;
    if (s.createdBy !== 'student') { const { kidPick, ...rest } = s; out.push(rest); continue; }
    const st = studentsById[s.studentId]; if (!st || st.hid !== s.hid) continue;           // bé phải thuộc cùng nhà với lịch
    if (s.locked) continue;                                                                // phụ huynh khoá
    if ((perKid[s.studentId] = (perKid[s.studentId] || 0) + 1) > KID_MAX) continue;
    const k = sanitizeKidItem(s, { student: st, topics: topicsByHid[s.hid] || [], template: s.templateId ? byId[s.templateId] : null }); if (k) out.push(...k);
  }
  return out;
}
