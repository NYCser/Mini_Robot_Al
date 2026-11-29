/* PHASE 2 – HỆ THỐNG: nối API/Firebase, 3 luồng (từ xa / tự hành / theo lịch), hội thoại thông minh.
   Task tham chiếu: P2-01 (3 luồng), P2-05 (web từ xa), P2-06 (mất kết nối), P2-07..09 (tự hành), P2-10..13 (lịch),
   P2-14..17 (hội thoại, wake word, độ trễ), P2-18 (điều phối ưu tiên). */
(function () {
  const { h, ui } = MR;
  const STAFF = ['parent'];

  // ---------------------------------------------------------------- Đội robot
  MR.view({ id: 'fleet', title: 'Các robot', icon: '🤖', phase: 2, roles: ['admin'], mount(root, ctx) {
    const data = {}; const body = h('div');
    root.append(ui.card('Tất cả robot', h('p', { class: 'muted small', text: 'Bấm một dòng để chọn robot đang điều khiển. Trạng thái cập nhật theo thời gian thực (Firebase RTDB).' }), body));
    const paint = () => body.replaceChildren(ui.table([
      { label: 'Robot', render: (d) => h('b', { text: d.name }) }, { label: 'Lớp', key: 'class' },
      { label: 'Trạng thái', render: (d) => (data[d.id]?.online ? ui.badge(data[d.id].state, 'ok') : ui.badge('offline', 'no')) },
      { label: 'Pin', render: (d) => { const b = data[d.id]?.telemetry?.batt; return b == null ? '—' : h('span', { class: b < 20 ? 'warn' : '', text: b + '%' }); } },
      { label: 'Firmware', render: (d) => { const t = data[d.id]?.telemetry; return t ? t.fw + ' · ' + t.ch : '—'; } },
      { label: 'Chế độ', render: (d) => MR.MODES[data[d.id]?.telemetry?.mode] ?? '—' },
      { label: '', render: (d) => (d.id === MR.state.devId ? ui.badge('đang chọn', 'info') : '') },
    ], MR.state.devices, { onRow: (d) => { document.getElementById('deviceSelect').value = d.id; document.getElementById('deviceSelect').dispatchEvent(new Event('change')); } }));
    MR.state.devices.forEach((d) => ctx.sub(ctx.api.onDevice(d.id, (s) => { data[d.id] = s; paint(); })));
    paint();
  } });

  // ---------------------------------------------------------------- Tự hành & điều phối
  const STATE_TABLE = [['ERROR / OBSTACLE', 1, 'Dừng chức năng nguy hiểm, luôn ngắt mọi thứ khác'], ['LOW_BATTERY / UPDATING', 2, 'Hạn chế chuyển động / không bị ngắt khi cập nhật'], ['CONFIDING', 3, 'Trẻ đang tâm sự — không bị trò chơi ngắt'], ['LISTENING / SPEAKING', 4, 'Nghe / nói'], ['LESSON', 5, 'Học tiếng Anh'], ['MOVING / INTERACTING', 6, 'Di chuyển / chạm'], ['PROGRAM', 7, 'Bài do trẻ soạn'], ['IDLE', 8, 'Chờ lệnh → ngủ sau 60 giây'], ['SLEEP', 9, 'Ngủ, thức khi chạm / từ khoá / lệnh']];
  MR.view({ id: 'autonomy', title: 'Chế độ & tự hành', icon: '🧭', phase: 2, roles: STAFF, mount(root, ctx) {
    const cur = h('div', { class: 'note' });
    const send = (type, p, ok) => ui.act(() => ctx.api.command(ctx.devId(), type, p), ok);
    const modeBtns = MR.MODES.map((m, i) => h('button', { text: m, onclick: () => send('mode', { mode: i }, 'Đã đổi chế độ') }));
    const AUTO = [['explore', '🔎 Tự khám phá', 'Lang thang an toàn: tốc độ thấp, bán kính nhỏ, dùng ToF + chống rơi.'], ['patrol', '🚓 Tuần tra', 'Đi theo lộ trình đơn giản bằng encoder (P2-08).'], ['dock', '🔌 Về trạm sạc', 'Tự về khi pin yếu — tuỳ chọn (P2-09).']];
    root.append(
      ui.card('Ba luồng điều khiển', h('div', { class: 'seg', id: 'modeSeg' }, modeBtns), cur,
        h('p', { class: 'muted small', text: 'Từ xa: lệnh từ web/giọng nói. Tự hành: robot tự đi trong phạm vi an toàn. Theo lịch: chạy hành động đã đặt sẵn (lưu trên Firebase và microSD).' })),
      ui.card('Tự hành', h('div', { class: 'grid3' }, AUTO.map(([k, t, d]) => h('div', { class: 'stat' }, h('div', { class: 'sl', text: t }), h('p', { class: 'muted small', text: d }), h('button', { class: 'btn', text: 'Bật', onclick: () => send('auto', { kind: k }, 'Đã bật: ' + t) })))),
        h('div', { class: 'row' }, h('button', { class: 'btn danger', text: '■ Dừng & về điều khiển từ xa', onclick: () => { send('stop', {}); send('mode', { mode: 0 }, 'Đã về điều khiển từ xa'); } }))),
      ui.card('An toàn khi mất kết nối', h('div', { class: 'note warnk', text: 'Mất tín hiệu điều khiển quá hạn (400 ms với lệnh lái; mất MQTT khi đang chạy) → robot dừng động cơ ngay. An toàn chạy trong firmware, không phụ thuộc web/mạng.' }),
        ui.kv('Lệnh lái hết hạn sau', '400 ms (ttl, tối đa 1000 ms)'), ui.kv('Dừng sau lệnh stop', '≤ 100 ms'), ui.kv('Tự hành khi mất mạng', 'Dừng, về IDLE (chế độ lịch đã lưu trên microSD vẫn chạy)')),
      ui.card('Bộ điều phối ưu tiên (1 = cao nhất)', ui.table([{ label: 'Ưu tiên', key: 1, w: '70px' }, { label: 'Trạng thái', render: (r) => h('b', { text: r[0] }) }, { label: 'Ghi chú', key: 2 }], STATE_TABLE.map((r) => [r[0], r[1], r[2]]).map((r) => ({ 0: r[0], 1: r[1], 2: r[2] }))),
        h('p', { class: 'muted small', text: 'Trạng thái mới chỉ thay thế trạng thái hiện tại nếu ưu tiên cao hơn hoặc bằng; ngoại lệ: hết thời gian chờ hoặc module báo xong việc. Sự kiện an toàn luôn thắng.' })));
    ctx.onDevice((s) => { const t = s.telemetry || {}; modeBtns.forEach((b, i) => b.classList.toggle('active', i === t.mode)); cur.textContent = `Đang ở: ${MR.MODES[t.mode] ?? '—'}${t.auto ? ' (' + t.auto + ')' : ''} · trạng thái ${s.state}`; });
  } });

  // ---------------------------------------------------------------- Lịch trình
  const ACTIONS = [['alarm', '⏰ Báo thức (chuông + câu nói)'], ['expression', 'Biểu cảm'], ['say', 'Nói một câu'], ['wake', 'Đánh thức'], ['sleep', 'Đi ngủ'], ['auto', 'Bật tự hành'], ['mode_remote', 'Về điều khiển từ xa'], ['lesson', 'Bắt đầu bài học']];
  const actText = (a) => (['alarm', 'remind'].includes(a.type) || (a.type === 'expression' && 'greet' in a) || (a.type === 'lesson' && a.kind)) ? MR.kidSummary(a) : a.type === 'expression' ? 'Biểu cảm ' + (MR.EXPR_NAME[a.exp] || a.exp) : a.type === 'say' ? 'Nói: “' + a.text + '”' : a.type === 'auto' ? 'Tự hành: ' + a.kind : a.type === 'mode' ? 'Về điều khiển từ xa' : a.type === 'lesson' ? 'Bài: ' + a.topic : ({ wake: 'Đánh thức', sleep: 'Đi ngủ' }[a.type] || a.type);
  MR.view({ id: 'schedule', title: 'Lịch trình', icon: '🗓️', phase: 2, roles: ['parent'], mount(root, ctx) {
    const can = true; const list = h('ul', { class: 'list' }), empty = ui.empty('Chưa có lịch nào.'); let names = {};
    const kidBox = h('div');
    ctx.sub(ctx.api.onStudents((l) => { names = Object.fromEntries(l.map((x) => [x.id, x.nick])); kidBox.replaceChildren(...l.map((x) => h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked: !!x.scheduleAllowed, onchange: (e) => ui.act(() => ctx.api.saveStudent({ id: x.id, scheduleAllowed: e.target.checked }), e.target.checked ? 'Đã cho ' + x.nick + ' tự đặt lịch' : 'Đã tắt với ' + x.nick) }), h('span', { text: x.nick })))); }));
    root.append(ui.card('Lịch của robot', h('div', { class: 'note', text: 'Lịch lưu trên Firebase và được đồng bộ hai chiều xuống thẻ microSD của robot (P2-12): mất Wi-Fi robot vẫn chạy đúng lịch. Cần RTC/NTP chuẩn giờ.' }), list, empty,
      can ? h('div', { class: 'row' }, h('button', { class: 'btn primary', text: '+ Thêm lịch', onclick: addDlg })) : null));
    root.append(ui.card('Bé tự đặt lịch cho robot', h('p', { class: 'muted small', text: `Bật cho bé nào thì bé đó được tự đặt tối đa ${MR.KID_DEFS.max} lịch, trong khung ${MR.KID_DEFS.from}–${MR.KID_DEFS.to}. Bé chọn trong các loại có sẵn (báo thức, nhắc học, uống nước, vận động, khen, đi ngủ, làm mặt vui, ôn từ) và các lịch bạn tạo với dấu “⭐ bé chọn được” — bé chỉ chọn giờ/ngày, không sửa được việc và không nhập câu tự do. Bạn có thể tắt, xoá hoặc khoá lịch của bé bất cứ lúc nào.` }), kidBox));
    ctx.sub(ctx.api.onSchedules(ctx.devId(), (rows) => { empty.classList.toggle('hidden', rows.length > 0);
      list.replaceChildren(...rows.sort((a, b) => a.time.localeCompare(b.time)).map((s) => {
        const sw = h('input', { type: 'checkbox', checked: s.enabled !== false, disabled: !can, title: 'Bật/tắt', onchange: () => ui.act(() => ctx.api.toggleSchedule(s.id, sw.checked)) });
        return h('li', {}, h('span', {}, h('b', { text: s.time + ' · ' + s.name }), s.createdBy === 'student' ? h('span', { class: 'pill yellow', text: ' 🧒 ' + (names[s.studentId] || 'bé') + ' đặt' }) : (s.kidPick ? h('span', { class: 'pill ok', text: ' ⭐ bé chọn được' }) : null), h('div', { class: 'muted small', text: ((s.days || []).length === 7 ? 'Hằng ngày' : (s.days || []).map((d) => MR.DAYS[d]).join(', ')) + ' — ' + actText(s.action) })),
          can ? h('span', { class: 'sp' }, sw, s.createdBy === 'student' ? h('button', { class: 'btn', title: s.locked ? 'Mở khoá cho bé' : 'Khoá: bé không bật lại được', text: s.locked ? '🔒' : '🔓', onclick: () => ui.act(() => ctx.api.lockSchedule(s.id, !s.locked), s.locked ? 'Đã mở khoá' : 'Đã khoá lịch của bé') }) : null, h('button', { class: 'btn', text: '🗑', onclick: () => ui.confirm('Xoá lịch "' + s.name + '"?') && ui.act(() => ctx.api.deleteSchedule(s.id), 'Đã xoá') })) : null); })); }));
    function addDlg() {
      ui.form('Thêm lịch', [{ key: 'name', label: 'Tên lịch', required: true }, { key: 'time', label: 'Giờ', type: 'time', value: '08:00', required: true },
        { key: 'days', label: 'Ngày (nhập số: 0=CN, 1=T2 … 6=T7, cách nhau dấu phẩy)', value: '1,2,3,4,5' },
        { key: 'type', label: 'Hành động', type: 'select', options: ACTIONS },
        { key: 'param', label: 'Tham số', hint: 'Báo thức/Nói: nội dung câu · Biểu cảm: số 1–16 · Tự hành: explore|patrol|dock · Bài học: tên chủ đề' },
        { key: 'tone', label: 'Chuông (chỉ cho Báo thức)', type: 'select', options: Object.entries(MR.KID_DEFS.tones) },
        { key: 'kidPick', label: 'Cho bé chọn lịch này trong “Lịch của em” (bé chỉ chọn giờ/ngày, không sửa được việc)', type: 'checkbox', value: true }],
      (v) => { const a = { expression: { type: 'expression', exp: Number(v.param) || 2 }, say: { type: 'say', text: (v.param || 'Xin chào!').slice(0, 120) }, wake: { type: 'wake' }, sleep: { type: 'sleep' }, auto: { type: 'auto', kind: ['explore', 'patrol', 'dock'].includes(v.param) ? v.param : 'explore' }, mode_remote: { type: 'mode', mode: 0 }, lesson: { type: 'lesson', topic: v.param || 'Animals' }, alarm: { type: 'alarm', tone: v.tone || 'bird', text: (v.param || 'Dậy thôi nào!').slice(0, 120), volume: 65, snoozeMin: 5 } }[v.type];
        const days = v.days.split(',').map((x) => Number(x.trim())).filter((x) => x >= 0 && x <= 6);
        return ui.act(() => ctx.api.saveSchedule({ deviceId: ctx.devId(), name: v.name.trim(), time: v.time, days, action: a, enabled: true, kidPick: !!v.kidPick }), 'Đã lưu lịch'); });
    }
  } });

  // ---------------------------------------------------------------- Hội thoại
  MR.view({ id: 'convo', title: 'Hội thoại thông minh', icon: '💬', phase: 2, roles: STAFF, mount(root, ctx) {
    const cfgBox = h('div'), latBox = h('div', { class: 'grid3' }), chat = h('div', { class: 'chat' }), chatEmpty = ui.empty('Chưa có lời thoại. Bật “Hiện lời thoại” để xem trực tiếp.');
    let cfg = {};
    const show = h('input', { type: 'checkbox', onchange: () => { ui.act(() => ctx.api.saveConfig(ctx.devId(), { showSubtitles: show.checked }), show.checked ? 'Đã bật hiện lời thoại' : 'Đã tắt — lời thoại đã được xoá'); } });
    root.append(
      ui.card('Độ trễ hội thoại (mục tiêu: tiếng trả lời đầu tiên ≤ 2,5 giây khi có mạng)', latBox, h('p', { class: 'muted small', text: 'Chuỗi: robot thu âm → STT → LLM → TTS (streaming) → loa. Đo thực tế ở telemetry.' })),
      ui.card('Persona & nội dung', cfgBox),
      ui.card('Lời thoại trực tiếp', h('label', { class: 'switch' }, show, h('span', { text: 'Hiện lời thoại (mặc định tắt; tắt sẽ xoá các dòng đã hiện)' })), chat, chatEmpty,
        h('div', { class: 'note warnk', text: 'Dữ liệu giọng nói và hội thoại của trẻ là dữ liệu nhạy cảm: chỉ hiện khi giáo viên bật; không lưu ở web.' })),
      ui.card('Giọng nói → hành động (hiểu ý định)', ui.table([{ label: 'Trẻ nói (ví dụ)', key: 0 }, { label: 'Robot làm', key: 1 }], [{ 0: '“Tiến lên / đi thẳng”', 1: 'Lái tiến chậm (có ttl)' }, { 0: '“Quay trái / quay phải”', 1: 'Quay tại chỗ' }, { 0: '“Nhảy đi”', 1: 'Chuỗi chuyển động + biểu cảm vui' }, { 0: '“Hôm nay học gì?”', 1: 'Bắt đầu bài học đã chọn' }, { 0: '“Dừng lại!”', 1: 'Dừng động cơ ≤ 100 ms (luôn ưu tiên)' }]),
        h('p', { class: 'muted small', text: 'Bảng này là tài liệu; logic hiểu ý định nằm ở backend AI (P2-15) và gửi về robot dưới dạng lệnh cùng format với lệnh từ web.' })));
    const paintCfg = () => cfgBox.replaceChildren(
      h('div', { class: 'row' }, h('button', { class: 'btn primary', text: 'Sửa persona', onclick: () => ui.form('Persona & bộ lọc', [
        { key: 'persona', label: 'Tính cách / chỉ dẫn', type: 'textarea', value: cfg.persona }, { key: 'topics', label: 'Chủ đề cho phép (cách nhau dấu phẩy)', value: (cfg.topics || []).join(', ') }, { key: 'blocked', label: 'Chủ đề chặn (cách nhau dấu phẩy)', value: (cfg.blocked || []).join(', ') },
        { key: 'maxWords', label: 'Độ dài câu trả lời tối đa (từ)', type: 'number', min: 10, max: 120, value: cfg.maxWords ?? 40 }, { key: 'filter', label: 'Bộ lọc nội dung', type: 'select', options: [['strict', 'Nghiêm ngặt (trẻ nhỏ)'], ['normal', 'Bình thường']], value: cfg.filter }],
        (v) => ui.act(() => ctx.api.saveConfig(ctx.devId(), { persona: v.persona, topics: v.topics.split(',').map((x) => x.trim()).filter(Boolean), blocked: v.blocked.split(',').map((x) => x.trim()).filter(Boolean), maxWords: v.maxWords, filter: v.filter }), 'Đã lưu persona')) })),
      ui.kv('Tính cách', cfg.persona || '—'), ui.kv('Chủ đề cho phép', (cfg.topics || []).join(', ') || '—'), ui.kv('Chủ đề chặn', (cfg.blocked || []).join(', ') || '—'), ui.kv('Độ dài tối đa', (cfg.maxWords ?? '—') + ' từ'), ui.kv('Bộ lọc', cfg.filter === 'strict' ? 'Nghiêm ngặt' : 'Bình thường'), ui.kv('Tên đánh thức (wake word)', cfg.wakeWord || '—'));
    let lines = []; const paintChat = () => { const on = !!cfg.showSubtitles; chat.classList.toggle('hidden', !on); chatEmpty.classList.toggle('hidden', on && lines.length > 0); chat.replaceChildren(...(on ? lines : []).map((l) => h('div', { class: 'bubble ' + l.who, text: l.text }))); chat.scrollTop = 1e9; };
    ctx.sub(ctx.api.onConvo(ctx.devId(), (l) => { lines = l; paintChat(); }));
    ctx.sub(ctx.api.onConfig(ctx.devId(), (c) => { cfg = c || {}; show.checked = !!cfg.showSubtitles; paintCfg(); paintChat(); }));
    ctx.onDevice((s) => { const lat = s.telemetry?.lat; if (!lat) { latBox.replaceChildren(ui.empty('Chưa có số đo.')); return; } const tot = lat.stt + lat.llm + lat.tts; latBox.replaceChildren(ui.stat('STT', lat.stt + ' ms'), ui.stat('LLM', lat.llm + ' ms'), ui.stat('TTS', lat.tts + ' ms'), ui.stat('Tổng', (tot / 1000).toFixed(1) + ' s', tot <= 2500 ? 'đạt ≤ 2,5 s' : 'chậm hơn mục tiêu', tot <= 2500 ? 'good' : 'warnk')); });
  } });
})();
