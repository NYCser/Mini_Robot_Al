/* ============================================================================
   api-demo.js – backend GIẢ cho DEMO MODE (firebase-config.js để trống apiKey).
   Cùng "giao diện" với api-firebase.js. Dữ liệu chỉ nằm trong RAM của trang.
   --- HỢP ĐỒNG API (cả hai backend phải có đủ) ---
   Auth     onAuth(cb) signIn(id,pass,kind) signOut() reassignSession(id,studentId) onMe(cb)=hồ sơ học sinh đang đăng nhập [setRole(r) chỉ demo]
   Robot    onDevices(cb) onDevice(id,cb) drive(id,{l,r,ttl}) command(id,type,params)
            onConfig(id,cb) saveConfig(id,obj) onEvents(id,cb) onConvo(id,cb)
   Lịch     onSchedules(id,cb) saveSchedule(s) [bé: chỉ lịch của mình, tối đa 5, 06:00–21:00, việc expression|remind|lesson] deleteSchedule(id) toggleSchedule(id,on)
   OTA      onReleases(cb) setReleaseStatus(id,status)
   Lớp học  onStudents(cb) saveStudent(s) deleteStudent(id) deleteStudentData(id)
            onVocab(cb) saveVocab(set) deleteVocab(id)
            onSessions(cb) onProgress(cb)
   Tâm lý   onAlerts(cb) updateAlert(id,patch)
   Khác     onAccessLog(cb) logAccess(what) onFeedback(cb) addFeedback(f) onSetting(key,cb) saveSetting(key,obj)
   Mọi on*(…, cb) trả về hàm huỷ đăng ký.
   ============================================================================ */
