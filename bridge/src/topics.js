// Hợp đồng topic MQTT. Giữ đồng bộ với docs/MQTT_TOPICS.md và firmware/src/modules/mqtt/mqtt_module.cpp
export const ROOT = 'mrobot/v1';

export const up = {            // robot -> cloud
  status: 'status', telemetry: 'telemetry', state: 'state', event: 'event',
  ack: 'ack', otaProgress: 'ota/progress', otaStatus: 'ota/status',
};

export const topicFor = (deviceId, rest) => `${ROOT}/${deviceId}/${rest}`;
export const allOtaOffer = (channel) => `${ROOT}/_all/ota/offer/${channel}`;

/** Tách "mrobot/v1/<id>/<rest...>" -> { deviceId, rest } hoặc null */
export function parseTopic(topic) {
  if (!topic.startsWith(ROOT + '/')) return null;
  const parts = topic.slice(ROOT.length + 1).split('/');
  const deviceId = parts.shift();
  if (!deviceId || deviceId === '_all') return null;
  return { deviceId, rest: parts.join('/') };
}

// Lệnh web được phép gửi (cmd_queue.type) -> topic suffix. Danh sách trắng, không nhận tuỳ ý.
export const CMD_WHITELIST = new Set([
  'stop', 'estop', 'expression', 'mode', 'wake', 'sleep', 'reboot', 'ota_check', 'ota_channel', 'auto', 'say', 'lesson', 'enroll_voice', 'enroll_card',
]);

export function validateCommand(type, params = {}) {
  if (!CMD_WHITELIST.has(type)) return 'unknown_cmd';
  const num = (v, lo, hi) => Number.isFinite(v) && v >= lo && v <= hi;
  if (type === 'expression' && !num(params.exp, 0, 31)) return 'bad_param';
  if (type === 'mode' && !num(params.mode, 0, 2)) return 'bad_param';
  if (type === 'ota_channel' && !['stable', 'beta'].includes(params.channel)) return 'bad_param';
  if (type === 'auto' && !['explore', 'patrol', 'dock'].includes(params.kind)) return 'bad_param';
  if (type === 'say' && !(typeof params.text === 'string' && params.text.length > 0 && params.text.length <= 120)) return 'bad_param';
  if ((type === 'enroll_voice' || type === 'enroll_card') && !(typeof params.studentId === 'string' && /^[\w-]{1,40}$/.test(params.studentId))) return 'bad_param';
  if (type === 'lesson') {
    const okStr = (v, n) => typeof v === 'string' && v.length > 0 && v.length <= n;
    if (!okStr(params.topic, 60) || !['vocab', 'listen', 'quiz', 'story'].includes(params.kind) || !num(params.level, 1, 5)) return 'bad_param';
    if (params.students !== undefined && !(Array.isArray(params.students) && params.students.length <= 8 && params.students.every((x) => okStr(x, 30)))) return 'bad_param';
  }
  return null;
}

export function validateDrive(d) {
  if (!d || typeof d !== 'object') return null;
  const clamp = (v) => Math.max(-100, Math.min(100, Math.round(Number(v) || 0)));
  const ttl = Math.max(100, Math.min(1000, Math.round(Number(d.ttl) || 400)));
  return { l: clamp(d.l), r: clamp(d.r), ttl };
}

/** So sánh semver "a.b.c" -> >0 nếu a>b */
export function cmpSemver(a, b) {
  const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
  return 0;
}

/** Chọn manifest mới nhất mỗi kênh từ danh sách release active (không canary). */
export function pickOffers(releases) {
  const best = {};
  for (const r of releases) {
    if (r.status !== 'active' || (r.rollout?.devices?.length)) continue;
    if (!best[r.channel] || cmpSemver(r.version, best[r.channel].version) > 0) best[r.channel] = r;
  }
  return best;
}

export const manifestOf = (r) => ({
  version: r.version, channel: r.channel, url: r.url, sha256: r.sha256, sig: r.sig, size: r.size,
});

// ---- Định danh bé (robot -> cloud). Xem docs/IDENTITY.md ----
const VIA = ['rfid', 'voice', 'manual'];
const sid = (v) => v === null || (typeof v === 'string' && /^[\w-]{1,40}$/.test(v));
/** `who`: bé nào đang học. studentId=null = chưa rõ. */
export function validateWho(d) {
  if (!d || typeof d !== 'object' || !sid(d.studentId) || !VIA.includes(d.via)) return null;
  const conf = Math.max(0, Math.min(1, Number(d.conf ?? (d.via === 'rfid' ? 1 : 0))));
  return { studentId: d.studentId, via: d.via, conf };
}
/** `session`: 1 buổi học. Trả về bản ghi sạch hoặc null. Nhận diện giọng < 0.8 => cần phụ huynh xác nhận (không tự gán). */
export function validateSession(d, now = Date.now()) {
  const who = validateWho(d); if (!who || !who.studentId) return null;
  const n = (v, lo, hi) => Number.isFinite(v) && v >= lo && v <= hi;
  const str = (v, m) => typeof v === 'string' && v.length > 0 && v.length <= m;
  if (!str(d.topic, 60) || !['vocab', 'listen', 'quiz', 'story'].includes(d.kind)) return null;
  if (!n(d.minutes, 0, 120) || !n(d.words, 0, 200) || !n(d.right, 0, d.words) || !n(d.wrong, 0, d.words)) return null;
  const start = n(d.start, 1e12, now + 60000) ? d.start : now;
  return { ...who, topic: d.topic, kind: d.kind, start, minutes: d.minutes, words: d.words, right: d.right, wrong: d.wrong, confirmed: who.via !== 'voice' || who.conf >= 0.8, source: 'robot' };
}
/** `progress`: kết quả từng từ (tối đa 50) */
export function validateProgress(d) {
  if (!d || typeof d.studentId !== 'string' || !sid(d.studentId) || !Array.isArray(d.items) || d.items.length > 50) return null;
  const items = d.items.filter((x) => x && typeof x.word === 'string' && x.word.length > 0 && x.word.length <= 40 && typeof x.ok === 'boolean').map((x) => ({ word: x.word, ok: x.ok }));
  return items.length ? { studentId: d.studentId, items } : null;
}
