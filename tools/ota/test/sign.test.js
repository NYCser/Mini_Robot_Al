import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { signFirmware, verifyFirmware, sha256Hex } from '../lib.mjs';

const priv = fs.readFileSync(new URL('../keys/dev_private.pem', import.meta.url), 'utf8');
const pub  = fs.readFileSync(new URL('../keys/dev_public.pem', import.meta.url), 'utf8');
const img = Buffer.concat([Buffer.from([0xE9]), Buffer.alloc(4096, 7)]);

test('ký/kiểm khớp, sửa 1 byte thì sai', () => {
  const sig = signFirmware(img, priv);
  assert.ok(verifyFirmware(img, sig, pub));
  const bad = Buffer.from(img); bad[100] ^= 1;
  assert.ok(!verifyFirmware(bad, sig, pub));
});
test('openssl (tương đương mbedtls) cũng xác nhận chữ ký của Node', () => {
  const dir = fs.mkdtempSync('/tmp/otasig-'); const f = dir + '/fw.bin', s = dir + '/fw.sig';
  fs.writeFileSync(f, img); fs.writeFileSync(s, Buffer.from(signFirmware(img, priv), 'base64'));
  const out = execFileSync('openssl', ['dgst', '-sha256', '-verify', new URL('../keys/dev_public.pem', import.meta.url).pathname, '-signature', s, f]).toString();
  assert.match(out, /Verified OK/);
  assert.equal(sha256Hex(img).length, 64);
});