(function () {
  MR.createDemoApi = function () {
    const now = Date.now(), DAY = 86400000;
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    let role = 'admin';

    // ---------- kho dữ liệu + pub/sub ----------
    const subs = {}; const store = {};
    const watch = (key, cb, filter) => { (subs[key] ||= []).push([cb, filter]); cb(view(key, filter)); return () => { subs[key] = subs[key].filter((x) => x[0] !== cb); }; };
    const view = (key, filter) => { let v = store[key]; v = Array.isArray(v) ? v.slice() : v; return filter ? filter(v) : v; };
    const notify = (key) => (subs[key] || []).forEach(([cb, f]) => cb(view(key, f)));
    const uid = () => 'x' + Math.random().toString(36).slice(2, 9);
    // Phụ huynh (demo) chỉ thấy con mình = học sinh s1
    const mine = (list) => (role === 'student' ? list.filter((x) => (x.studentId || x.id) === ((cur && cur.studentId) || 's1')) : list);   // phụ huynh: cả nhà; bé: chỉ của mình
    const ACCOUNTS = { 'admin@demo': ['admin', 'Quản trị sản phẩm'], 'ph@demo': ['parent', 'Mẹ của Bông & Sóc'] };
    let authCb = null, cur = null;
    try { cur = JSON.parse(sessionStorage.getItem('mr-demo-user') || 'null'); if (cur) role = cur.role; } catch {}
    const notifyAll = () => ['students', 'progress', 'sessions', 'alerts'].forEach((k) => notify(k));

    // ---------- dữ liệu mẫu ----------
    const allDevices = [{ id: 'mr-a1b2', name: 'Robot nhà Bông', class: 'Nhà', hid: 'h1' }, { id: 'mr-c3d4', name: 'Robot nhà #2 (khách)', class: 'Nhà', hid: 'h2' }, { id: 'mr-e5f6', name: 'Robot nhà #3 (khách)', class: 'Nhà', hid: 'h3' }];
    const devices = allDevices;   // dùng cho mô phỏng; onDevices lọc theo vai trò
    const names = ['Bông', 'Sóc', 'Mít'];
    store.students = names.map((n, i) => ({ id: 's' + (i + 1), code: 'HS' + String(i + 1).padStart(3, '0'), nick: n, class: 'Nhà', card: 'NFC-' + (1000 + i * 37), consent: true, consentDate: '2026-09-05', voice: { enrolled: i < 2, samples: i < 2 ? 3 : 0 }, hasAccount: i < 2, pin: '123456', scheduleAllowed: i < 2, guardians: ['ph' + (i + 1) + '@mail.vn'] }));
    store.vocab = [
      { id: 'v1', topic: 'Animals · Con vật', level: 1, words: [['cat', 'con mèo', '🐱'], ['dog', 'con chó', '🐶'], ['bird', 'con chim', '🐦'], ['fish', 'con cá', '🐟'], ['rabbit', 'con thỏ', '🐰'], ['elephant', 'con voi', '🐘']].map(([en, vi, emoji]) => ({ en, vi, emoji })), questions: [{ q: 'Which one is "cat"?', options: ['🐱', '🐶', '🐟'], answer: 0 }, { q: 'What is "con cá" in English?', options: ['bird', 'fish', 'dog'], answer: 1 }] },
      { id: 'v2', topic: 'Colors · Màu sắc', level: 1, words: [['red', 'đỏ', '🔴'], ['blue', 'xanh dương', '🔵'], ['green', 'xanh lá', '🟢'], ['yellow', 'vàng', '🟡']].map(([en, vi, emoji]) => ({ en, vi, emoji })), questions: [{ q: 'Which colour is "green"?', options: ['🔴', '🟢', '🔵'], answer: 1 }] },
      { id: 'v3', topic: 'Family · Gia đình', level: 2, words: [['mother', 'mẹ', '👩'], ['father', 'bố', '👨'], ['sister', 'chị/em gái', '👧'], ['brother', 'anh/em trai', '👦']].map(([en, vi, emoji]) => ({ en, vi, emoji })), questions: [] },
    ];
    const allWords = store.vocab.flatMap((v) => v.words.map((w) => w.en));
    store.progress = []; store.students.forEach((s, si) => allWords.forEach((w) => {
      if (rnd() < 0.25) return; const right = Math.round(rnd() * 8) + si % 3, wrong = Math.round(rnd() * 4 * (w.length % 3 === 0 ? 2 : 1));
      store.progress.push({ id: s.id + w, studentId: s.id, word: w, right, wrong, box: Math.min(5, 1 + Math.floor(right / 2)), next: now + Math.round((rnd() * 6 - 1) * DAY), last: now - Math.round(rnd() * 7 * DAY) });
    }));
    store.sessions = []; for (let d = 0; d < 8; d++) store.students.forEach((s) => { if (rnd() < 0.55) { const words = 5 + Math.round(rnd() * 6), right = Math.round(words * (0.55 + rnd() * 0.4)); store.sessions.push({ id: uid(), studentId: s.id, deviceId: 'mr-a1b2', topic: store.vocab[Math.floor(rnd() * 3)].topic, kind: ['vocab', 'listen', 'quiz', 'story'][Math.floor(rnd() * 4)], start: now - d * DAY - Math.round(rnd() * 5 * 3600000), minutes: 6 + Math.round(rnd() * 8), words, right, wrong: words - right }); } });
    store.sessions.forEach((q) => { const r = rnd(); q.via = r < 0.5 ? 'rfid' : 'voice'; q.conf = q.via === 'rfid' ? 1 : 0.6 + rnd() * 0.38; q.confirmed = false; });
    store.alerts = [
      { id: 'a1', studentId: 's3', level: 'red', topic: 'an toàn', summary: 'Em nhắc đến việc bị người lớn đánh ở nhà. Robot đã nói sẽ nhờ người lớn giúp.', at: now - 25 * 60000, status: 'new', note: '' },
      { id: 'a2', studentId: 's5', level: 'yellow', topic: 'bạn bè', summary: 'Lặp lại 3 lần: bị bạn trêu chọc giờ ra chơi.', at: now - 5 * 3600000, status: 'seen', note: 'GV chủ nhiệm đã biết' },
      { id: 'a3', studentId: 's1', level: 'green', topic: 'học tập', summary: 'Hơi mệt vì bài kiểm tra.', at: now - DAY, status: 'closed', note: '' },
      { id: 'a4', studentId: 's2', level: 'yellow', topic: 'gia đình', summary: 'Buồn vì bố mẹ đi công tác xa.', at: now - 2 * DAY, status: 'closed', note: 'Đã trao đổi với phụ huynh' },
    ];
    store.access = [{ id: uid(), at: now - 3600000, who: 'gv.lan@truong.vn', what: 'Xem báo cáo lớp 3A' }, { id: uid(), at: now - 7200000, who: 'tamly@truong.vn', what: 'Xem cảnh báo a2' }];
    store.feedback = [{ id: uid(), at: now - 2 * DAY, who: 'Cô Lan (GV)', kind: 'Trải nghiệm', rating: 4, note: 'Các em thích khi robot chớp mắt cười, nhưng giọng hơi nhỏ ở cuối lớp.' }, { id: uid(), at: now - DAY, who: 'Quan sát', kind: 'Kỹ thuật', rating: 3, note: 'Wake word đôi khi không nhận khi lớp ồn.' }];
    store.releases = [
      { id: '0.2.0-stable', version: '0.2.0', channel: 'stable', status: 'active', notes: 'Cải thiện biểu cảm mắt', size: 912344 },
      { id: '0.3.0-beta', version: '0.3.0', channel: 'beta', status: 'active', notes: 'Thử nghiệm wake word', size: 934120 },
      { id: '0.1.5-stable', version: '0.1.5', channel: 'stable', status: 'revoked', notes: 'Lỗi reset khi động cơ chạy', size: 905000 },
    ];
    store.schedules = [{ id: 's1', deviceId: 'mr-a1b2', name: 'Chào buổi sáng', time: '07:30', days: [1, 2, 3, 4, 5], action: { type: 'expression', exp: 2 }, enabled: true, kidPick: true }, { id: 's2', deviceId: 'mr-a1b2', name: 'Giờ đánh răng cả nhà', time: '20:00', days: [0, 1, 2, 3, 4, 5, 6], action: { type: 'say', text: 'Đánh răng nào cả nhà ơi!' }, enabled: true, kidPick: true }, { id: 's3', deviceId: 'mr-a1b2', name: 'Cùng tưới cây', time: '16:30', days: [6, 0], action: { type: 'say', text: 'Ra tưới cây cùng bố mẹ nào!' }, enabled: true, kidPick: true }];
    store.settings = { alertRecipients: { list: [{ name: 'Cô Hoa (Tâm lý học đường)', contact: 'hoa@truong.vn', level: 'red' }, { name: 'Thầy Minh (GVCN 3A)', contact: 'minh@truong.vn', level: 'yellow' }] }, privacy: { retentionDays: 30, hiddenDefault: true, voiceDeleteNow: true }, pilot: { checks: {} }, content: { version: 3, publishedAt: now - 5 * DAY } };
    store.config = { 'mr-a1b2': defaultConfig('Robot nhà Bông'), 'mr-c3d4': defaultConfig('Robot nhà #2'), 'mr-e5f6': defaultConfig('Robot nhà #3') };
    store.events = [{ at: now - 60000, type: 'ota_confirmed', fw: '0.1.0' }];
    store.convo = []; store.tutor = [];
    function defaultConfig(name) { return { name, maxSpeed: 50, volume: 60, brightness: 80, eyeStyle: 'round', eyeSize: 3, eyeGap: 2, wheelInvertL: false, wheelInvertR: false, wakeWord: 'Hi Lily', persona: 'Bạn đồng hành thân thiện, nói ngắn gọn, khích lệ.', topics: ['học tập', 'vui chơi', 'cảm xúc'], blocked: ['bạo lực', 'người lớn'], maxWords: 40, showSubtitles: false, filter: 'strict', safeMode: 'stop' }; }

    // ---------- mô phỏng robot ----------
    const sim = {}; const dsubs = {};
    const S = (id) => (sim[id] ||= { state: 'IDLE', exp: 1, mode: 0, batt: id === 'mr-a1b2' ? 78 : 14, rssi: -56, fw: '0.1.0', ch: 'stable', up: 0, otaPct: null, otaStatus: '', driveUntil: 0, online: true, auto: null, tof: 40, cliff: false });
    const snap = (id) => { const s = S(id); return { online: s.online, state: s.state, expression: s.exp, telemetry: { state: s.state, mode: s.mode, auto: s.auto, batt: s.batt, chg: false, rssi: s.rssi, heap: 168000 + Math.round(Math.random() * 3000), up: s.up, fw: s.fw, ch: s.ch, tof: s.tof, cliff: s.cliff, lat: { stt: 420 + Math.round(rnd() * 120), llm: 900 + Math.round(rnd() * 300), tts: 380 + Math.round(rnd() * 100) }, unhealthy: s.batt < 15 ? 1 << 3 : 0, who: s.state === 'LESSON' ? { studentId: 's1', via: 'voice', conf: 0.93 } : null, ts: Date.now() }, ota: { progress: s.otaPct, status: s.otaStatus } }; };
    const push = (id) => (dsubs[id] || []).forEach((cb) => cb(snap(id)));
    setInterval(() => { devices.forEach((d) => { const s = S(d.id); if (!s.online) return; s.up += 2; s.rssi = -52 - Math.round(Math.random() * 8); s.tof = 25 + Math.round(Math.random() * 40); if (s.batt > 5 && Math.random() < 0.04) s.batt--; if (s.state === 'MOVING' && Date.now() > s.driveUntil) { s.state = 'IDLE'; s.exp = 1; } push(d.id); }); }, 2000);
    const ev = (e) => { store.events.unshift({ at: Date.now(), ...e }); notify('events'); };
    const say = (who, text) => { store.convo.push({ at: Date.now(), who, text }); store.convo = store.convo.slice(-30); notify('convo'); };

    return {
      demo: true,
      setRole(r) { role = r; ['students', 'progress', 'sessions', 'alerts'].forEach(notify); },
      // Demo: phải đăng nhập (tài khoản mẫu); phiên giữ trong sessionStorage cho tới khi đóng tab
      onAuth(cb) { authCb = cb; cb(cur); },
      async signIn(id, pw, kind) {
        let u = null;
        if (kind === 'student') { const s = store.students.find((x) => x.code.toLowerCase() === String(id).toLowerCase()); if (s && s.hasAccount && pw === s.pin) u = { email: s.code, name: 'Em ' + s.nick, role: 'student', studentId: s.id }; }
        else { const a = ACCOUNTS[String(id).toLowerCase()]; if (a && pw === 'demo') u = { email: id, name: a[1], role: a[0] }; }
        if (!u) throw new Error('bad credentials');
        cur = u; role = u.role; sessionStorage.setItem('mr-demo-user', JSON.stringify(u)); notifyAll(); authCb && authCb(u);
      },
      async signOut() { cur = null; sessionStorage.removeItem('mr-demo-user'); authCb && authCb(null); },
      // ---- học sinh tự dùng ----
      async saveMyPrefs(p) { const m = store.students.find((x) => x.id === ((cur && cur.studentId) || 's1')); m.prefs = { ...(m.prefs || {}), ...p }; notify('students'); },
      async recordQuiz({ topic, answers }) {
        const sid = (cur && cur.studentId) || 's1'; const right = answers.filter((a) => a.ok).length;
        answers.forEach((a) => { let p = store.progress.find((x) => x.studentId === sid && x.word === a.word); if (!p) { p = { id: sid + a.word, studentId: sid, word: a.word, right: 0, wrong: 0, box: 1, next: Date.now(), last: 0 }; store.progress.push(p); } if (a.ok) { p.right++; p.box = Math.min(5, p.box + 1); } else { p.wrong++; p.box = 1; } p.last = Date.now(); p.next = Date.now() + p.box * DAY; });
        store.sessions.push({ id: uid(), studentId: sid, deviceId: 'web', topic, kind: 'quiz', start: Date.now(), minutes: Math.max(1, Math.round(answers.length / 2)), words: answers.length, right, wrong: answers.length - right });
        notify('progress'); notify('sessions');
      },
      onTutor(cb) { return watch('tutor', cb); },
      async tutorAsk(text) {
        text = String(text).slice(0, 200); const sid = (cur && cur.studentId) || 's1';
        store.tutor.push({ at: Date.now(), who: 'child', text }); notify('tutor');
        const t = text.toLowerCase(); const words = store.vocab.flatMap((v) => v.words); let reply;
        if (/đánh|sợ|đau|bắt nạt|không muốn sống|buồn lắm/.test(t)) { reply = 'Mình nghe em rồi. Em hãy kể cho cô giáo hoặc người lớn em tin tưởng nhé — mình sẽ nhờ họ giúp em. 💛'; store.alerts.unshift({ id: uid(), studentId: sid, level: 'yellow', topic: 'an toàn', summary: 'Em nhắn với gia sư AI: "' + text.slice(0, 80) + '"', at: Date.now(), status: 'new', note: '' }); notify('alerts'); }
        else if (/^(hi|hello|chào|xin chào)/.test(t)) reply = 'Chào em! Hôm nay mình học từ mới nhé? Em hỏi "cat là gì?" hoặc "con chó tiếng Anh là gì?" thử xem. 😊';
        else if (/học gì|ôn|gợi ý|nên/.test(t)) { const weak = store.progress.filter((p) => p.studentId === sid && p.wrong > p.right).map((p) => p.word).slice(0, 3); reply = weak.length ? 'Em nên ôn lại: ' + weak.join(', ') + '. Vào mục "Làm bài" để luyện nhé!' : 'Em đang làm rất tốt! Thử một chủ đề mới trong "Học từ vựng" nhé.'; }
        else if (/khó|không biết|chán|mệt/.test(t)) reply = 'Không sao đâu, ai cũng có lúc thấy khó. Mình học từng từ một thôi — em thử 1 từ này nhé: ' + words[Math.floor(Math.random() * words.length)].en + ' 💪';
        else { const w = words.find((x) => t.includes(x.en) || t.includes(x.vi.toLowerCase())); reply = w ? `“${w.en}” nghĩa là ${w.vi} ${w.emoji}. Em đọc theo mình nhé: ${w.en}!` : 'Mình chưa hiểu lắm. Em hỏi mình nghĩa của một từ, ví dụ "cat là gì?" nhé. (Gia sư AI đầy đủ sẽ có khi nối với dịch vụ AI.)'; }
        setTimeout(() => { store.tutor.push({ at: Date.now(), who: 'tutor', text: reply }); notify('tutor'); }, 500);
      },
      onMe(cb) { const f = () => cb(role === 'student' ? store.students.find((x) => x.id === ((cur && cur.studentId) || 's1')) || null : null); return watch('students', f); },

      onDevices(cb) { cb(role === 'admin' ? allDevices : allDevices.slice(0, 1)); return () => {}; },
      onDevice(id, cb) { (dsubs[id] ||= []).push(cb); cb(snap(id)); return () => { dsubs[id] = dsubs[id].filter((x) => x !== cb); }; },
      async drive(id, { l, r, ttl }) { const s = S(id); if (!s.online || ['ERROR', 'UPDATING', 'OBSTACLE'].includes(s.state)) return; if (l === 0 && r === 0) { if (s.state === 'MOVING') { s.state = 'IDLE'; s.exp = 1; } } else { s.state = 'MOVING'; s.exp = 5; s.driveUntil = Date.now() + (ttl || 400); } push(id); },
      async command(id, type, p = {}) {
        const s = S(id);
        if (type === 'estop') { s.state = 'ERROR'; s.exp = 10; ev({ type: 'safety_estop' }); }
        if (type === 'stop' && s.state === 'MOVING') { s.state = 'IDLE'; s.exp = 1; }
        if (type === 'expression') s.exp = p.exp;
        if (type === 'mode') { s.mode = p.mode; if (p.mode !== 1) s.auto = null; }
        if (type === 'auto') { s.mode = 1; s.auto = p.kind; ev({ type: 'auto_' + p.kind }); }
        if (type === 'enroll_voice' || type === 'enroll_card') {
          const st = store.students.find((x) => x.id === p.studentId); s.state = 'LISTENING'; s.exp = 9; push(id);
          setTimeout(() => { if (st) { if (type === 'enroll_voice') st.voice = { enrolled: true, samples: 3, at: Date.now() }; else st.card = 'NFC-' + (2000 + Math.floor(rnd() * 900)); notify('students'); } s.state = 'IDLE'; s.exp = 2; push(id); ev({ type: type + '_done', studentId: p.studentId }); }, 3000);
        }
        if (type === 'wake') { s.state = 'IDLE'; s.exp = 1; }
        if (type === 'sleep') { s.state = 'SLEEP'; s.exp = 8; }
        if (type === 'say') { s.state = 'SPEAKING'; s.exp = 7; say('robot', p.text); setTimeout(() => { if (s.state === 'SPEAKING') { s.state = 'IDLE'; s.exp = 1; push(id); } }, 2500); }
        if (type === 'lesson') { s.state = 'LESSON'; s.exp = 1; ev({ type: 'lesson_start', topic: p.topic }); say('robot', 'Hôm nay mình học: ' + p.topic); setTimeout(() => { say('child', 'cat'); say('robot', 'Rất tốt! Cat — con mèo 🐱'); }, 2500); setTimeout(() => { if (s.state === 'LESSON') { s.state = 'IDLE'; push(id); } }, 20000); }
        if (type === 'reboot') { s.state = 'BOOT'; s.exp = 0; setTimeout(() => { s.state = 'IDLE'; s.exp = 1; s.up = 0; push(id); }, 2500); }
        if (type === 'ota_channel') s.ch = p.channel;
        if (type === 'ota_check') {
          const best = store.releases.filter((r) => r.status === 'active' && (s.ch === 'beta' || r.channel === 'stable')).sort((a, b) => MR.ui.semver(b.version, a.version))[0];
          if (!best || MR.ui.semver(best.version, s.fw) <= 0) s.otaStatus = 'Đang chạy bản mới nhất';
          else if (s.batt < 30) s.otaStatus = 'Pin dưới 30% — chưa cập nhật';
          else if (!['IDLE', 'SLEEP'].includes(s.state)) s.otaStatus = 'Robot đang bận, sẽ thử lại khi rảnh';
          else { s.state = 'UPDATING'; s.exp = 11; s.otaPct = 0; s.otaStatus = 'Đang tải ' + best.version; const t = setInterval(() => { s.otaPct += 5; push(id); if (s.otaPct >= 100) { clearInterval(t); s.otaStatus = 'Đã cài ' + best.version + ', đang khởi động lại'; s.state = 'BOOT'; s.exp = 0; push(id); setTimeout(() => { s.fw = best.version; s.state = 'IDLE'; s.exp = 1; s.otaPct = null; s.otaStatus = 'Đã xác nhận bản ' + best.version; ev({ type: 'ota_confirmed', fw: best.version }); push(id); }, 2500); } }, 250); }
        }
        push(id);
      },
      onConfig(id, cb) { return watch('config', (c) => cb(c[id]), null); },
      async saveConfig(id, obj) { store.config[id] = { ...store.config[id], ...obj }; notify('config'); },
      onEvents(id, cb) { return watch('events', (e) => cb(e.slice(0, 40))); },
      onConvo(id, cb) { return watch('convo', (c) => cb(c)); },

      onSchedules(id, cb) { return watch('schedules', cb, (l) => l.filter((x) => x.deviceId === id && (role !== 'student' || x.studentId === ((cur && cur.studentId) || 's1')))); },
      async saveSchedule(s) {
        if (role === 'student') {   // mô phỏng rules + bridge: bé chỉ tự đặt lịch an toàn, trong giới hạn
          const sid = (cur && cur.studentId) || 's1', me = store.students.find((x) => x.id === sid);
          if (!me.scheduleAllowed) throw new Error('Bố mẹ chưa mở quyền tự đặt lịch cho em');
          const tpl = s.templateId && store.schedules.find((x) => x.id === s.templateId);
          if (s.templateId) { if (!tpl || tpl.createdBy === 'student' || tpl.kidPick === false || JSON.stringify(tpl.action) !== JSON.stringify(s.action) || tpl.name !== s.name) throw new Error('Lịch mẫu này em không chọn được'); }
          else if (!['expression', 'remind', 'lesson', 'alarm'].includes(s.action && s.action.type)) throw new Error('Việc này em chưa được đặt lịch');
          if (!(s.time >= '06:00' && s.time <= '21:00')) throw new Error('Robot chỉ làm việc từ 06:00 đến 21:00');
          if (store.schedules.filter((x) => x.studentId === sid && x.createdBy === 'student').length >= 5) throw new Error('Em đặt tối đa 5 lịch thôi');
          s = { ...s, studentId: sid, createdBy: 'student', name: String(s.name).slice(0, 40) };
        }
        store.schedules.push({ ...s, id: uid() }); notify('schedules');
      },
      onKidTemplates(id, cb) { return watch('schedules', cb, (l) => l.filter((x) => x.deviceId === id && x.createdBy !== 'student' && x.kidPick !== false)); },
      async lockSchedule(id, on) { const x = store.schedules.find((y) => y.id === id); if (x) { x.locked = on; if (on) x.enabled = false; } notify('schedules'); },
      async deleteSchedule(id) { store.schedules = store.schedules.filter((x) => x.id !== id); notify('schedules'); },
      async toggleSchedule(id, on) { store.schedules.find((x) => x.id === id).enabled = on; notify('schedules'); },

      onReleases(cb) { return watch('releases', cb); },
      async setReleaseStatus(id, status) { store.releases.find((r) => r.id === id).status = status; notify('releases'); },

      onStudents(cb) { return watch('students', cb, mine); },
      async createChildAccount(sid) {   // mô phỏng Cloud Function: cần đồng ý + mã hợp lệ; PIN ngẫu nhiên trả về một lần
        const st = store.students.find((x) => x.id === sid); if (!st) throw new Error('Không tìm thấy bé');
        if (!st.consent) throw new Error('Cần có đồng ý của người giám hộ trước');
        if (!/^[a-z0-9]{3,20}$/i.test(st.code || '')) throw new Error('Mã bé phải gồm 3–20 chữ/số không dấu');
        st.pin = String(100000 + Math.floor(Math.random() * 899999)); st.hasAccount = true; notify('students'); return { code: st.code, pin: st.pin };
      },
      async deleteChildAccount(sid) { const st = store.students.find((x) => x.id === sid); if (st) { st.hasAccount = false; st.pin = null; notify('students'); } return { ok: true }; },
      async saveStudent(s) { if (s.id) { Object.assign(store.students.find((x) => x.id === s.id), s); } else store.students.push({ ...s, id: 's' + (store.students.length + 1 + Math.floor(rnd() * 1000)) }); notify('students'); },
      async deleteStudent(id) { store.students = store.students.filter((x) => x.id !== id); notify('students'); },
      async deleteStudentData(id) { store.progress = store.progress.filter((x) => x.studentId !== id); store.sessions = store.sessions.filter((x) => x.studentId !== id); store.alerts = store.alerts.filter((x) => x.studentId !== id); ['progress', 'sessions', 'alerts'].forEach(notify); },
      onVocab(cb) { return watch('vocab', cb); },
      async saveVocab(v) { if (v.id) Object.assign(store.vocab.find((x) => x.id === v.id), v); else store.vocab.push({ ...v, id: uid() }); store.settings.content.version++; notify('vocab'); notify('settings'); },
      async deleteVocab(id) { store.vocab = store.vocab.filter((x) => x.id !== id); notify('vocab'); },
      onSessions(cb) { return watch('sessions', cb, mine); },
      onProgress(cb) { return watch('progress', cb, mine); },

      async reassignSession(id, sid) { const q = store.sessions.find((x) => x.id === id); if (q) { q.studentId = sid; q.confirmed = true; q.via = 'manual'; } notify('sessions'); },
      onAlerts(cb) { return watch('alerts', cb, (l) => (role === 'parent' ? l : [])); },
      async updateAlert(id, patch) { Object.assign(store.alerts.find((a) => a.id === id), patch); notify('alerts'); },

      onAccessLog(cb) { return watch('access', cb); },
      async logAccess(what) { store.access.unshift({ id: uid(), at: Date.now(), who: 'demo@truong.vn', what }); notify('access'); },
      onFeedback(cb) { return watch('feedback', cb); },
      async addFeedback(f) { store.feedback.unshift({ ...f, id: uid(), at: Date.now() }); notify('feedback'); },
      onSetting(key, cb) { return watch('settings', (s) => cb(s[key] || {})); },
      async saveSetting(key, obj) { store.settings[key] = obj; notify('settings'); },
    };
  };
})();
