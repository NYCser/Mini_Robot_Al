/* PHASE 1 – BASIC: robot chạy được, biểu cảm, nói/phụ đề, pin, chống rơi & tránh vật cản, web điều khiển.
   Task tham chiếu: P1-05..08 (động cơ, an toàn), P1-15..19 (OLED, biểu cảm, chạm, phụ đề, web điều khiển). */
(function () {
  const { h, ui } = MR;
  const STAFF = ['parent'];

  // ---------------------------------------------------------------- Tổng quan
  MR.view({ id: 'home', title: 'Tổng quan', icon: '🏠', phase: 1, roles: ['admin', 'parent'], mount(root, ctx) {
    const eyes = h('div', { class: 'eyes', dataset: { exp: 'normal' } }, h('div', { class: 'eye' }), h('div', { class: 'eye' }));
    const chip = h('div', { class: 'statechip', text: '—' }), sub = h('div', { class: 'muted' });
    const rows = {};
    const battBar = ui.bar(0), rssiBar = ui.bar(0), mods = h('div', { class: 'sp' }), warn = h('div', { class: 'warn hidden' }), lastLine = h('div', { class: 'note hidden' });
    const mk = (label, bar, key) => { rows[key] = h('b', { text: '—' }); return h('div', { class: 'kv' }, h('span', { text: label }), bar || h('span'), rows[key]); };
    root.append(
      h('div', { class: 'grid2' },
        h('div', { class: 'card face' }, eyes, chip, sub, lastLine),
        ui.card('Giám sát', mk('Pin', battBar, 'batt'), mk('Wi-Fi', rssiBar, 'rssi'), mk('Chế độ', null, 'mode'), mk('Firmware', null, 'fw'), mk('Thời gian chạy', null, 'up'), mk('RAM trống', null, 'heap'), mk('Khoảng cách phía trước', null, 'tof'), mk('Chống rơi (mép bàn)', null, 'cliff'), mk('Cập nhật lúc', null, 'ts'), warn)),
      ui.card('Tình trạng module', h('p', { class: 'muted small', text: 'Mỗi module tự báo sức khoẻ (HEALTH). Lỗi không nguy hiểm → robot chạy chế độ suy giảm.' }), mods));
    ctx.onDevice((s) => {
      const t = s.telemetry || {};
      eyes.dataset.exp = (s.state === 'IDLE' && s.expression && MR.EXPR_NAME[s.expression]) ? MR.EXPR_NAME[s.expression] : (MR.STATE_EXP[s.state] || 'normal');
      chip.textContent = s.online ? s.state : 'OFFLINE'; chip.className = 'statechip ' + (s.online ? s.state : '');
      sub.textContent = s.online ? (MR.STATE_VN[s.state] || '') : 'Robot chưa kết nối';
      rows.batt.textContent = t.batt == null ? 'chưa đo' : t.batt + '%' + (t.chg ? ' ⚡' : ''); battBar.firstChild.style.width = (t.batt ?? 0) + '%'; battBar.firstChild.style.background = t.batt < 20 ? 'var(--danger)' : t.batt < 40 ? 'var(--warn)' : 'var(--accent)';
      rows.rssi.textContent = t.rssi == null ? '—' : t.rssi + ' dBm'; rssiBar.firstChild.style.width = (t.rssi == null ? 0 : Math.max(0, Math.min(100, 2 * (t.rssi + 100)))) + '%';
      rows.mode.textContent = (MR.MODES[t.mode] ?? '—') + (t.auto ? ' · ' + t.auto : ''); rows.fw.textContent = t.fw ? `${t.fw} (${t.ch})` : '—';
      rows.up.textContent = t.up != null ? ui.fmtUp(t.up) : '—'; rows.heap.textContent = t.heap ? Math.round(t.heap / 1024) + ' KB' : '—';
      rows.tof.textContent = t.tof == null ? '—' : t.tof + ' cm' + (t.tof <= 10 ? ' ⛔ dừng' : t.tof <= 30 ? ' ⚠ giảm tốc' : ''); rows.cliff.textContent = t.cliff == null ? '—' : t.cliff ? '⚠ phát hiện mép' : 'an toàn';
      rows.ts.textContent = t.ts ? new Date(t.ts).toLocaleTimeString('vi-VN') : '—';
      warn.classList.toggle('hidden', !(t.batt < 20)); warn.textContent = t.batt < 10 ? 'Pin dưới 10%: robot hạn chế động cơ, sắp ngủ sâu.' : 'Pin dưới 20%: nhắc sạc.';
      mods.replaceChildren(...MR.MODULES.slice(1).map((n, i) => { const bad = (t.unhealthy || 0) & (1 << (i + 1)); return ui.badge(n + (bad ? ' ✗' : ' ✓'), bad ? 'no' : 'ok'); }));
    });
    let showSub = false, lastMsg = null;
    const paintLine = () => { lastLine.classList.toggle('hidden', !(showSub && lastMsg)); if (lastMsg) lastLine.textContent = (lastMsg.who === 'robot' ? '🤖 ' : '🧒 ') + lastMsg.text; };
    // Quản trị sản phẩm chỉ thấy sức khoẻ thiết bị — KHÔNG thấy bé nào đang học, hội thoại hay cấu hình của nhà
    if (MR.state.role === 'parent') {
      let names = {}, who = null; const line = h('div', { class: 'note hidden' }); sub.after(line);
      const paintWho = () => { line.classList.toggle('hidden', !who); if (who) line.textContent = '👧 Đang học: ' + (names[who.studentId] || who.studentId) + ' · nhận bằng ' + (who.via === 'rfid' ? 'thẻ RFID' : who.via === 'voice' ? 'giọng nói ' + Math.round((who.conf || 0) * 100) + '%' : 'xác nhận tay'); };
      ctx.sub(ctx.api.onStudents((l) => { names = Object.fromEntries(l.map((x) => [x.id, x.nick])); paintWho(); }));
      ctx.onDevice((s) => { who = (s.telemetry || {}).who || null; paintWho(); });
    }
    if (MR.state.role !== 'parent') return;
    ctx.sub(ctx.api.onConfig(ctx.devId(), (c) => { eyes.classList.toggle('sq', c?.eyeStyle === 'square'); showSub = !!c?.showSubtitles; paintLine(); }));
    ctx.sub(ctx.api.onConvo(ctx.devId(), (l) => { lastMsg = l[l.length - 1]; paintLine(); }));
  } });

  // ---------------------------------------------------------------- Lái
  let driveTimer = null, held = null;
  const speed = () => Number(document.getElementById('speed')?.value || 50);
  function sendDrive() { if (held) MR.api.drive(MR.state.devId, { l: held.l * speed(), r: held.r * speed(), ttl: 400 }).catch(() => {}); }
  function startDriving(l, r, btn) { if (!l && !r) return stopDriving(true); held = { l, r }; btn?.classList.add('held'); sendDrive(); clearInterval(driveTimer); driveTimer = setInterval(sendDrive, 150); }
  function stopDriving(sendStop = true) {
    clearInterval(driveTimer); driveTimer = null; const was = held; held = null; ui.$$('.d.held').forEach((b) => b.classList.remove('held'));
    if (sendStop && was && MR.state.devId) { MR.api.drive(MR.state.devId, { l: 0, r: 0, ttl: 400 }).catch(() => {}); MR.api.command(MR.state.devId, 'stop').catch(() => {}); }
  }
  MR.stopDriving = stopDriving;

  MR.view({ id: 'drive', title: 'Lái robot', icon: '🕹️', phase: 1, roles: STAFF, mount(root, ctx) {
    const mkBtn = (cls, label, l, r, aria) => { const b = h('button', { class: 'd ' + cls, text: label, 'aria-label': aria }); b.dataset.l = l; b.dataset.r = r;
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); startDriving(l, r, b); });
      ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((ev) => b.addEventListener(ev, () => held && stopDriving())); return b; };
    const spd = h('input', { id: 'speed', type: 'range', min: 10, max: 100, step: 5, value: 50 }), spdTxt = h('b', { text: '50' });
    spd.oninput = () => { spdTxt.textContent = spd.value; sendDrive(); };
    const status = h('div', { class: 'note' });
    root.append(ui.card('', h('div', { class: 'driveCard' },
      h('div', { class: 'dpad' }, mkBtn('up', '▲', 1, 1, 'Tiến (W)'), mkBtn('left', '◀', -1, 1, 'Quay trái (A)'), mkBtn('stop', '■', 0, 0, 'Dừng (Space)'), mkBtn('right', '▶', 1, -1, 'Quay phải (D)'), mkBtn('down', '▼', -1, -1, 'Lùi (S)')),
      h('div', { class: 'speed' }, h('label', { for: 'speed' }, 'Tốc độ tối đa: ', spdTxt, '%'), spd,
        h('p', { class: 'muted', text: 'Giữ nút để chạy · phím W A S D / mũi tên · Space để dừng. Thả tay là robot tự dừng (≤ 400 ms). Chế độ trẻ nhỏ giới hạn tốc độ tối đa trong Cài đặt.' })),
      h('button', { class: 'btn danger big', text: 'DỪNG KHẨN CẤP', onclick: () => { stopDriving(false); ui.act(() => ctx.api.command(ctx.devId(), 'estop'), 'ĐÃ DỪNG KHẨN CẤP'); } }),
      status)));
    ctx.onDevice((s) => { const t = s.telemetry || {}; status.className = 'note' + (s.state === 'ERROR' || s.state === 'OBSTACLE' ? ' bad' : t.batt < 20 ? ' warnk' : ''); status.textContent = `Trạng thái: ${s.state} · pin ${t.batt ?? '?'}% · phía trước ${t.tof ?? '?'} cm` + (s.state === 'ERROR' ? ' — bấm “Đánh thức” ở tab Vui chơi để hồi phục sau dừng khẩn cấp.' : ''); });
    const keys = { w: [1, 1], s: [-1, -1], a: [-1, 1], d: [1, -1], arrowup: [1, 1], arrowdown: [-1, -1], arrowleft: [-1, 1], arrowright: [1, -1] };
    const kd = (e) => { if (e.target.matches('input:not([type=range]),select,textarea')) return; const k = e.key.toLowerCase(); if (k === ' ') { e.preventDefault(); stopDriving(); return; } if (keys[k] && !e.repeat) { e.preventDefault(); startDriving(...keys[k]); } };
    const ku = (e) => { if (keys[e.key.toLowerCase()]) stopDriving(); };
    const bl = () => held && stopDriving(), vis = () => document.hidden && held && stopDriving();
    addEventListener('keydown', kd); addEventListener('keyup', ku); addEventListener('blur', bl); document.addEventListener('visibilitychange', vis);
    ctx.sub(() => { removeEventListener('keydown', kd); removeEventListener('keyup', ku); removeEventListener('blur', bl); document.removeEventListener('visibilitychange', vis); stopDriving(); });
  } });

  // ---------------------------------------------------------------- Vui chơi
  MR.view({ id: 'play', title: 'Vui chơi & nói chuyện', icon: '🎭', phase: 1, roles: STAFF, mount(root, ctx) {
    const send = (type, params, ok) => ui.act(() => ctx.api.command(ctx.devId(), type, params), ok);
    const say = h('input', { placeholder: 'Gõ câu cho robot nói (≤ 120 ký tự) — phụ đề hiện trên OLED', maxLength: 120 });
    const sayForm = h('form', { class: 'sp', onsubmit: (e) => { e.preventDefault(); if (say.value.trim()) { send('say', { text: say.value.trim() }, 'Robot đang nói'); say.value = ''; } } }, say, h('button', { class: 'btn primary', text: 'Nói' }));
    sayForm.firstChild.classList.add('grow');
    root.append(
      ui.card('Cảm xúc (biểu cảm trên OLED)', h('div', { class: 'chips' }, MR.EXPR.map(([id, , emoji, name]) => h('button', { class: 'btn', onclick: () => send('expression', { exp: id }) }, h('b', { text: emoji }), name)))),
      ui.card('Robot nói (TTS + phụ đề)', sayForm, h('p', { class: 'muted small', text: 'Dùng để thử loa, phụ đề và độ trễ. Hội thoại thông minh cấu hình ở Phase 2 → Hội thoại.' })),
      ui.card('Thức / ngủ', h('div', { class: 'row' }, h('button', { class: 'btn', text: '☀ Đánh thức', onclick: () => send('wake', {}, 'Đã gửi lệnh đánh thức') }), h('button', { class: 'btn', text: '🌙 Cho ngủ', onclick: () => send('sleep', {}, 'Đã gửi lệnh ngủ') })),
        h('p', { class: 'muted small', text: 'Robot ngủ thức dậy khi chạm, nghe từ khoá hoặc lệnh từ đây. Đánh thức cũng dùng để thoát trạng thái lỗi sau dừng khẩn cấp.' })));
  } });

  // ---------------------------------------------------------------- Cài đặt
  MR.view({ id: 'settings', title: 'Cài đặt robot', icon: '⚙️', phase: 1, roles: STAFF, mount(root, ctx) {
    const box = h('div'); root.append(box);
    ctx.sub(ctx.api.onConfig(ctx.devId(), (c) => { c = c || {}; box.replaceChildren(
      ui.card('Cấu hình trên robot', h('p', { class: 'muted small', text: 'Lưu vào Firebase → bridge gửi MQTT config/set → robot lưu NVS/microSD. Có hiệu lực kể cả khi mất mạng sau đó.' }),
        h('div', { class: 'row' }, h('button', { class: 'btn primary', text: 'Sửa cấu hình', onclick: () => edit(c) })),
        ui.kv('Tên robot', c.name || '—'), ui.kv('Tốc độ tối đa', (c.maxSpeed ?? '—') + '%  (trẻ nhỏ nên ≤ 50%)'), ui.kv('Âm lượng (giới hạn bảo vệ thính lực)', (c.volume ?? '—') + '%'), ui.kv('Độ sáng màn hình', (c.brightness ?? '—') + '%'),
        ui.kv('Kiểu mắt', c.eyeStyle === 'square' ? 'Vuông bo góc' : 'Tròn'), ui.kv('Cỡ mắt / khoảng cách', (c.eyeSize ?? '—') + ' / ' + (c.eyeGap ?? '—')), ui.kv('Đảo chiều bánh trái / phải', (c.wheelInvertL ? 'đảo' : 'thường') + ' / ' + (c.wheelInvertR ? 'đảo' : 'thường')), ui.kv('Tên gọi đánh thức', c.wakeWord || '—')),
      ui.card('Thiết bị', h('div', { class: 'row' }, h('button', { class: 'btn', text: 'Khởi động lại robot', onclick: () => ui.confirm('Khởi động lại robot?') && ui.act(() => ctx.api.command(ctx.devId(), 'reboot'), 'Đang khởi động lại') })), h('p', { class: 'muted small', text: 'Cập nhật phần mềm: Phase 3 → Cập nhật OTA.' })),
      logCard(ctx)); }));
    function edit(c) { ui.form('Cấu hình robot', [
      { key: 'name', label: 'Tên robot', value: c.name }, { key: 'maxSpeed', label: 'Tốc độ tối đa (%)', type: 'number', min: 10, max: 100, value: c.maxSpeed ?? 50 }, { key: 'volume', label: 'Âm lượng tối đa (%)', type: 'number', min: 0, max: 80, value: c.volume ?? 60, hint: 'Giới hạn ≤ 80% để bảo vệ thính lực trẻ' },
      { key: 'brightness', label: 'Độ sáng (%)', type: 'number', min: 5, max: 100, value: c.brightness ?? 80 }, { key: 'eyeStyle', label: 'Kiểu mắt', type: 'select', options: [['round', 'Tròn'], ['square', 'Vuông bo góc']], value: c.eyeStyle }, { key: 'eyeSize', label: 'Cỡ mắt (1–5)', type: 'number', min: 1, max: 5, value: c.eyeSize ?? 3 }, { key: 'eyeGap', label: 'Khoảng cách hai mắt (1–5)', type: 'number', min: 1, max: 5, value: c.eyeGap ?? 2 },
      { key: 'wheelInvertL', label: 'Đảo chiều bánh trái', type: 'checkbox', value: c.wheelInvertL }, { key: 'wheelInvertR', label: 'Đảo chiều bánh phải', type: 'checkbox', value: c.wheelInvertR }, { key: 'wakeWord', label: 'Tên gọi đánh thức', value: c.wakeWord, hint: 'Tuỳ công cụ nhận dạng: có thể chỉ hỗ trợ từ khoá có sẵn' },
    ], (v) => ui.act(() => ctx.api.saveConfig(ctx.devId(), v), 'Đã lưu cấu hình')); }
  } });

  function logCard(ctx) {
    const list = h('ul', { class: 'list mono' }), empty = ui.empty('Chưa có sự kiện.');
    ctx.sub(ctx.api.onEvents(ctx.devId(), (ev) => { empty.classList.toggle('hidden', ev.length > 0); list.replaceChildren(...ev.map((e) => h('li', {}, h('span', { text: ui.fmtTime(e.at) }), h('span', { text: e.type + (e.fw ? ' ' + e.fw : '') + (e.topic ? ' · ' + e.topic : '') + (e.code ? ' code=' + e.code : '') })))); }));
    return ui.card('Nhật ký sự kiện (bảo trì)', list, empty);
  }
})();
