import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTopic, validateCommand, validateDrive, cmpSemver, pickOffers } from '../src/topics.js';

test('parseTopic', () => {
  assert.deepEqual(parseTopic('mrobot/v1/mr-ab12/ota/progress'), { deviceId: 'mr-ab12', rest: 'ota/progress' });
  assert.equal(parseTopic('mrobot/v1/_all/ota/offer/stable'), null);
  assert.equal(parseTopic('other/x'), null);
});
test('validateCommand whitelist + params', () => {
  assert.equal(validateCommand('stop'), null);
  assert.equal(validateCommand('format_disk'), 'unknown_cmd');
  assert.equal(validateCommand('ota_channel', { channel: 'evil' }), 'bad_param');
  assert.equal(validateCommand('expression', { exp: 3 }), null);
});
test('lệnh Phase 2/3: say, auto, lesson', () => {
  assert.equal(validateCommand('say', { text: 'xin chào' }), null);
  assert.equal(validateCommand('say', { text: 'x'.repeat(121) }), 'bad_param');
  assert.equal(validateCommand('auto', { kind: 'patrol' }), null);
  assert.equal(validateCommand('auto', { kind: 'fly' }), 'bad_param');
  assert.equal(validateCommand('lesson', { topic: 'Animals', kind: 'quiz', level: 2, students: ['s1', 's2'] }), null);
  assert.equal(validateCommand('lesson', { topic: 'Animals', kind: 'hack', level: 2 }), 'bad_param');
  assert.equal(validateCommand('lesson', { topic: 'A', kind: 'quiz', level: 2, students: new Array(9).fill('s') }), 'bad_param');
});
test('validateDrive clamp', () => {
  assert.deepEqual(validateDrive({ l: 500, r: -500, ttl: 99999 }), { l: 100, r: -100, ttl: 1000 });
  assert.equal(validateDrive(null), null);
});
test('semver + pickOffers', () => {
  assert.ok(cmpSemver('0.10.0', '0.9.9') > 0);
  const best = pickOffers([
    { version: '0.2.0', channel: 'stable', status: 'active' },
    { version: '0.3.0', channel: 'stable', status: 'revoked' },
    { version: '0.3.1', channel: 'beta', status: 'active' },
    { version: '0.9.0', channel: 'stable', status: 'active', rollout: { devices: ['mr-1'] } },
  ]);
  assert.equal(best.stable.version, '0.2.0');
  assert.equal(best.beta.version, '0.3.1');
});

import { validateWho, validateSession, validateProgress } from '../src/topics.js';
test('enroll: cần studentId hợp lệ', () => {
  assert.equal(validateCommand('enroll_voice', { studentId: 's1' }), null);
  assert.equal(validateCommand('enroll_card', {}), 'bad_param');
  assert.equal(validateCommand('enroll_voice', { studentId: '../x' }), 'bad_param');
});
test('who/session: rfid tin tưởng, voice < 0.8 cần xác nhận, dữ liệu xấu bị bỏ', () => {
  assert.deepEqual(validateWho({ studentId: 's1', via: 'rfid' }), { studentId: 's1', via: 'rfid', conf: 1 });
  assert.equal(validateWho({ studentId: 's1', via: 'face' }), null);
  const base = { studentId: 's1', topic: 'Animals', kind: 'vocab', minutes: 8, words: 10, right: 7, wrong: 3 };
  assert.equal(validateSession({ ...base, via: 'rfid' }).confirmed, true);
  assert.equal(validateSession({ ...base, via: 'voice', conf: 0.93 }).confirmed, true);
  assert.equal(validateSession({ ...base, via: 'voice', conf: 0.6 }).confirmed, false);
  assert.equal(validateSession({ ...base, via: 'voice', conf: 0.9, right: 99 }), null);
  assert.equal(validateSession({ ...base, studentId: null, via: 'voice', conf: 0.9 }), null);
});
test('progress: lọc mục sai', () => {
  assert.deepEqual(validateProgress({ studentId: 's1', items: [{ word: 'cat', ok: true }, { word: 5 }] }), { studentId: 's1', items: [{ word: 'cat', ok: true }] });
  assert.equal(validateProgress({ studentId: 's1', items: [] }), null);
});
