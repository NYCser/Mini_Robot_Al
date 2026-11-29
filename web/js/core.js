/* ============================================================================
   core.js – khung ứng dụng. KHÔNG dùng ES module -> mở thẳng index.html (file://) cũng chạy.
   Thêm màn hình mới: tạo file js/v-<tên>.js gọi MR.view({...}) rồi thêm <script> vào index.html.
   ============================================================================ */
(function () {
  const MR = (window.MR = { views: [], state: { role: 'admin', devId: null, devices: [], dev: null, user: null }, api: null, ui: {} });
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  // Tạo DOM bằng textContent -> an toàn XSS với dữ liệu từ cloud
  function h(tag, props, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k === 'dataset') Object.assign(e.dataset, v);
      else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
      else if (k === 'style' && typeof v === 'string') e.style.cssText = v;
      else if (k in e) { try { e[k] = v; } catch { e.setAttribute(k, v); } } else e.setAttribute(k, v);
    }
    kids.flat(Infinity).forEach((c) => { if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c))); });
    return e;
  }
  const ui = MR.ui;
  MR.h = h; ui.h = h; ui.$ = $; ui.$$ = $$;

  // ---------------- tiện ích ----------------
  ui.toast = (msg) => { const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden'); clearTimeout(ui.toast.t); ui.toast.t = setTimeout(() => t.classList.add('hidden'), 2400); };
  ui.act = async (fn, ok) => { try { const r = await fn(); if (ok) ui.toast(ok); return r; } catch (e) { ui.toast('Lỗi: ' + (e.message || e)); } };
  ui.fmtUp = (s) => { s = Math.floor(s || 0); const hh = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return hh ? `${hh} giờ ${m} phút` : `${m} phút ${s % 60} giây`; };
  ui.fmtTime = (ms) => new Date(ms).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });
  ui.semver = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };
  ui.pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);
  ui.card = (title, ...kids) => h('div', { class: 'card' }, title ? h('h3', { text: title }) : null, kids);
  ui.badge = (text, kind = '') => h('span', { class: 'pill ' + kind, text });
  ui.kv = (k, v) => h('div', { class: 'kv' }, h('span', { text: k }), h('b', {}, v));
  ui.stat = (label, value, sub, kind = '') => h('div', { class: 'stat ' + kind }, h('div', { class: 'sv', text: value }), h('div', { class: 'sl', text: label }), sub ? h('div', { class: 'ss muted', text: sub }) : null);
  ui.bar = (pct, kind = '') => h('div', { class: 'bar' }, h('i', { style: `width:${Math.max(0, Math.min(100, pct))}%;` + (kind ? `background:var(--${kind})` : '') }));
  ui.phase = (n) => h('span', { class: 'ph ph' + n, text: 'P' + n });
  ui.empty = (t) => h('p', { class: 'muted', text: t });

  ui.table = (cols, rows, opts = {}) => {
    const t = h('table', { class: 'tbl' }, h('thead', {}, h('tr', {}, cols.map((c) => h('th', { text: c.label, style: c.w ? 'width:' + c.w : '' })))),
      h('tbody', {}, rows.length ? rows.map((r) => h('tr', { class: opts.rowClass ? opts.rowClass(r) : '', onclick: opts.onRow ? () => opts.onRow(r) : null }, cols.map((c) => h('td', { 'data-label': c.label }, c.render ? c.render(r) : String(r[c.key] ?? ''))))) : h('tr', {}, h('td', { colSpan: cols.length, class: 'muted', text: opts.empty || 'Không có dữ liệu.' }))));
    return h('div', { class: 'tblwrap' }, t);
  };

  // Hộp thoại form: fields = [{key,label,type,options,value,placeholder,required,hint}]
  ui.form = (title, fields, onSubmit, submitText = 'Lưu') => new Promise((resolve) => {
    const inputs = {};
    const body = fields.map((f) => {
      let inp;
      if (f.type === 'select') inp = h('select', {}, f.options.map((o) => { const [v, l] = Array.isArray(o) ? o : [o, o]; return h('option', { value: v, text: l, selected: String(v) === String(f.value) }); }));
      else if (f.type === 'textarea') inp = h('textarea', { rows: f.rows || 3, value: f.value ?? '', placeholder: f.placeholder || '' });
      else if (f.type === 'checkbox') inp = h('input', { type: 'checkbox', checked: !!f.value });
      else inp = h('input', { type: f.type || 'text', value: f.value ?? '', placeholder: f.placeholder || '', min: f.min, max: f.max, step: f.step });
      if (f.required) inp.required = true;
      inputs[f.key] = [inp, f];
      return h('label', { class: 'fld' + (f.type === 'checkbox' ? ' chk' : '') }, h('span', { text: f.label }), inp, f.hint ? h('small', { class: 'muted', text: f.hint }) : null);
    });
    const dlg = h('dialog', { class: 'dlg' });
    const form = h('form', { method: 'dialog', class: 'dform' }, h('h3', { text: title }), body,
      h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', text: 'Huỷ', onclick: () => { dlg.close(); resolve(null); } }), h('button', { class: 'btn primary', type: 'submit', text: submitText })));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const out = {}; for (const [k, [inp, f]] of Object.entries(inputs)) out[k] = f.type === 'checkbox' ? inp.checked : f.type === 'number' ? Number(inp.value) : inp.value;
      dlg.close(); await onSubmit(out); resolve(out);
    });
    dlg.append(form); document.body.append(dlg); dlg.addEventListener('close', () => dlg.remove()); dlg.showModal();
  });
  ui.confirm = (msg) => window.confirm(msg);

  // Tải CSV (BOM để Excel đọc tiếng Việt)
  ui.csv = (filename, rows) => {
    const esc = (v) => { v = v == null ? '' : String(v); return /[",\n;]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    const blob = new Blob(['﻿' + rows.map((r) => r.map(esc).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = h('a', { href: URL.createObjectURL(blob), download: filename }); document.body.append(a); a.click(); a.remove();
  };

  // Biểu đồ cột SVG đơn giản
  ui.bars = (items, { max = 100, unit = '%', color = 'var(--accent)' } = {}) => {
    const W = 520, rowH = 26, H = items.length * rowH + 4;
    const ns = 'http://www.w3.org/2000/svg'; const svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('class', 'chart');
    items.forEach((it, i) => {
      const y = i * rowH + 2, w = Math.max(2, (it.value / max) * (W - 190));
      const t = document.createElementNS(ns, 'text'); t.setAttribute('x', 0); t.setAttribute('y', y + 16); t.textContent = it.label; svg.append(t);
      const r = document.createElementNS(ns, 'rect'); r.setAttribute('x', 110); r.setAttribute('y', y + 3); r.setAttribute('width', w); r.setAttribute('height', 16); r.setAttribute('rx', 4); r.setAttribute('fill', it.color || color); svg.append(r);
      const v = document.createElementNS(ns, 'text'); v.setAttribute('x', 116 + w); v.setAttribute('y', y + 16); v.setAttribute('class', 'val'); v.textContent = it.value + unit; svg.append(v);
    });
    return svg;
  };

  // ---------------- hằng số dùng chung (khớp firmware/include/events.h) ----------------
  MR.EXPR = [[1, 'normal', '🙂', 'Bình thường'], [2, 'happy', '😄', 'Vui'], [3, 'sad', '😢', 'Buồn'], [4, 'surprised', '😲', 'Ngạc nhiên'], [5, 'focus', '🧐', 'Tập trung'],
    [12, 'love', '😍', 'Yêu thương'], [13, 'giggle', '🤭', 'Khúc khích'], [14, 'angry', '😠', 'Giận'], [15, 'cheer', '🎉', 'Cổ vũ'], [16, 'comfort', '🤗', 'Động viên'], [8, 'sleep', '😴', 'Ngủ']];
  MR.EXPR_NAME = Object.fromEntries(MR.EXPR.map(([i, n]) => [i, n]));
  MR.STATE_EXP = { BOOT: 'normal', IDLE: 'normal', ERROR: 'error', OBSTACLE: 'surprised', LOW_BATTERY: 'low_batt', UPDATING: 'updating', CONFIDING: 'comfort', LISTENING: 'listening', SPEAKING: 'speaking', MOVING: 'focus', INTERACTING: 'happy', SLEEP: 'sleep', LESSON: 'normal', PROGRAM: 'focus' };
  MR.STATE_VN = { BOOT: 'Đang khởi động', IDLE: 'Sẵn sàng', SLEEP: 'Đang ngủ', MOVING: 'Đang di chuyển', OBSTACLE: 'Gặp vật cản / mép bàn', ERROR: 'Lỗi / dừng khẩn cấp', LOW_BATTERY: 'Pin yếu', UPDATING: 'Đang cập nhật — đừng tắt', LISTENING: 'Đang nghe', SPEAKING: 'Đang nói', INTERACTING: 'Tương tác', CONFIDING: 'Đang lắng nghe tâm sự', LESSON: 'Đang học', PROGRAM: 'Chạy bài lập trình' };
  MR.MODES = ['Điều khiển từ xa', 'Tự hành', 'Theo lịch'];
  MR.MODULES = ['core', 'motion', 'safety', 'power', 'display', 'audio', 'touch', 'webui', 'storage', 'wifi', 'mqtt', 'ota', 'scheduler', 'convo'];   // thứ tự = enum ModuleId
  MR.ROLES = { admin: 'Quản trị sản phẩm', parent: 'Phụ huynh', student: 'Bé' };
  MR.DAYS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  // Tóm tắt 1 việc theo lịch cho người xem (định nghĩa lựa chọn: kid-defs.js, sinh từ bridge/src/kid_defs.json). Mỗi loại lịch của bé có bộ tham số riêng.
  MR.kidSummary = (a) => {
    const D = MR.KID_DEFS; if (!a || !D) return '';
    const ph = (t) => String(t || '').replace('{name}', 'bé').replace('{min}', '');
    if (a.type === 'alarm') return '⏰ ' + (D.tones[a.tone] || '') + (a.volume && D.volumeLabels[a.volume] ? ' · ' + D.volumeLabels[a.volume] : '') + ' · “' + ph(a.text || D.alarmPhrases[a.phrase]) + '”' + ((a.snooze || a.snoozeMin) ? ' · báo lại sau ' + (a.snooze || a.snoozeMin) + ' phút' : '');
    if (a.type === 'remind') {
      if (a.kind === 'study') return '📚 Học ' + a.minutes + ' phút';
      if (a.kind === 'water') return '💧 Mỗi ' + a.every + ' phút đến ' + a.until;
      if (a.kind === 'stretch') return (D.stretch.moves[a.move] || {}).label || '🤸 Vận động';
      if (a.kind === 'cheer') return '🌟 Khen: ' + ((D.cheer.styles[a.style] || {}).label || '');
      if (a.kind === 'bedtime') return '🌙 Chúc ngủ ngon' + (a.sleepAfter ? ' rồi robot đi ngủ' : '');
    }
    if (a.type === 'expression') return (D.expressions[a.exp] || 'Biểu cảm') + (a.greet ? ' + chào' : '');
    if (a.type === 'lesson' && a.kind) return (D.lessonKinds[a.kind] || 'Bài học') + ' · ' + a.topic + ' · mức ' + a.level;
    return '';
  };
  MR.KID_MAX = 5;

  // ---------------- đăng ký màn hình ----------------
  MR.view = (v) => MR.views.push(v);
  const can = (v) => !v.roles || v.roles.includes(MR.state.role);

  // helper cho view: đăng ký hàm huỷ tự động khi rời view / đổi robot
  let cleanups = [];
  const ctx = { api: null, state: MR.state, ui, sub: (unsub) => { if (typeof unsub === 'function') cleanups.push(unsub); return unsub; }, timer: (fn, ms) => { const t = setInterval(fn, ms); cleanups.push(() => clearInterval(t)); return t; } };
  MR.ctx = ctx;

  function leave() { cleanups.forEach((f) => { try { f(); } catch {} }); cleanups = []; }

  function nav() {
    const box = $('#nav'); box.replaceChildren();
    const groups = [[1, 'Phase 1 · Cơ bản'], [2, 'Phase 2 · Hệ thống'], [3, 'Phase 3 · Thương mại']];
    const cur = (location.hash || '#/home').slice(2);
    groups.forEach(([p, title]) => {
      const list = MR.views.filter((v) => v.phase === p && can(v));
      if (!list.length) return;
      box.append(h('div', { class: 'navgrp', text: title }));
      list.forEach((v) => box.append(h('a', { href: '#/' + v.id, class: v.id === cur ? 'active' : '', onclick: () => $('#app').classList.remove('menu') }, h('i', { text: v.icon }), h('span', { text: v.title }))));
    });
  }

  function route() {
    leave();
    let id = (location.hash || '#/home').slice(2) || 'home';
    let v = MR.views.find((x) => x.id === id && can(x));
    if (!v) { v = MR.views.find(can); id = v?.id; if (id) history.replaceState(null, '', '#/' + id); }
    nav();
    const root = $('#view'); root.replaceChildren();
    if (!v) return;
    $('#viewTitle').textContent = v.title; $('#viewPhase').replaceChildren(ui.phase(v.phase));
    root.scrollTop = 0;
    try { v.mount(root, ctx); } catch (e) { console.error(e); root.append(h('div', { class: 'card err', text: 'Lỗi hiển thị: ' + e.message })); }
  }
  MR.route = route;
  addEventListener('hashchange', route);

  // ---------------- thiết bị ----------------
  function setDevices(list) {
    MR.state.devices = list;
    const sel = $('#deviceSelect'); sel.replaceChildren(...list.map((d) => h('option', { value: d.id, text: d.name })));
    if (!list.length) return;
    const keep = list.find((d) => d.id === MR.state.devId);
    MR.state.devId = keep ? keep.id : list[0].id; sel.value = MR.state.devId;
    selectDevice(MR.state.devId, !keep);
  }
  let unDev = null;
  function selectDevice(id, rerender = true) {
    unDev?.(); MR.state.devId = id; MR.state.dev = null;
    unDev = MR.api.onDevice(id, (s) => {
      MR.state.dev = s;
      $('#onlineDot').className = 'dot ' + (s.online ? 'on' : 'off');
      (MR.devListeners || []).forEach((f) => f(s));
    });
    if (rerender) route();
  }
  MR.devListeners = [];
  // view đăng ký nhận cập nhật trạng thái robot hiện tại (tự gỡ khi rời view)
  ctx.onDevice = (fn) => { MR.devListeners.push(fn); cleanups.push(() => { MR.devListeners = MR.devListeners.filter((x) => x !== fn); }); if (MR.state.dev) fn(MR.state.dev); };
  ctx.devId = () => MR.state.devId;

  // ---------------- khởi động ----------------
  MR.boot = function () {
    const demo = !window.FIREBASE_CONFIG || !window.FIREBASE_CONFIG.apiKey;
    MR.api = demo ? MR.createDemoApi() : MR.createFirebaseApi(window.FIREBASE_CONFIG);
    ctx.api = MR.api;
    $('#demoTag').classList.toggle('hidden', !demo);
    $('#roleSwitch').classList.toggle('hidden', !demo);
    $('#demoLogin').classList.toggle('hidden', !demo);

    const saved = localStorage.getItem('mr-theme'); if (saved) document.documentElement.dataset.theme = saved;
    $('#themeBtn').onclick = () => { const t = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'; document.documentElement.dataset.theme = t; localStorage.setItem('mr-theme', t); };
    $('#menuBtn').onclick = () => $('#app').classList.toggle('menu');
    $('#logoutBtn').onclick = () => { MR.stopDriving && MR.stopDriving(false); MR.api.signOut(); };
    $('#deviceSelect').onchange = (e) => { MR.stopDriving && MR.stopDriving(false); selectDevice(e.target.value); };
    // Đăng nhập 2 tab: nhân viên (email + mật khẩu) / học sinh (mã HS + PIN 6 số, không cần email)
    const setTab = (t) => { document.querySelectorAll('#loginTabs button').forEach((b) => b.classList.toggle('active', b.dataset.t === t)); $('#formStaff').classList.toggle('hidden', t !== 'staff'); $('#formStudent').classList.toggle('hidden', t !== 'student'); $('#loginErr').textContent = ''; };
    document.querySelectorAll('#loginTabs button').forEach((b) => { b.onclick = () => setTab(b.dataset.t); });
    const login = async (id, pw, kind) => { $('#loginErr').textContent = ''; try { await MR.api.signIn(id, pw, kind); } catch { $('#loginErr').textContent = kind === 'student' ? 'Mã học sinh hoặc PIN chưa đúng — hỏi cô giáo nhé!' : 'Đăng nhập thất bại'; } };
    $('#formStaff').onsubmit = (e) => { e.preventDefault(); login($('#email').value, $('#password').value, 'staff'); };
    $('#formStudent').onsubmit = (e) => { e.preventDefault(); login($('#hsCode').value.trim(), $('#hsPin').value, 'student'); };
    document.querySelectorAll('#demoLogin button').forEach((b) => { b.onclick = () => login(b.dataset.id, b.dataset.pw, b.dataset.kind); });

    const rs = $('#roleSwitch'); rs.replaceChildren(...Object.entries(MR.ROLES).map(([k, v]) => h('option', { value: k, text: 'Xem với vai trò: ' + v })));
    const chrome = () => { const stu = MR.state.role === 'student'; document.querySelector('.devpick').classList.toggle('hidden', stu); $('#app').classList.toggle('student', stu); };
    rs.onchange = () => { MR.state.role = rs.value; MR.api.setRole?.(rs.value); chrome(); if (MR.state.role === 'student') { MR.state.devId = null; route(); } else MR.api.onDevices(setDevices); };

    MR.api.onAuth((u) => {
      MR.state.user = u;
      $('#login').classList.toggle('hidden', !!u); $('#app').classList.toggle('hidden', !u);
      if (!u) { leave(); return; }
      MR.state.role = u.role; rs.value = u.role; chrome();
      $('#userTag').textContent = (u.name || u.email) + ' · ' + (MR.ROLES[u.role] || u.role);
      if (!MR.ROLES[u.role]) ui.toast('Tài khoản chưa được cấp quyền (role).');
      if (u.role === 'student') { MR.state.devId = null; route(); } else MR.api.onDevices(setDevices);
    });
  };
})();
