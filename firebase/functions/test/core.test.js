import test from 'node:test';
import assert from 'node:assert/strict';
import { genPin, emailFor, validCode, assertParent, assertStudent, assertOwnership, claimsFor, MIN_RESET_MS } from '../src/core.js';

const code = (f) => { try { f(); return null; } catch (e) { return e.code; } };

test('genPin: 6 số, bỏ PIN dễ đoán', () => {
  assert.match(genPin(), /^\d{6}$/);
  const seq = [123456, 0, 777777, 482913]; let i = 0; assert.equal(genPin(() => seq[i++]), '482913');
  const set = new Set(Array.from({ length: 200 }, () => genPin())); assert.ok(set.size > 150);
});
test('emailFor/validCode', () => {
  assert.equal(emailFor(' HS001 '), 'hs001@hs.mini-robot.local');
  assert.ok(validCode('HS001')); assert.ok(!validCode('a b')); assert.ok(!validCode('../x')); assert.ok(!validCode('ab'));
});
test('assertParent: chỉ parent có hid', () => {
  assert.deepEqual(assertParent({ uid: 'u', token: { role: 'parent', hid: 'h1' } }), { uid: 'u', hid: 'h1' });
  for (const a of [null, { uid: 'u', token: { role: 'student', hid: 'h1' } }, { uid: 'u', token: { role: 'admin' } }, { uid: 'u', token: { role: 'parent' } }, { uid: 'u', token: { role: 'teacher', hid: 'h1' } }])
    assert.ok(code(() => assertParent(a)));
  assert.equal(code(() => assertParent(null)), 'unauthenticated');
});
test('assertStudent: cùng nhà, có đồng ý, mã hợp lệ, chống đặt lại dồn dập', () => {
  const ok = { hid: 'h1', consent: true, code: 'HS001' }; const now = 1_000_000;
  assert.equal(assertStudent(ok, 'h1', now), 'hs001');
  assert.equal(code(() => assertStudent(ok, 'h2', now)), 'permission-denied');          // nhà khác
  assert.equal(code(() => assertStudent(null, 'h1', now)), 'not-found');
  assert.equal(code(() => assertStudent({ ...ok, consent: false }, 'h1', now)), 'failed-precondition');
  assert.equal(code(() => assertStudent({ ...ok, code: 'x y' }, 'h1', now)), 'failed-precondition');
  assert.equal(code(() => assertStudent({ ...ok, pinResetAt: now - 1000 }, 'h1', now)), 'resource-exhausted');
  assert.equal(assertStudent({ ...ok, pinResetAt: now - MIN_RESET_MS - 1 }, 'h1', now), 'hs001');
});
test('assertOwnership: không chiếm tài khoản của nhà/bé khác', () => {
  assert.equal(code(() => assertOwnership(null, 'h1', 's1')), null);
  assert.equal(code(() => assertOwnership({ customClaims: claimsFor('h1', 's1') }, 'h1', 's1')), null);
  assert.equal(code(() => assertOwnership({ customClaims: claimsFor('h2', 's1') }, 'h1', 's1')), 'already-exists');
  assert.equal(code(() => assertOwnership({ customClaims: claimsFor('h1', 's2') }, 'h1', 's1')), 'already-exists');
  assert.equal(code(() => assertOwnership({ customClaims: { role: 'parent', hid: 'h1' } }, 'h1', 's1')), 'already-exists');   // email trùng tài khoản người lớn
});
test('claimsFor', () => assert.deepEqual(claimsFor('h1', 's1'), { role: 'student', hid: 'h1', studentId: 's1' }));
