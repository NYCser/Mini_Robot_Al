// ============================================================================
//  Gia sư AI: đọc câu hỏi của học sinh trong Firestore  tutor_chats/<studentId>/messages (who:'child')
//  → kiểm tra an toàn → (nếu ổn) gọi Claude → ghi câu trả lời who:'tutor'. Nguy hiểm → trả lời cố định + tạo alert.
//  Chạy chung process với bridge (startTutor(db)); tắt nếu không có ANTHROPIC_API_KEY.
// ============================================================================
import Anthropic from '@anthropic-ai/sdk';
import admin from 'firebase-admin';
import { classify, cleanInput, systemPrompt, toMessages, parseReply, makeLimiter, SAFE_REPLY } from './tutor_core.js';

const MODEL = process.env.TUTOR_MODEL || 'claude-haiku-5-5';
const log = (...a) => console.log(new Date().toISOString(), '[tutor]', ...a);

export function startTutor(fs) {
  if (!process.env.ANTHROPIC_API_KEY) { log('ANTHROPIC_API_KEY chưa đặt → gia sư AI TẮT (web vẫn ghi câu hỏi, chưa ai trả lời)'); return () => {}; }
  const ai = new Anthropic();
  const allow = makeLimiter(Number(process.env.TUTOR_RATE || 20));
  const FV = admin.firestore.FieldValue;
  const vocabCache = new Map();   // theo nhà (hid)

  async function vocab(hid) {
    const c = vocabCache.get(hid); if (c && Date.now() - c.at < 300000) return c;
    const qs = await fs.collection('vocab_sets').where('hid', '==', hid).get();
    const v = { at: Date.now(), topics: qs.docs.map((d) => d.data().topic).filter(Boolean), words: qs.docs.flatMap((d) => d.data().words || []).map((w) => ({ en: w.en, vi: w.vi })) };
    vocabCache.set(hid, v); return v;
  }
  const reply = (sid, text) => fs.collection(`tutor_chats/${sid}/messages`).add({ who: 'tutor', text, at: FV.serverTimestamp(), model: MODEL });

  async function alert(sid, student, level, topic, text) {
    // Không chép nguyên văn dài của trẻ: chỉ tóm tắt ngắn
    await fs.collection('alerts').add({ studentId: sid, level, topic, summary: 'Em nhắn với gia sư AI: "' + text.slice(0, 80) + '"', at: FV.serverTimestamp(), status: 'new', note: '', source: 'tutor', hid: student.hid });
    log('ALERT', level, sid);
  }

  async function handle(ref) {
    // Nhận việc bằng transaction để không trả lời 2 lần (nhiều bridge / khởi động lại)
    const claimed = await fs.runTransaction(async (tx) => { const s = await tx.get(ref); if (!s.exists || s.data().handled) return null; tx.update(ref, { handled: true }); return s.data(); });
    if (!claimed) return;
    const sid = ref.parent.parent.id; const text = cleanInput(claimed.text);
    const stSnap = await fs.doc('students/' + sid).get(); const st = stSnap.exists ? stSnap.data() : {};
    if (!st.hid || !st.consent) { log('bỏ qua: chưa có đồng ý', sid); return; }
    const lvl = classify(text);
    if (lvl) { await alert(sid, st, lvl, 'an toàn', text); await reply(sid, SAFE_REPLY[lvl]); return; }   // an toàn trước: không phụ thuộc mô hình
    if (!allow(sid)) { await reply(sid, 'Em hỏi nhiều quá rồi, mình nghỉ một chút rồi học tiếp nhé! 😊'); return; }
    try {
      const hs = await fs.collection(`tutor_chats/${sid}/messages`).orderBy('at', 'desc').limit(8).get();
      const hist = hs.docs.map((d) => d.data()).filter((m) => m.at).reverse();
      if (!hist.some((m) => m.who === 'child' && m.text === claimed.text)) hist.push({ who: 'child', text });   // phòng độ trễ đọc
      const msgs = toMessages(hist);
      const pr = await fs.collection('vocab_progress').where('studentId', '==', sid).get();
      const weak = pr.docs.map((d) => d.data()).filter((p) => p.wrong > p.right).map((p) => p.word);
      const v = await vocab(st.hid);
      const res = await ai.messages.create({ model: MODEL, max_tokens: 300, system: systemPrompt({ nick: (st.prefs && st.prefs.callName) || st.nick, topics: v.topics, vocab: v.words, weak }), messages: msgs });
      const out = parseReply(res.content.filter((b) => b.type === 'text').map((b) => b.text).join(''));
      if (out.alert) await alert(sid, st, out.alert.level, out.alert.topic, text);
      await reply(sid, out.text);
    } catch (e) {
      log('lỗi AI', e.status || '', e.message);
      await reply(sid, 'Mình đang hơi bận một chút. Em thử hỏi lại sau nhé! 🙏');
    }
  }

  const since = Date.now() - 10 * 60000;   // chỉ xử lý câu hỏi trong 10 phút gần đây (tránh trả lời tồn đọng cũ)
  const un = fs.collectionGroup('messages').where('who', '==', 'child').onSnapshot((qs) => qs.docChanges().forEach((c) => {
    if (c.type !== 'added') return; const d = c.doc.data();
    if (d.handled || !d.at || d.at.toMillis() < since) return;
    handle(c.doc.ref).catch((e) => log('handle lỗi', e.message));
  }), (e) => log('listener lỗi (đã tạo index chưa?)', e.message));
  log('bật, model', MODEL);
  return un;
}
