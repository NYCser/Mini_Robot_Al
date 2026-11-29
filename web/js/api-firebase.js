/* ============================================================================
   api-firebase.js – backend THẬT (Firebase compat SDK nạp từ CDN, không cần bundler).
   Mô hình dữ liệu + rules: docs/FIREBASE.md, firebase/*.rules.
   Lưu ý: Firebase Auth cần http(s) (localhost cũng được) – KHÔNG chạy với file://. Demo mode thì chạy file:// bình thường.
   ============================================================================ */
(function () {
  const VER = '10.14.1';
  const loadScript = (src) => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Không tải được ' + src)); document.head.append(s); });

  MR.createFirebaseApi = function (cfg) {
    let auth, rtdb, fs, F, user = null, role = 'none', studentId = null, hid = null;
    const ready = (async () => {
      for (const m of ['app', 'auth', 'database', 'firestore', 'functions']) await loadScript(`https://www.gstatic.com/firebasejs/${VER}/firebase-${m}-compat.js`);
      firebase.initializeApp(cfg); auth = firebase.auth(); rtdb = firebase.database(); fs = firebase.firestore(); F = firebase.firestore.FieldValue;
    })();
    const lazy = (setup) => { let un = null, dead = false; ready.then(() => { if (!dead) un = setup(); }).catch((e) => MR.ui.toast(e.message)); return () => { dead = true; un && un(); }; };
    const docs = (qs) => qs.docs.map((d) => ({ id: d.id, ...d.data() }));
    const ms = (v) => (v && v.toMillis ? v.toMillis() : v || Date.now());
    // Mô hình HỘ GIA ĐÌNH: mọi bản ghi có `hid`. Phụ huynh đọc/ghi mọi thứ cùng hid; bé chỉ đọc của chính mình; admin KHÔNG đọc dữ liệu của bé (rules ép).
    const scoped = (col) => (role === 'student' ? (col === 'students' ? fs.collection(col).where(firebase.firestore.FieldPath.documentId(), '==', studentId) : col === 'vocab_sets' ? fs.collection(col).where('hid', '==', hid) : fs.collection(col).where('studentId', '==', studentId)) : fs.collection(col).where('hid', '==', hid));
    const hkey = (k) => (k === 'pilot' ? k : hid + '_' + k);   // cài đặt riêng từng nhà (pilot là của quản trị sản phẩm)
    const liveCol = (col, cb, map) => lazy(() => scoped(col).onSnapshot((qs) => cb(docs(qs).map(map || ((x) => x))), (e) => MR.ui.toast(col + ': ' + e.message)));
    const colTime = (x) => ({ ...x, at: ms(x.at), start: ms(x.start), next: ms(x.next), last: ms(x.last) });

    return {
      demo: false,
      onAuth(cb) {
        ready.then(() => auth.onAuthStateChanged(async (u) => {
          user = u; if (!u) return cb(null);
          const tok = await u.getIdTokenResult(); role = tok.claims.role || 'none'; studentId = tok.claims.studentId || null; hid = tok.claims.hid || null;
          // Học sinh đăng nhập bằng "mã HS + PIN" → bên dưới là email nội bộ <mã>@hs.mini-robot.local
          cb({ email: u.email, uid: u.uid, role, studentId, hid, name: role === 'student' ? 'Em ' + (u.displayName || u.email.split('@')[0]) : u.displayName });
        }));
      },
      async signIn(e, p, kind) { await ready; if (kind === 'student') e = String(e).trim().toLowerCase() + '@hs.mini-robot.local'; return auth.signInWithEmailAndPassword(e, p); },
      // ---- học sinh tự dùng (rules: firestore.rules mục student) ----
      async saveMyPrefs(p) { await ready; return fs.doc('students/' + studentId).update({ prefs: p }); },
      async recordQuiz({ topic, answers }) {
        await ready; const right = answers.filter((a) => a.ok).length; const b = fs.batch();
        b.set(fs.collection('sessions').doc(), { hid, studentId, deviceId: 'web', topic, kind: 'quiz', start: F.serverTimestamp(), minutes: Math.max(1, Math.round(answers.length / 2)), words: answers.length, right, wrong: answers.length - right, source: 'web' });
        answers.forEach((a) => b.set(fs.doc('vocab_progress/' + studentId + '_' + a.word.replace(/[^\w-]/g, '_')), { hid, studentId, word: a.word, right: F.increment(a.ok ? 1 : 0), wrong: F.increment(a.ok ? 0 : 1), box: a.ok ? 2 : 1, last: F.serverTimestamp(), next: F.serverTimestamp() }, { merge: true }));
        return b.commit();
      },
      // Gia sư AI: web chỉ ghi câu hỏi; dịch vụ AI (AI team) trả lời bằng cách ghi who:'tutor' vào cùng collection
      onTutor(cb) { return lazy(() => fs.collection(`tutor_chats/${studentId}/messages`).orderBy('at').limitToLast(40).onSnapshot((qs) => cb(docs(qs).map((x) => ({ ...x, at: ms(x.at) }))))); },
      async tutorAsk(text) { await ready; return fs.collection(`tutor_chats/${studentId}/messages`).add({ who: 'child', text: String(text).slice(0, 200), at: F.serverTimestamp() }); },
      onMe(cb) { return lazy(() => (role === 'student' && studentId ? fs.doc('students/' + studentId).onSnapshot((d) => cb(d.exists ? { id: d.id, ...d.data() } : null)) : (cb(null), null))); },
      async signOut() { await ready; return auth.signOut(); },

      // ---- robot ----
      onDevices(cb) { return lazy(() => (role === 'admin' ? fs.collection('devices') : fs.collection('devices').where('hid', '==', hid)).onSnapshot((qs) => cb(docs(qs).map((d) => ({ id: d.id, name: d.name || d.id, class: d.class || '', hid: d.hid }))))); },
      onDevice(id, cb) {
        return lazy(() => {
          const st = { online: false, state: '—', expression: 1, telemetry: null, ota: {} }; const emit = () => cb({ ...st }); const b = `devices/${id}`;
          const subs = [
            ['status', (v) => { st.online = !!v?.online; }], ['telemetry', (v) => { st.telemetry = v; st.state = v?.state || st.state; }],
            ['state', (v) => { if (v?.state) st.state = v.state; }], ['ota', (v) => { v = v || {}; st.ota = { progress: v.progress?.pct ?? null, status: v.status ? `${v.status.ev} (${v.status.fw})` : '' }; }],
          ].map(([p, fn]) => { const r = rtdb.ref(`${b}/${p}`); const h = r.on('value', (s) => { fn(s.val()); emit(); }); return () => r.off('value', h); });
          return () => subs.forEach((f) => f());
        });
      },
      async drive(id, { l, r, ttl }) { await ready; return rtdb.ref(`devices/${id}/control/drive`).set({ l, r, ttl, seq: Date.now() % 1e9 }); },
      async command(id, type, params = {}) { await ready; return rtdb.ref(`devices/${id}/control/cmd_queue`).push({ type, params, ts: Date.now() }); },
      onConfig(id, cb) { return lazy(() => fs.doc(`device_configs/${id}`).onSnapshot((d) => cb(d.exists ? d.data() : {}))); },
      async saveConfig(id, obj) { await ready; return fs.doc(`device_configs/${id}`).set({ ...obj, updatedAt: F.serverTimestamp() }, { merge: true }); },   // bridge đẩy xuống robot qua MQTT config/set
      onEvents(id, cb) { return lazy(() => fs.collection(`devices/${id}/events`).orderBy('at', 'desc').limit(40).onSnapshot((qs) => cb(docs(qs).map(colTime)))); },
      onConvo(id, cb) { return lazy(() => { const r = rtdb.ref(`devices/${id}/convo/lines`).limitToLast(30); const h = r.on('value', (s) => { const v = s.val() || {}; cb(Object.values(v)); }); return () => r.off('value', h); }); },

      // ---- lịch ----
      onSchedules(id, cb) { return lazy(() => (role === 'student' ? fs.collection('schedules').where('hid', '==', hid).where('studentId', '==', studentId).where('deviceId', '==', id) : fs.collection('schedules').where('hid', '==', hid).where('deviceId', '==', id)).onSnapshot((qs) => cb(docs(qs)))); },
      async saveSchedule(s) { await ready; return fs.collection('schedules').add(role === 'student' ? { ...s, hid, studentId, createdBy: 'student', updatedAt: F.serverTimestamp() } : { ...s, hid, updatedAt: F.serverTimestamp() }); },
      // Lịch mẫu của phụ huynh (kidPick=true) hiện trong màn “Lịch của em” để bé chọn giờ/ngày
      onKidTemplates(id, cb) { return lazy(() => fs.collection('schedules').where('hid', '==', hid).where('kidPick', '==', true).where('deviceId', '==', id).onSnapshot((qs) => cb(docs(qs).filter((x) => x.createdBy !== 'student')))); },
      async lockSchedule(id, locked) { await ready; return fs.doc('schedules/' + id).update(locked ? { locked: true, enabled: false } : { locked: false }); },   // phụ huynh khoá lịch của bé (bé không bật lại được)
      async deleteSchedule(id) { await ready; return fs.doc('schedules/' + id).delete(); },
      async toggleSchedule(id, on) { await ready; return fs.doc('schedules/' + id).update({ enabled: on }); },

      // ---- OTA ----
      onReleases(cb) { return lazy(() => fs.collection('firmware_releases').onSnapshot((qs) => cb(docs(qs)))); },
      async setReleaseStatus(id, status) { await ready; return fs.doc('firmware_releases/' + id).update({ status }); },

      // ---- lớp học ----
      onStudents(cb) { return liveCol('students', cb); },
      async saveStudent(s) { await ready; const { id, ...d } = s; d.hid = hid; return id ? fs.doc('students/' + id).set(d, { merge: true }) : fs.collection('students').add(d); },
      async deleteStudent(id) { await ready; try { await this.deleteChildAccount(id); } catch {} return fs.doc('students/' + id).delete(); },
      // Cloud Function (firebase/functions): tạo tài khoản đăng nhập cho bé / đặt PIN mới. PIN chỉ trả về MỘT LẦN.
      async createChildAccount(studentId) { await ready; const r = await firebase.app().functions('asia-southeast1').httpsCallable('createChildAccount')({ studentId }); return r.data; },
      async deleteChildAccount(studentId) { await ready; const r = await firebase.app().functions('asia-southeast1').httpsCallable('deleteChildAccount')({ studentId }); return r.data; },
      async deleteStudentData(id) {   // xoá bản ghi học tập/cảm xúc của bé (CHỈ phụ huynh; bé và quản trị không có quyền này). Hội thoại thô do backend tự xoá theo hạn lưu.
        await ready;
        for (const col of ['sessions', 'vocab_progress', 'alerts']) { const qs = await fs.collection(col).where('hid', '==', hid).where('studentId', '==', id).get(); const b = fs.batch(); qs.forEach((d) => b.delete(d.ref)); await b.commit(); }
      },
      onVocab(cb) { return lazy(() => scoped('vocab_sets').onSnapshot((qs) => cb(docs(qs)))); },
      async saveVocab(v) { await ready; const { id, ...d } = v; d.hid = hid; const r = id ? fs.doc('vocab_sets/' + id).set(d, { merge: true }) : fs.collection('vocab_sets').add(d); await fs.doc('settings/' + hkey('content')).set({ version: F.increment(1), publishedAt: F.serverTimestamp() }, { merge: true }); return r; },
      async deleteVocab(id) { await ready; return fs.doc('vocab_sets/' + id).delete(); },
      onSessions(cb) { return liveCol('sessions', cb, colTime); },
      onProgress(cb) { return liveCol('vocab_progress', cb, colTime); },

      // ---- tâm lý ----
      async reassignSession(id, studentId2) { await ready; return fs.doc('sessions/' + id).update({ studentId: studentId2, confirmed: true, via: 'manual' }); },   // phụ huynh sửa khi robot nhận nhầm bé
      onAlerts(cb) { if (role === 'student') { cb([]); return () => {}; } return liveCol('alerts', cb, colTime); },
      async updateAlert(id, patch) { await ready; return fs.doc('alerts/' + id).update({ ...patch, handledAt: F.serverTimestamp() }); },

      // ---- khác ----
      onAccessLog(cb) { return lazy(() => fs.collection('access_log').where('hid', '==', hid).orderBy('at', 'desc').limit(100).onSnapshot((qs) => cb(docs(qs).map(colTime)))); },
      async logAccess(what) { await ready; return fs.collection('access_log').add({ hid, at: F.serverTimestamp(), uid: user.uid, who: user.email, what }); },   // rules: chỉ create, không sửa/xoá
      onFeedback(cb) { return lazy(() => fs.collection('feedback').orderBy('at', 'desc').limit(100).onSnapshot((qs) => cb(docs(qs).map(colTime)))); },
      async addFeedback(f) { await ready; return fs.collection('feedback').add({ ...f, at: F.serverTimestamp(), uid: user.uid }); },
      onSetting(key, cb) { return lazy(() => fs.doc('settings/' + hkey(key)).onSnapshot((d) => cb(d.exists ? d.data() : {}))); },
      async saveSetting(key, obj) { await ready; return fs.doc('settings/' + hkey(key)).set(key === 'pilot' ? obj : { ...obj, hid }); },
    };
  };
})();
