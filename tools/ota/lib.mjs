import crypto from 'node:crypto';
import fs from 'node:fs';

export const sha256Hex = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

/** Ký ECDSA P-256 trên SHA-256(file). Trả DER base64 — đúng thứ mbedtls_pk_verify trên robot cần. */
export function signFirmware(buf, privateKeyPem) {
  return crypto.createSign('SHA256').update(buf).sign(privateKeyPem).toString('base64');
}
export function verifyFirmware(buf, sigB64, publicKeyPem) {
  return crypto.createVerify('SHA256').update(buf).verify(publicKeyPem, Buffer.from(sigB64, 'base64'));
}
export const readSemver = (s) => { if (!/^\d+\.\d+\.\d+$/.test(s)) throw new Error('version phải dạng a.b.c'); return s; };
export const fileExists = (p) => fs.existsSync(p);
