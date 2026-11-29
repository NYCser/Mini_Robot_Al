/* PHASE 3 – THƯƠNG MẠI: OTA, hướng trẻ em, học tiếng Anh, cảm xúc & cảnh báo, hồ sơ học sinh, phụ huynh, riêng tư, pilot.
   Task tham chiếu: P3-02/03/20 (OTA), P3-04..07 (nội dung, chấm, luồng học), P3-08/09 (thẻ NFC, web phụ huynh),
   P3-10 (bảo mật dữ liệu trẻ), P3-11 (cảm xúc), P3-13/17/19 (thử nghiệm, pilot). */
(function () {
  const { h, ui } = MR;
  const STAFF = ['parent'], DAY = 86400000;
  const LVL = { red: 'Đỏ — khẩn', yellow: 'Vàng — cần lưu ý', green: 'Xanh — bình thường' };
  const studentName = (list, id) => list.find((s) => s.id === id)?.nick || id;

  // ---------------------------------------------------------------- OTA
  MR.view({ id: 'ota', title: 'Cập nhật phần mềm (OTA)', icon: '⬆️', phase: 3, roles: ['admin'], mount(root, ctx) {
    const admin = MR.state.role === 'admin';
    const cur = h('b', { text: '—' }), ch = h('b', { text: '—' }), prog = h('div', { class: 'prog hidden' }, h('i'), h('b', { text: '0%' })), status = h('p', { class: 'muted' }), rel = h('ul', { class: 'list' });
    const beta = h('input', { type: 'checkbox', onchange: () => ui.act(() => ctx.api.command(ctx.devId(), 'ota_channel', { channel: beta.checked ? 'beta' : 'stable' }), beta.checked ? 'Đã bật nhận bản beta' : 'Đã tắt bản beta') });
    let releases = [], fw = '0.0.0';
    const paintRel = () => rel.replaceChildren(...[...releases].sort((a, b) => ui.semver(b.version, a.version)).map((r) => h('li', {}, h('span', {}, h('b', { text: r.version }), ' ', ui.badge(r.channel, r.channel === 'beta' ? 'yellow' : 'ok'), ' ', r.status === 'revoked' ? ui.badge('đã thu hồi', 'no') : null, r.rollout?.devices?.length ? ui.badge('canary ' + r.rollout.devices.length, 'info') : null, h('div', { class: 'muted small', text: r.notes || '' })),
      h('span', { class: 'sp' }, h('span', { class: 'muted small', text: r.version === fw ? 'đang chạy' : r.size ? Math.round(r.size / 1024) + ' KB' : '' }),
        admin ? h('button', { class: 'btn', text: r.status === 'revoked' ? 'Khôi phục' : 'Thu hồi', onclick: () => ui.confirm((r.status === 'revoked' ? 'Khôi phục' : 'Thu hồi') + ' bản ' + r.version + '?') && ui.act(() => ctx.api.setReleaseStatus(r.id, r.status === 'revoked' ? 'active' : 'revoked'), 'Đã cập nhật') }) : null))));
    root.append(
      ui.card('Robot đang chọn', ui.kv('Đang chạy', cur), ui.kv('Kênh', ch), h('label', { class: 'switch' }, beta, h('span', { text: 'Nhận bản beta (thử nghiệm)' })), prog, status,
        h('div', { class: 'row' }, h('button', { class: 'btn primary', text: 'Kiểm tra ngay', onclick: () => ui.act(() => ctx.api.command(ctx.devId(), 'ota_check'), 'Đang kiểm tra bản mới…') })),
        h('div', { class: 'note', text: 'Robot chỉ cập nhật khi đang rảnh (IDLE/SLEEP) và pin ≥ 30% (hoặc đang sạc). Tải vào slot dự phòng, kiểm SHA-256 + chữ ký số rồi mới đổi. Bản mới lỗi → tự quay về bản cũ. Đừng tắt nguồn khi đang cập nhật.' })),
      ui.card('Các bản phát hành', rel, h('p', { class: 'muted small', text: 'Phát hành bản mới bằng tool dòng lệnh tools/ota/publish.mjs (ký khoá riêng, giữ offline). Web chỉ cho xem và thu hồi. Thu hồi = robot chưa tải sẽ không tải nữa; robot đã cài phải nhận bản vá mới.' })),
      fleetVersions(ctx));
    ctx.onDevice((s) => { const t = s.telemetry || {}; fw = t.fw || '0.0.0'; cur.textContent = t.fw || '—'; ch.textContent = t.ch || '—'; beta.checked = t.ch === 'beta'; const p = s.ota?.progress; prog.classList.toggle('hidden', p == null); if (p != null) { prog.firstChild.style.width = p + '%'; prog.lastChild.textContent = p + '%'; } status.textContent = s.ota?.status || ''; paintRel(); });
    ctx.sub(ctx.api.onReleases((r) => { releases = r; paintRel(); }));
  } });
  function fleetVersions(ctx) {
    const data = {}; const body = h('div'); const paint = () => { const rows = MR.state.devices.map((d) => ({ d, t: data[d.id]?.telemetry })); body.replaceChildren(ui.table([{ label: 'Robot', render: (r) => r.d.name }, { label: 'Phiên bản', render: (r) => r.t?.fw || '—' }, { label: 'Kênh', render: (r) => r.t?.ch || '—' }, { label: 'Pin', render: (r) => (r.t?.batt == null ? '—' : r.t.batt + '%') }], rows)); };
    MR.state.devices.forEach((d) => ctx.sub(ctx.api.onDevice(d.id, (s) => { data[d.id] = s; paint(); }))); paint();
    return ui.card('Phiên bản trên toàn bộ robot', body);
  }

  // ---------------------------------------------------------------- Học sinh & thẻ
  MR.view({ id: 'students', title: 'Các bé & thẻ RFID', icon: '🧒', phase: 3, roles: ['parent'], mount(root, ctx) {
    const edit = true, admin = true; const body = h('div'); let rows = [];
    root.append(ui.card('Các bé trong nhà', h('div', { class: 'note', text: 'Chỉ lưu thông tin cần thiết: mã, biệt danh, lớp, mã thẻ, đồng ý của người giám hộ. Bé chưa có đồng ý: robot không lưu tiến độ/hội thoại. Robot nhận ra bé đang học bằng thẻ RFID (ưu tiên) hoặc giọng nói; nếu không chắc sẽ hỏi lại, và buổi học đánh dấu “cần xác nhận”.' }), h('div', { class: 'row' },
      edit ? h('button', { class: 'btn primary', text: '+ Thêm bé', onclick: () => form() }) : null, h('button', { class: 'btn', text: '⬇ Xuất CSV', onclick: () => { ui.csv('hocsinh.csv', [['Mã', 'Biệt danh', 'Lớp', 'Mã thẻ', 'Đồng ý', 'Ngày đồng ý'], ...rows.map((s) => [s.code, s.nick, s.class, s.card, s.consent ? 'có' : 'không', s.consentDate])]); ctx.api.logAccess('Xuất danh sách học sinh'); } })), body));
    ctx.sub(ctx.api.onStudents((l) => { rows = l; body.replaceChildren(ui.table([{ label: 'Mã', key: 'code' }, { label: 'Biệt danh', render: (s) => h('b', { text: s.nick }) }, { label: 'Thẻ RFID', render: (s) => h('code', { text: s.card || '—' }) },
      { label: 'Đồng ý', render: (s) => (s.consent ? ui.badge('có · ' + (s.consentDate || ''), 'ok') : ui.badge('CHƯA', 'no')) }, { label: 'Tài khoản bé', render: (s) => h('span', { class: 'sp' }, s.hasAccount ? ui.badge('đã có', 'ok') : ui.badge('chưa', 'no'), h('button', { class: 'btn', text: s.hasAccount ? '🔑 Đặt lại PIN' : '🔑 Tạo tài khoản', onclick: () => account(s) })) },
      { label: 'Giọng nói', render: (s) => (s.voice && s.voice.enrolled ? ui.badge('đã đăng ký · ' + s.voice.samples + ' mẫu', 'ok') : ui.badge('chưa', 'no')) },
      { label: 'Đăng ký', render: (s) => h('span', { class: 'sp' }, h('button', { class: 'btn', text: '🎙 Giọng', onclick: () => enroll(s, 'enroll_voice', 'Bé ' + s.nick + ' nói theo robot 3 câu (khoảng 20 giây)') }), h('button', { class: 'btn', text: '💳 Thẻ', onclick: () => enroll(s, 'enroll_card', 'Chạm thẻ RFID của ' + s.nick + ' vào robot') })) },
      { label: '', render: (s) => (edit ? h('span', { class: 'sp' }, h('button', { class: 'btn', text: '✎', onclick: () => form(s) }), admin ? h('button', { class: 'btn', text: '🗑', onclick: () => ui.confirm('Xoá học sinh ' + s.nick + '? (dữ liệu học tập xoá ở mục Riêng tư)') && ui.act(() => ctx.api.deleteStudent(s.id), 'Đã xoá') }) : null) : '') }], rows, { empty: 'Chưa có học sinh.' })); }));
    async function account(s) {
      if (!s.consent) { ui.toast('Cần tick “đã đồng ý” cho bé trước'); return; }
      if (s.hasAccount && !ui.confirm('Đặt PIN mới cho ' + s.nick + '? PIN cũ sẽ không dùng được nữa.')) return;
      const r = await ui.act(() => ctx.api.createChildAccount(s.id)); if (!r) return;
      ctx.api.logAccess((s.hasAccount ? 'Đặt lại PIN ' : 'Tạo tài khoản ') + 'cho ' + s.nick);
      const dlg = h('dialog', { class: 'dlg' }, h('div', { class: 'dform' }, h('h3', { text: 'Tài khoản của ' + s.nick }),
        h('div', { class: 'pinbox' }, h('div', { class: 'muted small', text: 'Mã của bé' }), h('b', { class: 'pinbig', text: r.code }), h('div', { class: 'muted small', text: 'PIN (6 số)' }), h('b', { class: 'pinbig', text: r.pin })),
        h('div', { class: 'note warnk', text: 'PIN chỉ hiện MỘT LẦN, hệ thống không lưu lại. Hãy ghi cho bé ngay (hoặc in/chép). Quên thì bấm “Đặt lại PIN”.' }),
        h('div', { class: 'row' }, h('button', { class: 'btn', text: '📋 Chép', onclick: () => { try { navigator.clipboard.writeText('Mã: ' + r.code + ' · PIN: ' + r.pin); ui.toast('Đã chép'); } catch { ui.toast('Không chép được, hãy ghi tay'); } } }), h('button', { class: 'btn primary', text: 'Đã ghi xong', onclick: () => dlg.close() }))));
      dlg.addEventListener('close', () => dlg.remove()); document.body.append(dlg); dlg.showModal();
    }
    function enroll(s, type, msg) { if (!ctx.devId()) { ui.toast('Chưa chọn robot'); return; } ui.act(() => ctx.api.command(ctx.devId(), type, { studentId: s.id }), 'Đã gửi robot: ' + msg); }
    function form(s = {}) { ui.form(s.id ? 'Sửa học sinh' : 'Thêm học sinh', [{ key: 'code', label: 'Mã học sinh', value: s.code, required: true }, { key: 'nick', label: 'Biệt danh (không dùng họ tên đầy đủ)', value: s.nick, required: true }, { key: 'class', label: 'Lớp', value: s.class || '3A' },
      { key: 'card', label: 'Mã thẻ RFID', value: s.card, hint: 'Bấm “Quét thẻ” rồi chạm thẻ vào robot để lấy mã' }, { key: 'consent', label: 'Người giám hộ đã đồng ý', type: 'checkbox', value: s.consent }, { key: 'consentDate', label: 'Ngày đồng ý', type: 'date', value: s.consentDate },
      { key: 'guardians', label: 'Email người giám hộ (cách nhau dấu phẩy)', value: (s.guardians || []).join(', '), hint: 'Email người thân (để nhận báo cáo)' }],
      (v) => ui.act(() => ctx.api.saveStudent({ ...s, ...v, guardians: v.guardians.split(',').map((x) => x.trim()).filter(Boolean) }), 'Đã lưu')); }
  } });

  // ---------------------------------------------------------------- Nội dung học
  MR.view({ id: 'content', title: 'Nội dung tiếng Anh', icon: '📚', phase: 3, roles: STAFF, mount(root, ctx) {
    let sets = [], meta = {}; const body = h('div');
    root.append(ui.card('Bộ từ vựng & câu hỏi theo chủ đề', h('div', { class: 'note', text: 'Từ vựng/ảnh/âm thanh nằm ở file dữ liệu, không cần sửa firmware (báo cáo 6). Mỗi lần lưu tăng phiên bản gói nội dung; robot tải gói về microSD để học offline.' }),
      h('div', { class: 'row' }, h('button', { class: 'btn primary', text: '+ Thêm chủ đề', onclick: () => form() }), h('span', { class: 'muted small', text: '' })), body));
    const info = h('p', { class: 'muted small' }); root.firstChild.append(info);
    ctx.sub(ctx.api.onSetting('content', (m) => { meta = m || {}; info.textContent = `Gói nội dung v${meta.version ?? '?'} — cập nhật ${meta.publishedAt ? ui.fmtTime(meta.publishedAt.toMillis ? meta.publishedAt.toMillis() : meta.publishedAt) : '—'}. (Robot tải gói qua cơ chế OTA dữ liệu — TODO P3-04.)`; }));
    const card = (v) => ui.card('', h('div', { class: 'sp' }, h('b', { text: v.topic }), ui.badge('mức ' + v.level, 'info'), ui.badge(v.words.length + ' từ'), ui.badge((v.questions || []).length + ' câu hỏi'),
      h('span', { class: 'right sp' }, h('button', { class: 'btn', text: '✎ Sửa', onclick: () => form(v) }), h('button', { class: 'btn', text: '🗑', onclick: () => ui.confirm('Xoá chủ đề ' + v.topic + '?') && ui.act(() => ctx.api.deleteVocab(v.id), 'Đã xoá') }))),
      h('div', { class: 'chips', style: 'margin-top:8px' }, v.words.map((w) => h('div', { class: 'btn', style: 'cursor:default' }, h('b', { text: w.emoji || '🔤' }), w.en, h('small', { class: 'muted', text: w.vi })))));
    ctx.sub(ctx.api.onVocab((l) => { sets = l; body.replaceChildren(...(l.length ? l.map(card) : [ui.empty('Chưa có chủ đề.')])); }));
    const toText = (v) => ({ w: (v.words || []).map((w) => `${w.en} | ${w.vi} | ${w.emoji || ''}`).join('\n'), q: (v.questions || []).map((q) => `${q.q} | ${q.options.join(' ; ')} | ${q.answer + 1}`).join('\n') });
    function form(v = {}) { const t = toText(v); ui.form(v.id ? 'Sửa chủ đề' : 'Thêm chủ đề', [{ key: 'topic', label: 'Tên chủ đề', value: v.topic, required: true }, { key: 'level', label: 'Mức độ (1–5)', type: 'number', min: 1, max: 5, value: v.level ?? 1 },
      { key: 'w', label: 'Từ vựng — mỗi dòng: tiếng Anh | nghĩa | emoji/ảnh', type: 'textarea', rows: 6, value: t.w, required: true }, { key: 'q', label: 'Câu hỏi — mỗi dòng: câu hỏi | đáp án A ; B ; C | số đáp án đúng', type: 'textarea', rows: 4, value: t.q }],
      (x) => { const words = x.w.split('\n').map((l) => l.split('|').map((p) => p.trim())).filter((p) => p[0]).map((p) => ({ en: p[0], vi: p[1] || '', emoji: p[2] || '' }));
        const questions = x.q.split('\n').map((l) => l.split('|').map((p) => p.trim())).filter((p) => p[0] && p[1]).map((p) => ({ q: p[0], options: p[1].split(';').map((o) => o.trim()), answer: Math.max(0, (Number(p[2]) || 1) - 1) }));
        return ui.act(() => ctx.api.saveVocab({ ...(v.id ? { id: v.id } : {}), topic: x.topic.trim(), level: x.level, words, questions }), 'Đã lưu — gói nội dung tăng phiên bản'); }); }
  } });

  // ---------------------------------------------------------------- Bài học
  MR.view({ id: 'lessons', title: 'Điều khiển bài học', icon: '🎓', phase: 3, roles: STAFF, mount(root, ctx) {
    let vocab = [], students = []; const order = []; const stBox = h('div', { class: 'chk-list' }), orderBox = h('ol', { class: 'list' }); const state = h('div', { class: 'note' });
    const kind = h('select', {}, [['vocab', 'Học từ vựng'], ['listen', 'Luyện nghe & phát âm'], ['quiz', 'Hỏi đáp (trò chơi)'], ['story', 'Kể chuyện']].map(([v, l]) => h('option', { value: v, text: l })));
    const topic = h('select'), level = h('select', {}, [1, 2, 3, 4, 5].map((n) => h('option', { value: n, text: 'Độ khó ' + n })));
    const paintOrder = () => orderBox.replaceChildren(...order.map((id, i) => h('li', {}, h('span', { text: (i + 1) + '. ' + studentName(students, id) }), h('span', { class: 'sp' }, h('button', { class: 'btn', text: '↑', onclick: () => { if (i) { [order[i - 1], order[i]] = [order[i], order[i - 1]]; paintOrder(); } } }), h('button', { class: 'btn', text: '✕', onclick: () => { order.splice(i, 1); paintOrder(); } })))));
    ctx.sub(ctx.api.onVocab((l) => { vocab = l; topic.replaceChildren(...l.map((v) => h('option', { value: v.topic, text: v.topic }))); }));
    ctx.sub(ctx.api.onStudents((l) => { students = l; stBox.replaceChildren(...l.map((s) => h('label', {}, h('input', { type: 'checkbox', disabled: !s.consent, onchange: (e) => { const i = order.indexOf(s.id); if (e.target.checked && i < 0) order.push(s.id); if (!e.target.checked && i >= 0) order.splice(i, 1); paintOrder(); } }), h('span', { text: s.nick + (s.consent ? '' : ' — chưa có đồng ý') })))); }));
    root.append(
      ui.card('Bắt đầu phiên học', h('div', { class: 'grid3' }, h('label', { class: 'fld' }, h('span', { text: 'Hình thức' }), kind), h('label', { class: 'fld' }, h('span', { text: 'Chủ đề' }), topic), h('label', { class: 'fld' }, h('span', { text: 'Độ khó' }), level)),
        h('div', { class: 'grid2', style: 'margin-top:12px' }, h('div', {}, h('h4', { text: 'Chọn học sinh (chế độ nhiều em)' }), stBox), h('div', {}, h('h4', { text: 'Thứ tự lượt (xoay vòng, mỗi em quẹt thẻ khi đến lượt)' }), orderBox)),
        h('div', { class: 'row' }, h('button', { class: 'btn primary', text: '▶ Bắt đầu', onclick: () => ui.act(() => ctx.api.command(ctx.devId(), 'lesson', { topic: topic.value, kind: kind.value, level: Number(level.value), students: order.slice(0, 8) }), 'Đã gửi bài học cho robot') }),
          h('button', { class: 'btn', text: '■ Kết thúc', onclick: () => ui.act(() => ctx.api.command(ctx.devId(), 'stop'), 'Đã gửi lệnh dừng') })), state),
      ui.card('Quy tắc nghiệp vụ (robot tuân theo)', h('ul', { class: 'list' }, ['Trước mỗi phiên robot phải biết ai đang học: quẹt thẻ NFC hoặc quét QR — không bắt trẻ tự đọc tên.', 'Câu hỏi và từ vựng bám giáo trình nhà trường.', 'Trẻ sai: luôn khích lệ, cho thử lại tối đa 2 lần rồi robot đọc mẫu.', 'Trả lời sai nhiều → tự giảm độ khó hoặc đổi trò chơi.', 'Mất mạng: chỉ chạy bài đã tải sẵn, không chấm phát âm; ghi kết quả tạm và đồng bộ lại sau.'].map((t) => h('li', { text: '• ' + t })))));
    ctx.onDevice((s) => { state.textContent = `Robot: ${s.state}` + (s.state === 'LESSON' ? ' — đang trong phiên học' : ''); });
  } });

  // ---------------------------------------------------------------- Báo cáo tiến độ
  function analyse(students, progress, sessions) {
    const now = Date.now();
    return students.map((s) => {
      const p = progress.filter((x) => x.studentId === s.id), ss = sessions.filter((x) => x.studentId === s.id && x.start > now - 7 * DAY);
      const right = p.reduce((a, x) => a + x.right, 0), wrong = p.reduce((a, x) => a + x.wrong, 0), learned = p.filter((x) => x.right > 0).length;
      const hard = [...p].filter((x) => x.wrong > 0).sort((a, b) => b.wrong / (b.right + b.wrong) - a.wrong / (a.right + a.wrong)).slice(0, 3).map((x) => x.word);
      const keep = p.filter((x) => x.right > 0 && x.box >= 3).length;
      return { s, learned, acc: ui.pct(right, right + wrong), min: ss.reduce((a, x) => a + x.minutes, 0), sess: ss.length, hard, retention: ui.pct(keep, learned), due: p.filter((x) => x.next <= now).length, boxes: [1, 2, 3, 4, 5].map((b) => p.filter((x) => x.box === b).length), last: Math.max(0, ...p.map((x) => x.last || 0)) };
    });
  }
  MR.view({ id: 'progress', title: 'Tiến độ học tập', icon: '📈', phase: 3, roles: ['parent'], mount(root, ctx) {
    let st = [], pr = [], se = []; const body = h('div');
    ctx.sub(ctx.api.onStudents((l) => { st = l; paint(); })); ctx.sub(ctx.api.onProgress((l) => { pr = l; paint(); })); ctx.sub(ctx.api.onSessions((l) => { se = l; paint(); }));
    root.append(body);
    function paint() {
      const a = analyse(st, pr, se); const active = a.filter((x) => x.sess > 0).length;
      const avgAcc = a.length ? Math.round(a.reduce((t, x) => t + x.acc, 0) / a.length) : 0, words = a.reduce((t, x) => t + x.learned, 0), ret = a.length ? Math.round(a.reduce((t, x) => t + x.retention, 0) / a.length) : 0;
      const hardAll = {}; pr.forEach((x) => { if (x.wrong) hardAll[x.word] = (hardAll[x.word] || 0) + x.wrong; });
      const topHard = Object.entries(hardAll).sort((x, y) => y[1] - x[1]).slice(0, 6);
      body.replaceChildren(
        h('div', { class: 'grid4' }, ui.stat('Bé học tuần này', active + '/' + a.length), ui.stat('Độ chính xác TB', avgAcc + '%', '', avgAcc >= 70 ? 'good' : 'warnk'), ui.stat('Từ vựng đã học (tổng)', words), ui.stat('Nhớ sau 7 ngày (ước tính)', ret + '%', 'mục tiêu G3: theo dõi tỉ lệ nhớ')),
        ui.card('Độ chính xác từng em', a.length ? ui.bars(a.map((x) => ({ label: x.s.nick, value: x.acc, color: x.acc >= 70 ? 'var(--accent)' : 'var(--warn)' }))) : ui.empty('Chưa có dữ liệu.')),
        ui.card('Chi tiết', h('div', { class: 'row' }, h('button', { class: 'btn', text: '⬇ Xuất CSV báo cáo', onclick: () => { ui.csv('tiendo-cac-be.csv', [['Biệt danh', 'Từ đã học', 'Chính xác %', 'Phút học 7 ngày', 'Số phiên', 'Nhớ sau 7 ngày %', 'Từ hay sai'], ...a.map((x) => [x.s.nick, x.learned, x.acc, x.min, x.sess, x.retention, x.hard.join(' ')])]); ctx.api.logAccess('Xuất báo cáo tiến độ lớp'); } })),
          ui.table([{ label: 'Bé', render: (x) => h('b', { text: x.s.nick }) }, { label: 'Từ đã học', key: 'learned' }, { label: 'Chính xác', render: (x) => ui.badge(x.acc + '%', x.acc >= 70 ? 'ok' : 'yellow') }, { label: 'Phút/7 ngày', key: 'min' }, { label: 'Phiên', key: 'sess' }, { label: 'Từ hay sai', render: (x) => x.hard.join(', ') || '—' }, { label: 'Cần ôn', key: 'due' }], a, { onRow: (x) => detail(x) })),
        ui.card('Buổi học cần xác nhận', (() => { const un = se.filter((q) => q.via === 'voice' && q.conf < 0.8 && !q.confirmed).sort((x, y) => y.start - x.start).slice(0, 10); return un.length ? ui.table([{ label: 'Lúc', render: (q) => ui.fmtTime(q.start) }, { label: 'Robot đoán', render: (q) => studentName(st, q.studentId) + ' (' + Math.round(q.conf * 100) + '%, giọng)' }, { label: 'Đúng là', render: (q) => h('select', { onchange: (e) => ui.act(() => ctx.api.reassignSession(q.id, e.target.value), 'Đã ghi cho ' + studentName(st, e.target.value)) }, st.map((x) => h('option', { value: x.id, text: x.nick, selected: x.id === q.studentId }))) }], un) : ui.empty('Không có. Robot chỉ ghi tự động khi nhận ra bé bằng thẻ hoặc giọng ≥ 80%.'); })(), h('p', { class: 'muted small', text: 'Giọng nói chỉ là tín hiệu phụ: dưới 80% robot ghi “chưa chắc chắn” để phụ huynh xác nhận, tránh gán nhầm kết quả giữa các bé.' })),
        ui.card('Các bé hay sai', topHard.length ? ui.bars(topHard.map(([w, n]) => ({ label: w, value: n })), { max: Math.max(...topHard.map((x) => x[1])), unit: ' lần', color: 'var(--warn)' }) : ui.empty('Chưa có.')));
    }
    function detail(x) { ctx.api.logAccess('Xem hồ sơ học tập ' + x.s.nick); const dlg = h('dialog', { class: 'dlg' }, h('div', { class: 'dform' }, h('h3', { text: 'Hồ sơ: ' + x.s.nick }), ui.kv('Từ đã học', x.learned), ui.kv('Chính xác', x.acc + '%'), ui.kv('Từ cần ôn hôm nay', x.due), ui.kv('Từ hay sai', x.hard.join(', ') || '—'),
      h('h4', { text: 'Hộp ôn tập (lặp lại ngắt quãng)' }), ui.bars(x.boxes.map((n, i) => ({ label: 'Hộp ' + (i + 1), value: n })), { max: Math.max(1, ...x.boxes), unit: ' từ' }), h('div', { class: 'row' }, h('button', { class: 'btn', text: 'Đóng', onclick: () => dlg.close() })))); document.body.append(dlg); dlg.addEventListener('close', () => dlg.remove()); dlg.showModal(); }
  } });

  // ---------------------------------------------------------------- Cảm xúc & cảnh báo
  MR.view({ id: 'wellbeing', title: 'Cảm xúc & cảnh báo', icon: '💛', phase: 3, roles: ['parent'], mount(root, ctx) {
    let alerts = [], students = [], filt = 'open'; const banner = h('div'), body = h('div'), tabs = h('div', { class: 'tabs' }), rec = h('div');
    const canAct = true;
    root.append(banner, h('div', { class: 'note', text: 'Robot chỉ lắng nghe, động viên, khuyên nói với người lớn — không chẩn đoán, không tư vấn nội dung. Nhãn cảm xúc là tín hiệu phụ có độ tin cậy, cần người thật duyệt. Cảnh báo ĐỎ gửi ngay kể cả khi hội thoại ở chế độ ẩn.' }), ui.card('Danh sách cảnh báo', tabs, body), ui.card('Người nhận cảnh báo', rec));
    const T = [['open', 'Đang mở'], ['red', 'Đỏ'], ['yellow', 'Vàng'], ['green', 'Xanh'], ['closed', 'Đã đóng']];
    const paintTabs = () => tabs.replaceChildren(...T.map(([k, l]) => h('button', { class: filt === k ? 'active' : '', text: l, onclick: () => { filt = k; paintTabs(); paint(); } })));
    function paint() {
      const reds = alerts.filter((a) => a.level === 'red' && a.status === 'new');
      banner.replaceChildren(...(reds.length ? [h('div', { class: 'note bad', text: '🚨 ' + reds.length + ' cảnh báo ĐỎ chưa xử lý — nhấn vào dòng để xem và xác nhận.' })] : []));
      const rows = alerts.filter((a) => (filt === 'open' ? a.status !== 'closed' : filt === 'closed' ? a.status === 'closed' : a.level === filt)).sort((x, y) => y.at - x.at);
      body.replaceChildren(ui.table([{ label: 'Mức', render: (a) => ui.badge(LVL[a.level], a.level) }, { label: 'Bé', render: (a) => studentName(students, a.studentId) }, { label: 'Chủ đề', key: 'topic' }, { label: 'Tóm tắt', key: 'summary' }, { label: 'Lúc', render: (a) => ui.fmtTime(a.at) },
        { label: 'Xử lý', render: (a) => ui.badge({ new: 'mới', seen: 'đã xem', closed: 'đã đóng' }[a.status] || a.status, a.status === 'new' ? 'red' : '') }], rows, { rowClass: (a) => 'lvl-' + a.level, onRow: open, empty: 'Không có cảnh báo.' }));
    }
    function open(a) { ctx.api.logAccess('Xem cảnh báo ' + a.id);
      ui.form('Cảnh báo ' + LVL[a.level], [{ key: 'info', label: 'Nội dung (đã tóm tắt)', type: 'textarea', value: `${studentName(students, a.studentId)} · ${a.topic}\n${a.summary}` }, { key: 'status', label: 'Trạng thái xử lý', type: 'select', options: [['new', 'Mới'], ['seen', 'Đã xem / đang xử lý'], ['closed', 'Đã đóng']], value: a.status }, { key: 'note', label: 'Ghi chú xử lý', type: 'textarea', value: a.note }],
        (v) => (a.level === 'red' && v.status === 'closed' && !String(v.note || '').trim() ? ui.toast('Cảnh báo ĐỎ: ghi chú cách đã xử lý trước khi đóng') : ui.act(() => ctx.api.updateAlert(a.id, { status: v.status, note: v.note }), 'Đã cập nhật'))); }
    ctx.sub(ctx.api.onAlerts((l) => { alerts = l; paint(); })); ctx.sub(ctx.api.onStudents((l) => { students = l; paint(); }));
    ctx.sub(ctx.api.onSetting('alertRecipients', (v) => { const list = v.list || []; rec.replaceChildren(ui.table([{ label: 'Người nhận', key: 'name' }, { label: 'Liên hệ', key: 'contact' }, { label: 'Nhận mức', render: (r) => ui.badge(r.level === 'red' ? 'Đỏ (ngay)' : 'Vàng (tổng hợp ngày)', r.level) }], list, { empty: 'Chưa cấu hình người nhận — BẮT BUỘC trước khi pilot.' }),
      h('div', { class: 'row' }, h('button', { class: 'btn', text: '+ Thêm người nhận', onclick: () => ui.form('Người nhận cảnh báo', [{ key: 'name', label: 'Họ tên / chức danh', required: true }, { key: 'contact', label: 'Email / SĐT', required: true }, { key: 'level', label: 'Nhận mức', type: 'select', options: [['red', 'Đỏ (gửi ngay)'], ['yellow', 'Vàng (tổng hợp ngày)']] }], (x) => ui.act(() => ctx.api.saveSetting('alertRecipients', { list: [...list, x] }), 'Đã thêm')) })),
      h('p', { class: 'muted small', text: 'Cần chốt trước: ai là người nhận cảnh báo đỏ và cách gia đình xử lý. Cảnh báo chỉ gửi bản tóm tắt, không kèm lời thoại gốc.' })); }));
    paintTabs();
  } });

  // ---------------------------------------------------------------- Riêng tư & nhật ký truy cập
  MR.view({ id: 'privacy', title: 'Riêng tư & nhật ký', icon: '🔐', phase: 3, roles: ['parent'], mount(root, ctx) {
    let st = [], pol = {}; const cons = h('div'), polBox = h('div'), logBox = h('div');
    root.append(
      ui.card('Đồng ý của người giám hộ', cons), ui.card('Chính sách lưu giữ', polBox),
      ui.card('Xoá dữ liệu học sinh', h('div', { class: 'note bad', text: 'Xoá toàn bộ tiến độ, buổi học và cảnh báo của một học sinh (không thể hoàn tác). Nhật ký truy cập không xoá được.' }), h('div', { class: 'row' }, h('button', { class: 'btn danger', text: 'Chọn học sinh để xoá dữ liệu…', onclick: () => ui.form('Xoá dữ liệu học sinh', [{ key: 'id', label: 'Bé', type: 'select', options: st.map((s) => [s.id, s.nick + ' (' + s.code + ')']) }, { key: 'ok', label: 'Gõ XOA để xác nhận', required: true }], (v) => (v.ok === 'XOA' ? ui.act(async () => { await ctx.api.deleteStudentData(v.id); ctx.api.logAccess('Xoá dữ liệu học sinh ' + v.id); }, 'Đã xoá dữ liệu') : ui.toast('Chưa xác nhận đúng'))) }))),
      ui.card('Nhật ký truy cập (không xoá được)', logBox),
      ui.card('Danh mục tuân thủ', h('div', { class: 'chk-list' }, ['Dữ liệu tối thiểu: chỉ biệt danh + mã, không lưu họ tên đầy đủ', 'Âm thanh tạm xoá ngay sau khi chấm', 'Hội thoại mã hoá, hết hạn tự xoá theo chính sách', 'Phân quyền theo vai trò + nhật ký “ai xem gì, khi nào”', 'Nói rõ với trẻ từ đầu: “Nếu con gặp nguy hiểm, mình sẽ nhờ người lớn giúp con”', 'Kiểm tra pháp lý về dữ liệu trẻ em và điều khoản dịch vụ AI (nơi lưu dữ liệu)'].map((t) => h('label', {}, h('input', { type: 'checkbox' }), h('span', { text: t }))))));
    ctx.sub(ctx.api.onStudents((l) => { st = l; const miss = l.filter((s) => !s.consent); cons.replaceChildren(h('div', { class: 'grid3' }, ui.stat('Đã đồng ý', l.length - miss.length, '', 'good'), ui.stat('Chưa đồng ý', miss.length, miss.length ? 'robot KHÔNG lưu dữ liệu các em này' : '', miss.length ? 'bad' : ''), ui.stat('Tổng', l.length)), miss.length ? h('div', { class: 'note warnk', text: 'Chưa đồng ý: ' + miss.map((s) => s.nick).join(', ') }) : null); }));
    ctx.sub(ctx.api.onSetting('privacy', (p) => { pol = p || {}; polBox.replaceChildren(ui.kv('Hội thoại tự xoá sau', (pol.retentionDays ?? 30) + ' ngày'), ui.kv('Mặc định chế độ ẩn nội dung', pol.hiddenDefault ? 'bật' : 'tắt'), ui.kv('Xoá âm thanh ngay sau chấm điểm', pol.voiceDeleteNow ? 'bật' : 'tắt'),
      h('div', { class: 'row' }, h('button', { class: 'btn', text: 'Sửa chính sách', onclick: () => ui.form('Chính sách lưu giữ', [{ key: 'retentionDays', label: 'Số ngày giữ hội thoại', type: 'number', min: 1, max: 365, value: pol.retentionDays ?? 30 }, { key: 'hiddenDefault', label: 'Mặc định chế độ ẩn', type: 'checkbox', value: pol.hiddenDefault }, { key: 'voiceDeleteNow', label: 'Xoá âm thanh ngay sau khi chấm', type: 'checkbox', value: pol.voiceDeleteNow }], (v) => ui.act(() => ctx.api.saveSetting('privacy', v), 'Đã lưu')) }))); }));
    ctx.sub(ctx.api.onAccessLog((l) => logBox.replaceChildren(ui.table([{ label: 'Lúc', render: (r) => ui.fmtTime(r.at) }, { label: 'Ai', key: 'who' }, { label: 'Làm gì', key: 'what' }], l.slice(0, 30)))));
  } });

  // ---------------------------------------------------------------- Pilot & nghiệm thu
  const CHECKS = [['stop100', 'Dừng động cơ ≤ 100 ms sau lệnh dừng / vật cản'], ['cliff50', 'Không rơi mép bàn khi thử 50 lần'], ['expr200', 'Chuyển biểu cảm ≤ 200 ms; hiển thị 1 giờ không treo'], ['wake', 'Wake word ≥ 90% (yên tĩnh), ≥ 80% (lớp ồn vừa); → LISTENING ≤ 500 ms'], ['web', 'Mở trang điều khiển ≤ 3 s; lệnh LAN ≤ 150 ms; mất mạng robot dừng an toàn'], ['ota20', 'OTA 20 lần liên tiếp không hỏng; rút nguồn giữa chừng vẫn chạy bản cũ'], ['lesson10', 'Phiên học 10 phút không lỗi; ghi đúng tiến độ từng em; chạy được 1 bài offline'], ['latency', 'Hỏi–đáp có tiếng trả lời đầu tiên ≤ 2,5 s khi có mạng'], ['red', 'Cảnh báo đỏ đến đúng người nhận; bộ câu mẫu có chuyên gia tâm lý duyệt'], ['day', 'Chạy liên tục 1 ngày học không treo; watchdog tự phục hồi'], ['setup10', 'Giáo viên cấu hình xong lớp ≤ 10 phút; trẻ dùng được không cần đọc chữ']];
  MR.view({ id: 'pilot', title: 'Pilot & nghiệm thu', icon: '🧪', phase: 3, roles: ['admin'], mount(root, ctx) {
    let checks = {}; const list = h('div', { class: 'chk-list' }), prog = h('div'), fb = h('div'), kpi = h('div', { class: 'grid4' });
    root.append(kpi, ui.card('Danh mục nghiệm thu (từ báo cáo mục 5, 6, 8)', prog, list), ui.card('Phản hồi người dùng thử', h('div', { class: 'row' }, h('button', { class: 'btn primary', text: '+ Ghi phản hồi', onclick: () => ui.form('Phản hồi', [{ key: 'who', label: 'Ai (giáo viên / quan sát / phụ huynh)', required: true }, { key: 'kind', label: 'Loại', type: 'select', options: ['Trải nghiệm', 'Kỹ thuật', 'Nội dung', 'An toàn'] }, { key: 'rating', label: 'Điểm (1–5)', type: 'number', min: 1, max: 5, value: 4 }, { key: 'note', label: 'Nội dung', type: 'textarea', required: true }], (v) => ui.act(() => ctx.api.addFeedback(v), 'Đã ghi')) })), fb));
    kpi.replaceChildren(ui.stat('G1 An toàn', '≤ 100 ms', 'dừng động cơ khi có lệnh/vật cản'), ui.stat('G2 Gắn kết', 'phiên/tuần', 'xem Tiến độ học tập'), ui.stat('G3 Học tiếng Anh', 'từ đã học · nhớ 7 ngày', 'xem Tiến độ học tập'), ui.stat('G4 Cảm xúc', 'thời gian báo', 'từ dấu hiệu → người phụ trách nhận'));
    ctx.sub(ctx.api.onSetting('pilot', (p) => { checks = (p && p.checks) || {}; const done = CHECKS.filter(([k]) => checks[k]).length; prog.replaceChildren(ui.bar(ui.pct(done, CHECKS.length), done === CHECKS.length ? 'ok' : ''), h('p', { class: 'muted small', text: done + '/' + CHECKS.length + ' hạng mục đạt' }));
      list.replaceChildren(...CHECKS.map(([k, t]) => h('label', {}, h('input', { type: 'checkbox', checked: !!checks[k], onchange: (e) => ui.act(() => ctx.api.saveSetting('pilot', { checks: { ...checks, [k]: e.target.checked } })) }), h('span', { text: t })))); }));
    ctx.sub(ctx.api.onFeedback((l) => fb.replaceChildren(ui.table([{ label: 'Lúc', render: (r) => ui.fmtTime(r.at) }, { label: 'Ai', key: 'who' }, { label: 'Loại', key: 'kind' }, { label: 'Điểm', render: (r) => '★'.repeat(r.rating || 0) }, { label: 'Nội dung', key: 'note' }], l, { empty: 'Chưa có phản hồi.' }))));
  } });
})();
