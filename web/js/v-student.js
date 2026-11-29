/* Giao diện HỌC SINH (role 'student'): chữ to, nhiều tương tác, thấy kết quả học và biết cần cố gắng gì.
   Có: Góc của em · Học từ · Làm bài · Gia sư AI · Chơi với robot · Cài đặt của em.
   KHÔNG có: lái robot, cảnh báo, quản lý lớp, dữ liệu bạn khác (Firestore rules ép bằng studentId trong token). */
(function () {
  const { h, ui } = MR;
  const ONLY = ['student'];
  const DAY = 86400000;
  const speak = (t) => { try { const u = new SpeechSynthesisUtterance(t); u.lang = 'en-US'; u.rate = 0.85; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch {} };
  const dayKey = (t) => new Date(t).toDateString();
  const shuffle = (a) => a.map((x) => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map((x) => x[1]);

  // dữ liệu dùng chung: nạp một lần cho mỗi màn
  function load(ctx, on) {
    const d = { me: null, pr: [], se: [], vocab: [] };
    const fire = () => on(d);
    ctx.sub(ctx.api.onMe((m) => { d.me = m; fire(); }));
    ctx.sub(ctx.api.onProgress((l) => { d.pr = l; fire(); }));
    ctx.sub(ctx.api.onSessions((l) => { d.se = l; fire(); }));
    ctx.sub(ctx.api.onVocab((l) => { d.vocab = l; fire(); }));
    return d;
  }
  const topicOf = (vocab, w) => (vocab.find((v) => v.words.some((x) => x.en === w)) || {}).topic || '';
  function stats(d) {
    const pr = d.pr, se = d.se;
    const learned = pr.filter((p) => p.right > 0).length, right = pr.reduce((a, p) => a + p.right, 0), wrong = pr.reduce((a, p) => a + p.wrong, 0);
    const acc = right + wrong ? Math.round((100 * right) / (right + wrong)) : 0;
    const days = new Set(se.map((q) => dayKey(q.start))); let streak = 0;
    for (let i = 0; i < 60; i++) { if (days.has(dayKey(Date.now() - i * DAY))) streak++; else if (i > 0) break; }
    const todayWords = se.filter((q) => dayKey(q.start) === dayKey(Date.now())).reduce((a, q) => a + q.words, 0);
    const hard = pr.filter((p) => p.wrong > p.right).sort((a, b) => b.wrong - a.wrong);
    const due = pr.filter((p) => p.next <= Date.now() && p.right + p.wrong > 0);
    const byTopic = {}; pr.forEach((p) => { const t = topicOf(d.vocab, p.word); if (!t) return; (byTopic[t] ||= { r: 0, w: 0 }); byTopic[t].r += p.right; byTopic[t].w += p.wrong; });
    const topics = Object.entries(byTopic).map(([t, v]) => ({ t, acc: Math.round((100 * v.r) / Math.max(1, v.r + v.w)) })).sort((a, b) => a.acc - b.acc);
    const week = [...Array(7)].map((_, i) => { const t = Date.now() - (6 - i) * DAY; return { label: MR.DAYS[new Date(t).getDay()], value: se.filter((q) => dayKey(q.start) === dayKey(t)).reduce((a, q) => a + q.minutes, 0) }; });
    const quizzes = se.filter((q) => q.kind === 'quiz').length;
    return { learned, right, wrong, acc, streak, todayWords, hard, due, topics, week, quizzes };
  }

  // ------------------------------------------------------------ Góc của em
  MR.view({ id: 'mycorner', title: 'Góc của em', icon: '🌟', phase: 3, roles: ONLY, mount(root, ctx) {
    const box = h('div', { class: 'stack' }); root.append(box);
    load(ctx, (d) => {
      if (!d.me) { box.replaceChildren(ui.empty('Đang tìm hồ sơ của em…')); return; }
      const x = stats(d), goal = (d.me.prefs && d.me.prefs.dailyGoal) || 10, av = (d.me.prefs && d.me.prefs.avatar) || '🧒';
      const stars = Math.min(5, Math.floor(x.learned / 4));
      const badges = [[x.learned >= 5, '📘 Học 5 từ'], [x.learned >= 10, '🧠 Nhà thông thái nhỏ'], [x.streak >= 3, '🔥 Chăm chỉ 3 ngày'], [x.acc >= 80 && x.right + x.wrong >= 10, '🎯 Trả lời siêu đúng'], [x.quizzes >= 3, '📝 Làm 3 bài']];
      const tips = [];
      if (x.todayWords < goal) tips.push(['🎯', `Hôm nay em mới học ${x.todayWords}/${goal} từ. Làm thêm một bài để đạt mục tiêu!`, 'myquiz', 'Làm bài']);
      if (x.hard.length) tips.push(['🔁', 'Em hay nhầm: ' + x.hard.slice(0, 4).map((p) => p.word).join(', ') + '. Luyện lại những từ này nhé.', 'myquiz', 'Luyện từ khó']);
      if (x.due.length) tips.push(['⏰', `Có ${x.due.length} từ đến lúc ôn lại để nhớ lâu hơn.`, 'myvocab', 'Ôn từ']);
      if (x.topics[0] && x.topics[0].acc < 70) tips.push(['📚', `Chủ đề "${x.topics[0].t}" em mới đúng ${x.topics[0].acc}%. Em thử học lại chủ đề này.`, 'myvocab', 'Học chủ đề']);
      if (!tips.length) tips.push(['🌈', 'Em đang làm rất tốt! Thử hỏi Gia sư AI một điều mới nhé.', 'mytutor', 'Hỏi gia sư']);
      box.replaceChildren(
        h('div', { class: 'card hero' }, h('div', { class: 'big', text: av + ' Chào ' + d.me.nick + '!' }), h('div', { class: 'stars', text: '⭐'.repeat(stars) + '☆'.repeat(5 - stars) }),
          h('p', { class: 'muted', text: stars >= 5 ? 'Em giỏi quá, đủ 5 sao rồi!' : 'Học thêm ' + (4 - (x.learned % 4)) + ' từ nữa để được thêm 1 sao.' })),
        h('div', { class: 'grid4' }, ui.stat('Từ em đã học', x.learned, '', 'good'), ui.stat('Em trả lời đúng', x.acc + '%', x.right + ' đúng · ' + x.wrong + ' sai', x.acc >= 70 ? 'good' : 'warnk'), ui.stat('Ngày học liên tiếp', x.streak + ' 🔥'), ui.stat('Từ cần ôn', x.due.length, '', x.due.length ? 'warnk' : 'good')),
        ui.card('Mục tiêu hôm nay', h('div', { class: 'prog' }, h('i', { style: 'width:' + Math.min(100, (100 * x.todayWords) / goal) + '%' }), h('b', { text: x.todayWords + ' / ' + goal + ' từ' }))),
        ui.card('Em cần cố gắng gì?', h('div', { class: 'tips' }, tips.map(([ic, tx, to, lb]) => h('div', { class: 'tip' }, h('span', { class: 'ic', text: ic }), h('span', { class: 'tx', text: tx }), h('a', { class: 'btn', href: '#/' + to, text: lb }))))),
        h('div', { class: 'grid2' },
          ui.card('Phút học 7 ngày qua', ui.bars(x.week, { max: Math.max(10, ...x.week.map((w) => w.value)), unit: ' phút' })),
          ui.card('Kết quả theo chủ đề', x.topics.length ? ui.bars(x.topics.map((t) => ({ label: t.t.split('·')[0].trim(), value: t.acc, color: t.acc >= 70 ? 'var(--ok)' : 'var(--warn)' }))) : ui.empty('Chưa có kết quả. Làm một bài nhé!'))),
        ui.card('Huy hiệu của em', h('div', { class: 'sp' }, badges.map(([on, t]) => h('span', { class: 'badge-s' + (on ? ' on' : ''), text: (on ? '' : '🔒 ') + t })))),
        ui.card('Các từ em hay nhầm', x.hard.length ? h('div', { class: 'sp' }, x.hard.slice(0, 10).map((p) => h('button', { class: 'btn', type: 'button', onclick: () => speak(p.word), text: '🔊 ' + p.word + ' (' + p.wrong + ' lần sai)' }))) : ui.empty('Chưa có từ nào khó — giỏi lắm!')));
    });
  } });

  // ------------------------------------------------------------ Học từ vựng
  MR.view({ id: 'myvocab', title: 'Học từ vựng', icon: '🃏', phase: 3, roles: ONLY, mount(root, ctx) {
    const sel = h('select', { 'aria-label': 'Chủ đề' }), deck = h('div', { class: 'deck' }); let sets = [];
    root.append(ui.card('', h('div', { class: 'sp' }, h('span', { text: 'Chủ đề:' }), sel), h('p', { class: 'muted small', text: 'Bấm thẻ để xem nghĩa. Bấm 🔊 để nghe đọc.' })), deck);
    sel.onchange = paint;
    ctx.sub(ctx.api.onVocab((l) => { sets = l; const keep = sel.value; sel.replaceChildren(...l.map((s) => h('option', { value: s.id, text: s.topic }))); if (keep) sel.value = keep; paint(); }));
    function paint() {
      const s = sets.find((x) => x.id === sel.value); if (!s) { deck.replaceChildren(ui.empty('Chưa có bộ từ.')); return; }
      deck.replaceChildren(...s.words.map((w) => {
        const vi = h('span', { class: 'vi hidden', text: w.vi });
        const c = h('div', { class: 'flash', role: 'button', tabindex: 0, 'aria-label': w.en }, h('span', { class: 'em', text: w.emoji || '❓' }), h('b', { text: w.en }), vi,
          h('button', { class: 'spk', type: 'button', 'aria-label': 'Nghe', text: '🔊', onclick: (e) => { e.stopPropagation(); speak(w.en); } }));
        c.onclick = () => { vi.classList.toggle('hidden'); speak(w.en); };
        c.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); c.onclick(); } };
        return c;
      }));
    }
  } });

  // ------------------------------------------------------------ Làm bài (quiz)
  MR.view({ id: 'myquiz', title: 'Làm bài', icon: '📝', phase: 3, roles: ONLY, mount(root, ctx) {
    const box = h('div'); root.append(box); let d = { me: null, pr: [], se: [], vocab: [] }, running = false;
    load(ctx, (dd) => { d = dd; if (!running) menu(); });
    function menu() {
      const hard = d.pr.filter((p) => p.wrong > p.right).length;
      box.replaceChildren(ui.card('Em muốn làm bài nào?', h('div', { class: 'deck' },
        ...d.vocab.map((v) => h('button', { class: 'flash', type: 'button', onclick: () => start(v.topic, v.words) }, h('span', { class: 'em', text: v.words[0] ? v.words[0].emoji : '📘' }), h('b', { text: v.topic.split('·')[0] }), h('span', { class: 'muted small', text: v.words.length + ' từ' }))),
        hard ? h('button', { class: 'flash', type: 'button', onclick: () => start('Từ khó', d.vocab.flatMap((v) => v.words).filter((w) => d.pr.some((p) => p.word === w.en && p.wrong > p.right))) }, h('span', { class: 'em', text: '🔁' }), h('b', { text: 'Luyện từ khó' }), h('span', { class: 'muted small', text: hard + ' từ' })) : null)));
    }
    function start(topic, words) {
      running = true; const all = d.vocab.flatMap((v) => v.words); const qs = shuffle(words).slice(0, 6).map((w, i) => {
        const en2vi = i % 2 === 0; const others = shuffle(all.filter((x) => x.en !== w.en)).slice(0, 2);
        const opts = shuffle([w, ...others]);
        return { w, en2vi, opts, prompt: en2vi ? w.en : (w.emoji || '') + ' ' + w.vi, show: (o) => (en2vi ? (o.emoji || '') + ' ' + o.vi : o.en) };
      });
      let i = 0; const answers = [];
      const next = () => {
        if (i >= qs.length) return finish();
        const q = qs[i]; const fb = h('div', { class: 'fb' });
        box.replaceChildren(ui.card(`Câu ${i + 1}/${qs.length}`, h('div', { class: 'prog' }, h('i', { style: 'width:' + (100 * i / qs.length) + '%' }), h('b', { text: '' })),
          h('div', { class: 'qprompt' }, h('span', { text: q.en2vi ? 'Từ này nghĩa là gì?' : 'Từ tiếng Anh là gì?' }), h('b', { text: q.prompt }), q.en2vi ? h('button', { class: 'btn', type: 'button', text: '🔊 Nghe', onclick: () => speak(q.w.en) }) : null),
          h('div', { class: 'opts' }, q.opts.map((o) => h('button', { class: 'btn opt', type: 'button', text: q.show(o), onclick: (e) => {
            const ok = o.en === q.w.en; answers.push({ word: q.w.en, ok });
            box.querySelectorAll('.opt').forEach((b) => { b.disabled = true; }); e.currentTarget.classList.add(ok ? 'right' : 'wrong');
            fb.textContent = ok ? '🎉 Đúng rồi!' : `Chưa đúng. Đáp án: ${q.w.en} = ${q.w.vi}`; speak(q.w.en); i++;
            fb.append(h('button', { class: 'btn primary', type: 'button', text: i >= qs.length ? 'Xem kết quả' : 'Câu tiếp', onclick: next }));
          } }))), fb));
      };
      async function finish() {
        const right = answers.filter((a) => a.ok).length; const wrong = answers.filter((a) => !a.ok).map((a) => a.word);
        await ui.act(() => ctx.api.recordQuiz({ topic, answers }));
        const pct = Math.round((100 * right) / answers.length);
        box.replaceChildren(h('div', { class: 'card hero' }, h('div', { class: 'stars', text: pct >= 80 ? '🏆' : pct >= 50 ? '👍' : '💪' }), h('div', { class: 'big', text: `${right}/${answers.length} câu đúng (${pct}%)` }),
          h('p', { class: 'muted', text: pct >= 80 ? 'Giỏi quá!' : pct >= 50 ? 'Khá lắm, cố thêm chút nữa nhé.' : 'Không sao, luyện lại là nhớ thôi!' }),
          wrong.length ? h('div', { class: 'sp' }, [h('span', { text: 'Em cần ôn:' }), ...wrong.map((w) => h('button', { class: 'btn', type: 'button', text: '🔊 ' + w, onclick: () => speak(w) }))]) : null,
          h('div', { class: 'sp' }, h('button', { class: 'btn primary', type: 'button', text: 'Làm bài khác', onclick: () => { running = false; menu(); } }), h('a', { class: 'btn', href: '#/mycorner', text: 'Xem kết quả của em' }))));
      }
      next();
    }
  } });

  // ------------------------------------------------------------ Gia sư AI
  MR.view({ id: 'mytutor', title: 'Gia sư AI', icon: '🤖', phase: 3, roles: ONLY, mount(root, ctx) {
    const chat = h('div', { class: 'chat tall' }), inp = h('input', { placeholder: 'Hỏi gia sư… ví dụ: cat là gì?', maxLength: 200, 'aria-label': 'Câu hỏi' });
    const send = async (txt) => { txt = (txt || inp.value).trim(); if (!txt) return; inp.value = ''; await ui.act(() => ctx.api.tutorAsk(txt)); };
    const quick = ['cat là gì?', 'Em nên ôn gì?', 'con chó tiếng Anh là gì?', 'Em thấy khó quá'];
    root.append(ui.card('Gia sư của em', h('p', { class: 'muted small', text: 'Hỏi nghĩa của từ, xin gợi ý ôn bài, hoặc nói điều em đang lo. Nếu em gặp chuyện không an toàn, gia sư sẽ nhờ cô giáo giúp em.' }), chat,
      h('div', { class: 'sp' }, quick.map((q) => h('button', { class: 'btn', type: 'button', text: q, onclick: () => send(q) }))),
      h('form', { class: 'chatform', onsubmit: (e) => { e.preventDefault(); send(); } }, inp, h('button', { class: 'btn primary', type: 'submit', text: 'Gửi' }))));
    ctx.sub(ctx.api.onTutor((l) => {
      chat.replaceChildren(...(l.length ? l : [{ who: 'tutor', text: 'Chào em! Mình là gia sư của em. Em muốn học gì hôm nay? 😊' }]).map((m) => h('div', { class: 'bubble' + (m.who === 'child' ? ' child' : '') }, m.text, m.who === 'tutor' ? h('button', { class: 'spk inl', type: 'button', 'aria-label': 'Nghe', text: '🔊', onclick: () => speak(m.text.replace(/[^\x20-\x7E]/g, ' ')) }) : null)));
      chat.scrollTop = chat.scrollHeight;
    }));
  } });

  // ------------------------------------------------------------ Chơi với robot
  const KID_EXPR = [[2, '😄', 'Vui'], [7, '🗣️', 'Nói chuyện'], [5, '🧐', 'Tập trung'], [4, '😲', 'Ngạc nhiên'], [8, '😴', 'Buồn ngủ'], [3, '😢', 'Buồn']];
  MR.view({ id: 'myrobot', title: 'Chơi với robot', icon: '🎮', phase: 3, roles: ONLY, mount(root, ctx) {
    let devs = [], me = null, devId = null, unDev = null; const eyes = h('div', { class: 'eyes', dataset: { exp: 'normal' } }, h('div', { class: 'eye' }), h('div', { class: 'eye' })); const chip = h('div', { class: 'statechip', text: '—' }), info = h('div', { class: 'muted' });
    root.append(h('div', { class: 'grid2' }, h('div', { class: 'card face' }, eyes, chip, info),
      ui.card('Bảo robot làm biểu cảm nào?', h('p', { class: 'muted small', text: 'Robot sẽ đổi mặt theo lệnh của em. (Em không điều khiển được bánh xe — để an toàn.)' }),
        h('div', { class: 'chips' }, KID_EXPR.map(([id, ic, tx]) => h('button', { class: 'btn', type: 'button', onclick: () => cmd('expression', { exp: id }) }, h('b', { text: ic }), h('span', { text: tx })))),
        h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', text: '👋 Chào robot dậy!', onclick: () => cmd('wake') })))));
    function cmd(type, p) { if (!devId) { ui.toast('Chưa tìm thấy robot của lớp em'); return; } ui.act(() => ctx.api.command(devId, type, p || {}), 'Đã gửi cho robot!'); }
    function pick() {
      if (!devs.length) { info.textContent = 'Chưa có robot nào.'; return; }
      const d = devs.find((x) => me && x.class === me.class) || devs[0]; if (d.id === devId) return; devId = d.id; unDev && unDev();
      info.textContent = d.name; unDev = ctx.api.onDevice(devId, (s) => { eyes.dataset.exp = (s.state === 'IDLE' && s.expression && MR.EXPR_NAME[s.expression]) ? MR.EXPR_NAME[s.expression] : (MR.STATE_EXP[s.state] || 'normal'); chip.textContent = s.online ? s.state : 'OFFLINE'; chip.className = 'statechip ' + (s.online ? s.state : ''); });
    }
    ctx.sub(() => unDev && unDev());
    ctx.sub(ctx.api.onMe((m) => { me = m; pick(); })); ctx.sub(ctx.api.onDevices((l) => { devs = l; pick(); }));
  } });

  // ------------------------------------------------------------ Cài đặt của em
  MR.view({ id: 'mysettings', title: 'Cài đặt của em', icon: '⚙️', phase: 3, roles: ONLY, mount(root, ctx) {
    const box = h('div'); root.append(box);
    ctx.sub(ctx.api.onMe((m) => {
      if (!m) return; const p = m.prefs || {}; const save = (patch) => ui.act(() => ctx.api.saveMyPrefs({ ...p, ...patch }), 'Đã lưu ✔');
      const choice = (key, opts, cur) => h('div', { class: 'seg' }, opts.map(([v, t]) => h('button', { type: 'button', class: String(cur) === String(v) ? 'active' : '', text: t, onclick: () => save({ [key]: v }) })));
      document.documentElement.style.fontSize = p.bigText ? '112%' : '';
      box.replaceChildren(
        ui.card('Hình đại diện', choice('avatar', ['🧒', '👧', '🦊', '🐼', '🦁', '🐸'].map((a) => [a, a]), p.avatar || '🧒')),
        ui.card('Mục tiêu học mỗi ngày', choice('dailyGoal', [[5, '5 từ'], [10, '10 từ'], [15, '15 từ']], p.dailyGoal || 10)),
        ui.card('Chữ', choice('bigText', [[false, 'Vừa'], [true, 'To']], !!p.bigText)),
        ui.card('Tên em muốn robot gọi', h('form', { class: 'chatform', onsubmit: (e) => { e.preventDefault(); save({ callName: e.target.n.value.trim().slice(0, 20) }); } }, h('input', { name: 'n', maxLength: 20, value: p.callName || m.nick, 'aria-label': 'Tên' }), h('button', { class: 'btn primary', type: 'submit', text: 'Lưu' }))),
        ui.card('Giao diện', h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', text: '◐ Đổi sáng / tối', onclick: () => document.querySelector('#themeBtn').click() }))),
        h('p', { class: 'muted small', text: 'Mã học sinh: ' + m.code + ' · Lớp ' + m.class + '. Đổi PIN: nhờ cô giáo.' }));
    }));
  } });
})();
