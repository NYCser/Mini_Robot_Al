// ============================================================================
//  Bridge: Robot <-MQTT-> [bridge] <-> Firebase (RTDB: dữ liệu sống / Firestore: dữ liệu bền)
//  Web chỉ nói chuyện với Firebase; robot chỉ nói chuyện với MQTT. Bridge là chỗ duy nhất biết cả hai.
// ============================================================================
import mqtt from 'mqtt';
import admin from 'firebase-admin';
import { startTutor } from './tutor.js';
import { buildRobotSchedules } from './kid_schedule.js';
import { validateWho, validateSession, validateProgress, ROOT, topicFor, parseTopic, validateCommand, validateDrive, pickOffers, manifestOf, allOtaOffer } from './topics.js';

admin.initializeApp({ databaseURL: process.env.FIREBASE_DATABASE_URL });
const rtdb = admin.database();
const fs = admin.firestore();
const TS = admin.database.ServerValue.TIMESTAMP;

const client = mqtt.connect(process.env.MQTT_URL || 'mqtt://localhost:1883', {
  username: process.env.MQTT_USER, password: process.env.MQTT_PASS,
  clientId: 'bridge-' + Math.random().toString(16).slice(2, 8), reconnectPeriod: 2000,
});
const log = (...a) => console.log(new Date().toISOString(), ...a);
const pub = (topic, obj, opts = {}) => client.publish(topic, typeof obj === 'string' ? obj : JSON.stringify(obj), { qos: 0, ...opts });

// Nhà sở hữu từng robot (Firestore devices/<id>.hid) → ghi sang RTDB để rules biết, và gắn hid cho mọi dữ liệu robot gửi lên
const hidOf = new Map();
function syncHid() {
  fs.collection('devices').onSnapshot((qs) => qs.docChanges().forEach(async (c) => {
    const hid = c.doc.data().hid; if (!hid) return; hidOf.set(c.doc.id, hid);
    await rtdb.ref(`devices/${c.doc.id}/hid`).set(hid);
  }), (e) => log('devices listener lỗi', e.message));
}
let started = false;
client.on('connect', () => {
  log('MQTT connected');
  client.subscribe(`${ROOT}/+/#`, { qos: 1 });
  if (!started) { started = true; syncOffers(); syncSchedules(); syncConfigs(); syncHid(); startTutor(fs); }   // listener Firestore chỉ đăng ký 1 lần; onSnapshot tự phát lại retained khi dữ liệu đổi
});
client.on('error', (e) => log('MQTT error', e.message));

