import test from 'node:test';
import assert from 'node:assert/strict';
import { classify, cleanInput, toMessages, parseReply, makeLimiter, systemPrompt, SAFE_REPLY } from '../src/tutor_core.js';

test('classify: nguy hiểm → red/yellow, bình thường → null', () => {
  assert.equal(classify('em bị bố đánh'), 'red'); assert.equal(classify('em muốn chết'), 'red');
  assert.equal(classify('em bị bắt nạt'), 'yellow'); assert.equal(classify('cat là gì?'), null);
  assert.ok(SAFE_REPLY.red.includes('người lớn'));
});
test('cleanInput: bỏ ký tự điều khiển, cắt 200', () => { assert.equal(cleanInput('a\u0000b\n\nc'), 'a b c'); assert.equal(cleanInput('x'.repeat(500)).length, 200); });
test('toMessages: xen kẽ, bắt đầu bằng user', () => {
  const m = toMessages([{ who: 'tutor', text: 'chào' }, { who: 'child', text: 'a' }, { who: 'child', text: 'b' }]);
  assert.deepEqual(m, [{ role: 'user', content: 'a\nb' }]);
});
test('parseReply: tách alert, chặn URL, cắt dài', () => {
  const r = parseReply('<alert level="red" topic="gia đình"/> Em nói với cô nhé'); assert.deepEqual(r.alert, { level: 'red', topic: 'gia đình' }); assert.equal(r.text, 'Em nói với cô nhé');
  assert.ok(!parseReply('xem http://x.com nhé').text.includes('http'));
  assert.ok(parseReply('a '.repeat(500)).text.length <= 401);
  assert.equal(parseReply('Hay lắm!').alert, null);
});
test('limiter', () => { let t = 0; const ok = makeLimiter(2, 1000, () => t); assert.ok(ok('s1')); assert.ok(ok('s1')); assert.ok(!ok('s1')); assert.ok(ok('s2')); t = 2000; assert.ok(ok('s1')); });
test('systemPrompt chứa quy tắc an toàn và từ vựng', () => { const p = systemPrompt({ nick: 'Bông', vocab: [{ en: 'cat', vi: 'con mèo' }], weak: ['dog'] }); assert.ok(p.includes('cat=con mèo') && p.includes('dog') && p.includes('<alert')); });
