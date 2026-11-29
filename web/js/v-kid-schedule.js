/* ⏰ LỊCH CỦA EM (vai trò bé). Mỗi loại lịch có màn cấu hình RIÊNG (không dùng một mẫu form chung):
   báo thức (chuông · câu nói · âm lượng · báo lại) · nhắc học (câu · số phút) · uống nước (lặp mỗi X phút đến giờ) · vận động (động tác) ·
   khen (kiểu khen) · đi ngủ (lời chúc · robot đi ngủ) · làm mặt vui (biểu cảm + chào) · ôn từ (chủ đề · kiểu bài · mức độ)
   + "⭐ Bố mẹ chuẩn bị": lịch mẫu của phụ huynh (bé chỉ chọn giờ/ngày).
   Bé KHÔNG nhập chữ tự do. Lựa chọn/câu mẫu: kid-defs.js (sinh từ bridge/src/kid_defs.json). Ép quyền: Firestore rules + bridge. */
(function () {
  const { h, ui } = MR;
  const DAYS_ALL = [0, 1, 2, 3, 4, 5, 6], WEEK = [1, 2, 3, 4, 5];
  const D = () => MR.KID_DEFS;
  const fill = (t, name, min) => String(t).replace('{name}', name).replace('{min}', min == null ? '' : min);
  const addMin = (t, m) => { const x = +t.slice(0, 2) * 60 + +t.slice(3) + m; return String(Math.floor(x / 60) % 24).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0'); };

  // ---- âm thanh thử (WebAudio) + đọc câu (giọng trình duyệt) ----
  let ac = null;
  function beep(tone, vol = 0.5) {
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)(); const t0 = ac.currentTime;
      const note = (f, at, dur, type = 'sine') => { const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, t0 + at); g.gain.setValueAtTime(0.0001, t0 + at); g.gain.exponentialRampToValueAtTime(vol * 0.4, t0 + at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + dur); o.connect(g).connect(ac.destination); o.start(t0 + at); o.stop(t0 + at + dur + 0.05); };
      if (tone === 'bird') [[1800, 0], [2300, 0.12], [2000, 0.24], [2600, 0.4], [2200, 0.52]].forEach(([f, at]) => note(f, at, 0.1));
      else if (tone === 'bell') [0, 0.5].forEach((at) => { note(880, at, 0.6); note(1320, at, 0.5); });
      else if (tone === 'music') [523, 659, 784, 1046].forEach((f, i) => note(f, i * 0.16, 0.25, 'triangle'));
      else [0, 0.22, 0.44].forEach((at) => note(110, at, 0.18, 'square'));
    } catch {}
  }
  const speak = (t) => { try { const u = new SpeechSynthesisUtterance(t); u.lang = 'vi-VN'; u.rate = 0.95; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch {} };

  // ---- thành phần giao diện nhỏ dùng lại ----
  const tiles = (opts, cur, onPick, cls = '') => { const box = h('div', { class: 'ktiles ' + cls }); const paint = () => box.replaceChildren(...opts.map(([v, em, lb, sub]) => h('button', { type: 'button', class: 'ktile' + (String(v) === String(cur) ? ' on' : ''), onclick: () => { cur = v; paint(); onPick(v); } }, h('span', { class: 'em', text: em }), h('b', { text: lb }), sub ? h('small', { text: sub }) : null))); paint(); return box; };
  const phrases = (map, cur, onPick, name, min) => { const box = h('div', { class: 'kphr' }); const paint = () => box.replaceChildren(...Object.entries(map).map(([k, t]) => h('button', { type: 'button', class: 'kp' + (k === cur ? ' on' : ''), onclick: () => { cur = k; paint(); onPick(k); } }, '💬 ' + fill(t, name, min)))); paint(); return box; };
  const dayChips = (days, onChange) => { const box = h('div', { class: 'kdays' }); const paint = () => box.replaceChildren(...DAYS_ALL.map((d) => h('button', { type: 'button', class: 'dchip' + (days.includes(d) ? ' on' : ''), text: MR.DAYS[d], onclick: () => { const i = days.indexOf(d); if (i >= 0) { if (days.length > 1) days.splice(i, 1); } else days.push(d); days.sort(); paint(); onChange(); } }))); paint(); return box; };
  const sec = (title, ...kids) => h('div', { class: 'ksec' }, h('div', { class: 'kt', text: title }), ...kids);
  const miniFace = (exp) => h('div', { class: 'eyes mini', dataset: { exp: MR.EXPR_NAME[exp] || 'normal' } }, h('div', { class: 'eye' }), h('div', { class: 'eye' }));

  MR.view({ id: 'myschedule', title: 'Lịch của em', icon: '⏰', phase: 3, roles: ['student'], mount(root, ctx) {
    let me = null, devId = null, rows = [], tpls = [], topics = [], unS = null, unT = null;
    const name = () => (me && ((me.prefs && me.prefs.callName) || me.nick)) || 'bạn nhỏ';
    const hero = h('div', { class: 'card khero' }), mine = h('div', { class: 'kcards' }), pick = h('div'), msg = h('div', { class: 'note warnk hidden', text: 'Bố mẹ chưa mở quyền tự đặt lịch cho em. Em nhờ bố mẹ bật trong mục Lịch trình nhé!' });
    root.append(hero, msg, h('h3', { class: 'ksh', text: '📅 Lịch của em' }), mine, h('h3', { class: 'ksh', text: '➕ Em muốn robot làm gì?' }), pick);

    const allowed = () => me && me.scheduleAllowed && rows.length < D().max;
    function paint() {
      const left = D().max - rows.length;
      hero.replaceChildren(miniFace(2), h('div', {}, h('div', { class: 'big', text: `Robot sẽ làm theo lịch của ${name()}!` }), h('div', { class: 'muted', text: left > 0 ? `Em còn ${left} chỗ trống (tối đa ${D().max} lịch) · robot làm việc ${D().from}–${D().to}` : 'Em đã dùng hết chỗ rồi. Xoá bớt một lịch để thêm cái mới nhé!' })));
      msg.classList.toggle('hidden', !me || !!me.scheduleAllowed);
      // --- lịch của em ---
      mine.replaceChildren(...(rows.length ? rows.sort((a, b) => a.time.localeCompare(b.time)).map(card) : [h('div', { class: 'kempty' }, h('span', { text: '🗓️' }), h('p', { text: 'Em chưa có lịch nào. Chọn một việc ở phía dưới nhé!' }))]));
      // --- chọn loại / lịch mẫu của bố mẹ ---
      const dis = !allowed();
      pick.replaceChildren(
        h('div', { class: 'ktypes' }, D().types.map((t) => h('button', { type: 'button', class: 'ktype', disabled: dis, style: `--c:${t.color}`, onclick: () => wizard(t.id) }, h('span', { class: 'em', text: t.emoji }), h('b', { text: t.label }), h('small', { text: t.hint })))),
        tpls.length ? h('div', {}, h('h3', { class: 'ksh', text: '⭐ Bố mẹ chuẩn bị cho em' }), h('div', { class: 'ktypes' }, tpls.map((t) => h('button', { type: 'button', class: 'ktype tpl', disabled: dis, style: '--c:#fbbf24', onclick: () => wizard('template', t) }, h('span', { class: 'em', text: '⭐' }), h('b', { text: t.name }), h('small', { text: MR.kidSummary(t.action) || (t.action.type === 'say' ? '“' + t.action.text + '”' : 'Việc bố mẹ soạn') }))))) : null);
    }
    function card(s) {
      const a = s.action || {}; const type = s.templateId ? { emoji: '⭐', label: 'Bố mẹ chuẩn bị', color: '#fbbf24' } : (D().types.find((t) => t.id === (a.type === 'alarm' ? 'alarm' : a.type === 'lesson' ? 'lesson' : a.type === 'expression' ? 'face' : a.kind)) || { emoji: '⏰', label: s.name, color: '#94a3b8' });
      const sw = h('input', { type: 'checkbox', checked: s.enabled !== false && !s.locked, disabled: !!s.locked, 'aria-label': 'Bật/tắt', onchange: () => ui.act(() => ctx.api.toggleSchedule(s.id, sw.checked)) });
      return h('div', { class: 'kcard' + (s.enabled === false ? ' off' : ''), style: `--c:${type.color}` },
        h('div', { class: 'ktime', text: s.time }),
        h('div', { class: 'kbody' }, h('div', { class: 'khead' }, h('span', { class: 'em', text: type.emoji }), h('b', { text: s.name })), h('div', { class: 'muted small', text: s.templateId ? ((a.type === 'say' && '“' + a.text + '”') || MR.kidSummary(a)) : MR.kidSummary(a) }),
          h('div', { class: 'kdays ro' }, DAYS_ALL.map((d) => h('span', { class: 'dchip' + ((s.days || []).includes(d) ? ' on' : ''), text: MR.DAYS[d] }))), s.locked ? h('div', { class: 'muted small', text: '🔒 Bố mẹ đã khoá' }) : null),
        h('div', { class: 'kact' }, sw, h('button', { class: 'btn', type: 'button', title: 'Thử nghe', text: '▶', onclick: () => tryOut(a) }), h('button', { class: 'btn', type: 'button', 'aria-label': 'Xoá', text: '🗑', onclick: () => ui.confirm('Xoá lịch này?') && ui.act(() => ctx.api.deleteSchedule(s.id), 'Đã xoá') })));
    }
    function say(a) { const d = D(); if (a.type === 'alarm') return a.text || fill(d.alarmPhrases[a.phrase] || '', name()); if (a.type === 'say') return a.text; if (a.type === 'remind') { if (a.kind === 'study') return fill(d.study.phrases[a.phrase] || '', name(), a.minutes); if (a.kind === 'water') return fill(d.water.phrase, name()); if (a.kind === 'stretch') return fill((d.stretch.moves[a.move] || {}).text || '', name()); if (a.kind === 'cheer') return fill((d.cheer.styles[a.style] || {}).text || '', name()); if (a.kind === 'bedtime') return fill(d.bedtime.wishes[a.wish] || '', name()); } if (a.type === 'expression' && a.greet) return fill(d.greet, name()); return ''; }
    function tryOut(a) { if (a.type === 'alarm' && a.tone) beep(a.tone, (D().volumes[a.volume] || 65) / 100); const t = say(a); if (t) setTimeout(() => speak(t), a.type === 'alarm' ? 1100 : 0); else ui.toast('Loại này robot chỉ đổi mặt thôi 😄'); }

    // ------------------------------------------------------------------ MỖI LOẠI MỘT MÀN CẤU HÌNH RIÊNG
    const BODIES = {
      alarm(S) {
        S.a = { type: 'alarm', tone: 'bird', phrase: 'a1', volume: 'mid', snooze: 5 }; S.days = [...WEEK]; S.time = '06:45'; const d = D();
        return [sec('🎶 Chọn tiếng chuông (bấm để nghe thử)', tiles(Object.entries(d.tones).map(([k, v]) => [k, v.split(' ')[0], v.split(' ').slice(1).join(' ')]), S.a.tone, (v) => { S.a.tone = v; beep(v, d.volumes[S.a.volume] / 100); S.upd(); })),
          sec('💬 Robot sẽ gọi em dậy bằng câu nào?', phrases(d.alarmPhrases, S.a.phrase, (k) => { S.a.phrase = k; S.upd(); speak(fill(d.alarmPhrases[k], name())); }, name())),
          sec('🔊 Âm lượng', tiles(Object.entries(d.volumeLabels).map(([k, v]) => [k, v.split(' ')[0], v.split(' ')[1]]), S.a.volume, (v) => { S.a.volume = v; beep(S.a.tone, d.volumes[v] / 100); S.upd(); }, 'row3')),
          sec('😴 Em ngủ nướng thì sao?', tiles(d.snooze.map((m) => [m, m ? '⏲️' : '🚫', m ? `Báo lại sau ${m} phút` : 'Không báo lại']), S.a.snooze, (v) => { S.a.snooze = Number(v); S.upd(); }, 'row3'))];
      },
      study(S) { S.a = { type: 'remind', kind: 'study', phrase: 'p1', minutes: 10 }; S.days = [...WEEK]; S.time = '17:00'; const d = D().study;
        return [sec('⏱️ Em muốn học bao lâu?', tiles(d.minutes.map((m) => [m, String(m), 'phút']), S.a.minutes, (v) => { S.a.minutes = Number(v); S.upd(); }, 'row3 big')),
          sec('💬 Robot rủ em thế nào?', phrases(d.phrases, S.a.phrase, (k) => { S.a.phrase = k; S.upd(); }, name(), 10))]; },
      water(S) { S.a = { type: 'remind', kind: 'water', every: 60, until: '16:00' }; S.days = [...DAYS_ALL]; S.time = '08:00'; const d = D().water;
        const until = h('input', { type: 'time', value: S.a.until, min: D().from, max: D().to, onchange: (e) => { S.a.until = e.target.value; S.upd(); } });
        return [sec('🔁 Nhắc lại mỗi…', tiles(d.every.map((m) => [m, '💧', m === 60 ? '1 giờ' : m === 90 ? '1 tiếng rưỡi' : '2 giờ']), S.a.every, (v) => { S.a.every = Number(v); S.upd(); }, 'row3')),
          sec('🏁 Nhắc đến lúc mấy giờ thì thôi?', until), h('div', { class: 'note kcount' })]; },
      stretch(S) { S.a = { type: 'remind', kind: 'stretch', move: 'reach' }; S.days = [...WEEK]; S.time = '16:00';
        return [sec('🤸 Hôm nay em tập động tác nào?', tiles(Object.entries(D().stretch.moves).map(([k, m]) => [k, m.label.split(' ')[0], m.label.split(' ').slice(1).join(' ')]), S.a.move, (v) => { S.a.move = v; S.upd(); speak(fill(D().stretch.moves[v].text, name())); }, 'big'))]; },
      cheer(S) { S.a = { type: 'remind', kind: 'cheer', style: 'effort' }; S.days = [...DAYS_ALL]; S.time = '19:30';
        return [sec('🌟 Em thích được khen thế nào?', tiles(Object.entries(D().cheer.styles).map(([k, m]) => [k, m.label.split(' ')[0], m.label.split(' ').slice(1).join(' ')]), S.a.style, (v) => { S.a.style = v; S.upd(); }, 'big')), h('div', { class: 'note', text: 'Robot sẽ khen em và cười thật tươi 😄' })]; },
      bedtime(S) { S.a = { type: 'remind', kind: 'bedtime', wish: 'w1', sleepAfter: true }; S.days = [...DAYS_ALL]; S.time = '20:30';
        const sw = h('input', { type: 'checkbox', checked: true, onchange: () => { S.a.sleepAfter = sw.checked; S.upd(); } });
        return [sec('🌙 Lời chúc ngủ ngon', phrases(D().bedtime.wishes, S.a.wish, (k) => { S.a.wish = k; S.upd(); }, name())), h('label', { class: 'switch' }, sw, h('span', { text: 'Chúc xong, robot cũng đi ngủ (tắt mặt) 😴' }))]; },
      face(S) { S.a = { type: 'expression', exp: 2, greet: true }; S.days = [...WEEK]; S.time = '07:30';
        const sw = h('input', { type: 'checkbox', checked: true, onchange: () => { S.a.greet = sw.checked; S.upd(); } });
        const box = h('div', { class: 'kfaces' }); const paint = () => box.replaceChildren(...Object.entries(D().expressions).map(([k, lb]) => h('button', { type: 'button', class: 'kface' + (+k === S.a.exp ? ' on' : ''), onclick: () => { S.a.exp = +k; paint(); S.upd(); } }, miniFace(+k), h('b', { text: lb })))); paint();
        return [sec('🎭 Robot làm mặt nào khi chào em?', box), h('label', { class: 'switch' }, sw, h('span', { text: 'Robot nói “Xin chào” nữa' }))]; },
      lesson(S) { S.a = { type: 'lesson', topic: topics[0] || '', kind: 'vocab', level: 1 }; S.days = [...WEEK]; S.time = '17:30'; const d = D();
        return [sec('📚 Chủ đề', topics.length ? tiles(topics.map((t) => [t, '📘', t.split('·')[0].trim()]), S.a.topic, (v) => { S.a.topic = v; S.upd(); }) : h('div', { class: 'muted', text: 'Bố mẹ chưa thêm chủ đề từ vựng.' })),
          sec('🎮 Kiểu học', tiles(Object.entries(d.lessonKinds).map(([k, v]) => [k, v.split(' ')[0], v.split(' ').slice(1).join(' ')]), S.a.kind, (v) => { S.a.kind = v; S.upd(); })),
          sec('⭐ Mức độ', tiles([[1, '⭐', 'Dễ'], [2, '⭐⭐', 'Vừa'], [3, '⭐⭐⭐', 'Khó']], S.a.level, (v) => { S.a.level = Number(v); S.upd(); }, 'row3'))]; },
      template(S, t) { S.a = t.action; S.days = [...(t.days && t.days.length ? t.days : DAYS_ALL)]; S.time = t.time && t.time >= D().from && t.time <= D().to ? t.time : '17:00'; S.name = t.name; S.templateId = t.id;
        return [h('div', { class: 'note', text: '⭐ Việc này do bố mẹ soạn sẵn. Em chỉ chọn giờ và ngày nhé!' }), sec('Robot sẽ làm', h('div', { class: 'kbubble', text: t.action.type === 'say' ? '💬 “' + t.action.text + '”' : (MR.kidSummary(t.action) || t.name) }))]; },
    };

    function wizard(id, tpl) {
      const type = id === 'template' ? { id, emoji: '⭐', label: tpl.name, color: '#fbbf24' } : D().types.find((t) => t.id === id);
      const S = { upd: () => refresh(), a: null, days: [], time: '17:00' }; const body = BODIES[id](S, tpl);
      const prev = h('div', { class: 'kbubble' });
      const timeIn = h('input', { type: 'time', class: 'ktimein', value: S.time, min: D().from, max: D().to, 'aria-label': 'Giờ', onchange: (e) => { S.time = e.target.value; refresh(); } });
      const days = dayChips(S.days, () => refresh());
      const play = h('button', { class: 'btn', type: 'button', text: '▶ Nghe thử', onclick: () => tryOut(S.a) });
      const saveBtn = h('button', { class: 'btn primary big', type: 'button', text: 'Lưu lịch ✔' });
      const dlg = h('dialog', { class: 'dlg kwiz', style: `--c:${type.color}` }, h('div', { class: 'dform' },
        h('div', { class: 'kwh' }, h('span', { class: 'em', text: type.emoji }), h('h3', { text: id === 'template' ? tpl.name : type.label })),
        ...body, sec(id === 'water' ? '🕗 Bắt đầu lúc' : '🕒 Lúc mấy giờ?', timeIn), sec('📆 Những ngày nào?', days),
        sec('🤖 Robot sẽ…', prev, play), h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', text: 'Thôi', onclick: () => dlg.close() }), saveBtn)));
      function refresh() {
        const t = say(S.a || {}); prev.textContent = t ? '💬 “' + t + '”' : (S.a && S.a.type === 'expression' ? '😄 Đổi mặt: ' + (D().expressions[S.a.exp] || '') : '…');
        const n = dlg.querySelector('.kcount'); if (n && S.a && S.a.kind === 'water') { const ts = []; for (let m = 0; ts.length < 12 && addMin(S.time, m) <= S.a.until && addMin(S.time, m) >= S.time; m += S.a.every) ts.push(addMin(S.time, m)); n.textContent = ts.length ? `Robot nhắc ${ts.length} lần: ${ts.join(' · ')}` : 'Giờ kết thúc phải sau giờ bắt đầu nhé'; }
      }
      saveBtn.onclick = async () => {
        if (!(S.time >= D().from && S.time <= D().to)) { ui.toast(`Robot chỉ làm việc từ ${D().from} đến ${D().to} nhé`); return; }
        if (id === 'water' && !(S.a.until >= S.time && S.a.until <= D().to)) { ui.toast('Giờ kết thúc phải sau giờ bắt đầu nhé'); return; }
        if (id === 'lesson' && !S.a.topic) { ui.toast('Chọn chủ đề nhé'); return; }
        const nm = id === 'template' ? S.name : type.label; const doc = { deviceId: devId, name: nm, time: S.time, days: [...S.days], action: S.a, enabled: true, ...(S.templateId ? { templateId: S.templateId } : {}) };
        saveBtn.disabled = true; try { await ctx.api.saveSchedule(doc); ui.toast('Đã đặt lịch cho robot 🎉'); dlg.close(); } catch (e) { ui.toast(e.message || 'Chưa lưu được'); saveBtn.disabled = false; }
      };
      dlg.addEventListener('close', () => dlg.remove()); document.body.append(dlg); refresh(); dlg.showModal();
    }

    ctx.sub(ctx.api.onMe((m) => { me = m; paint(); })); ctx.sub(ctx.api.onVocab((l) => { topics = l.map((x) => x.topic); }));
    ctx.sub(() => { unS && unS(); unT && unT(); });
    ctx.sub(ctx.api.onDevices((l) => { const d = l[0]; if (!d || d.id === devId) return; devId = d.id; unS && unS(); unT && unT(); unS = ctx.api.onSchedules(devId, (r) => { rows = r.filter((x) => x.createdBy === 'student'); paint(); }); unT = ctx.api.onKidTemplates(devId, (r) => { tpls = r; paint(); }); }));
    paint();
  } });
})();