// ---------------------------------------------------------------------------
//  1) ROBOT -> FIREBASE
// ---------------------------------------------------------------------------
client.on('message', async (topic, buf) => {
  const t = parseTopic(topic);
  if (!t) return;
  let data = null;
  try { data = buf.length ? JSON.parse(buf.toString()) : null; } catch { return; }
  const ref = rtdb.ref(`devices/${t.deviceId}`);
  try {
    switch (t.rest) {
      case 'status':
        await ref.child('status').set({ ...(data || { online: false }), ts: TS });
        if (data?.online) await fs.doc(`devices/${t.deviceId}`).set({ fw: data.fw, channel: data.ch, lastSeen: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
        break;
      case 'telemetry': { const { who: _drop, ...tele } = data || {}; await ref.child('telemetry').set({ ...tele, ts: TS }); break; }   // telemetry KHÔNG mang danh tính bé (quản trị sản phẩm đọc được nhánh này)
      case 'who': { const w = validateWho(data); if (w) await ref.child('who').set({ ...w, ts: TS }); break; }              // chỉ phụ huynh/bé của nhà đọc (rules)
      case 'session': {
        const s = validateSession(data); const hid = hidOf.get(t.deviceId); if (!s || !hid) break;
        const st = await fs.doc('students/' + s.studentId).get();
        if (!st.exists || st.data().hid !== hid || !st.data().consent) { log('session bị bỏ: bé không thuộc nhà/chưa đồng ý', t.deviceId); break; }
        await fs.collection('sessions').add({ ...s, hid, deviceId: t.deviceId, createdAt: admin.firestore.FieldValue.serverTimestamp() }); break;
      }
      case 'progress': {
        const p = validateProgress(data); const hid = hidOf.get(t.deviceId); if (!p || !hid) break;
        const st = await fs.doc('students/' + p.studentId).get(); if (!st.exists || st.data().hid !== hid || !st.data().consent) break;
        const b = fs.batch(); const FV = admin.firestore.FieldValue;
        for (const x of p.items) b.set(fs.doc(`vocab_progress/${p.studentId}_${x.word.replace(/[^\w-]/g, '_')}`), { hid, studentId: p.studentId, word: x.word, right: FV.increment(x.ok ? 1 : 0), wrong: FV.increment(x.ok ? 0 : 1), last: FV.serverTimestamp() }, { merge: true });
        await b.commit(); break;
      }
      case 'state':     await ref.child('state').set({ ...data, ts: TS }); break;
      case 'ota/progress': await ref.child('ota/progress').set({ ...data, ts: TS }); break;
      case 'ota/status':
        await ref.child('ota/status').set({ ...data, ts: TS });
        await fs.collection(`devices/${t.deviceId}/events`).add({ type: 'ota_' + data.ev, ...data, at: admin.firestore.FieldValue.serverTimestamp() });
        break;
      case 'ack':  if (data?.id) await ref.child(`acks/${data.id}`).set({ ...data, ts: TS }); break;
      case 'event':
        await fs.collection(`devices/${t.deviceId}/events`).add({ ...data, at: admin.firestore.FieldValue.serverTimestamp() });
        break;
    }
  } catch (e) { log('firebase write error', t.deviceId, t.rest, e.message); }
});

// ---------------------------------------------------------------------------
//  2) FIREBASE -> ROBOT  (lệnh)
// ---------------------------------------------------------------------------
const watched = new Set();
rtdb.ref('devices').on('child_added', (snap) => attachDevice(snap.key));

function attachDevice(id) {
  if (watched.has(id)) return; watched.add(id);
  const ctl = rtdb.ref(`devices/${id}/control`);

  // Lái: node ghi đè liên tục (không xếp hàng) -> luôn là giá trị mới nhất
  ctl.child('drive').on('value', (s) => {
    const d = validateDrive(s.val());
    if (d) pub(topicFor(id, 'cmd/drive'), d);
  });

  // Lệnh rời rạc: hàng đợi, xử lý xong thì xoá
  ctl.child('cmd_queue').on('child_added', async (s) => {
    const { type, params } = s.val() || {};
    const err = validateCommand(type, params);
    if (err) { await rtdb.ref(`devices/${id}/acks/${s.key}`).set({ id: s.key, ok: false, err, ts: TS }); }
    else pub(topicFor(id, `cmd/${type}`), { id: s.key, ...(params || {}) }, { qos: 1 });
    await s.ref.remove();
  });
  log('watching device', id);
}

// ---------------------------------------------------------------------------
//  3) FIRESTORE -> ROBOT (OTA offer + lịch trình), retained để robot mới online cũng nhận
// ---------------------------------------------------------------------------
let lastCanaryTopics = new Set();
function syncOffers() {
  fs.collection('firmware_releases').where('status', '==', 'active').onSnapshot((qs) => {
    const releases = qs.docs.map((d) => ({ id: d.id, ...d.data() }));
    const best = pickOffers(releases);
    const now = new Set();
    for (const ch of ['stable', 'beta']) {
      const topic = allOtaOffer(ch); now.add(topic);
      if (best[ch]) pub(topic, manifestOf(best[ch]), { qos: 1, retain: true });
      else pub(topic, '', { qos: 1, retain: true });          // xoá retained khi không còn bản active
    }
    // Canary: release có rollout.devices -> chỉ gửi vào topic riêng từng robot
    const canary = new Set();
    for (const r of releases.filter((x) => x.rollout?.devices?.length))
      for (const dev of r.rollout.devices) { const tp = topicFor(dev, `ota/offer/${r.channel}`); canary.add(tp); pub(tp, manifestOf(r), { qos: 1, retain: true }); }
    for (const tp of lastCanaryTopics) if (!canary.has(tp)) pub(tp, '', { qos: 1, retain: true });   // thu hồi canary -> xoá retained
    lastCanaryTopics = canary;
    log('OTA offers synced', Object.fromEntries(Object.entries(best).map(([k, v]) => [k, v.version])));
  }, (e) => log('offers listener error', e.message));
}

function syncSchedules() {
  // Lịch của phụ huynh giữ nguyên; lịch do bé đặt được kiểm lại + chuẩn hoá (kid_schedule.js) rồi mới gửi robot.
  fs.collection('schedules').onSnapshot(async (qs) => {
    try {
      const all = qs.docs.map((d) => ({ id: d.id, ...d.data() }));
      const needKid = all.some((s) => s.createdBy === 'student');
      let studentsById = {}, topicsByHid = {};
      if (needKid) {
        (await fs.collection('students').get()).forEach((d) => { studentsById[d.id] = d.data(); });
        (await fs.collection('vocab_sets').get()).forEach((d) => { const v = d.data(); (topicsByHid[v.hid] ||= []).push(v.topic); });
      }
      const byDev = {};
      for (const s of buildRobotSchedules(all, studentsById, topicsByHid)) { const { updatedAt, locked, createdBy, studentId, hid, ...item } = s; (byDev[s.deviceId] ||= []).push(item); }
      const devs = new Set([...all.map((s) => s.deviceId).filter(Boolean)]);
      for (const dev of devs) pub(topicFor(dev, 'schedule/set'), { kind: 'schedule', items: byDev[dev] || [] }, { qos: 1, retain: true });   // danh sách rỗng cũng gửi: xoá lịch cũ trên robot
    } catch (e) { log('syncSchedules lỗi', e.message); }
  }, (e) => log('schedules listener error', e.message));
}

// Cấu hình robot (tốc độ tối đa, âm lượng, kiểu mắt, persona…) từ web -> robot (retained: robot mới bật cũng nhận)
let cfgListening = false;
function syncConfigs() {
  if (cfgListening) { return; } cfgListening = true;
  fs.collection('device_configs').onSnapshot((qs) => {
    for (const d of qs.docs) { const { updatedAt, ...cfg } = d.data(); pub(topicFor(d.id, 'config/set'), cfg, { qos: 1, retain: true }); }
  }, (e) => { cfgListening = false; log('configs listener error', e.message); });
}

process.on('SIGTERM', () => { client.end(); process.exit(0); });
