#!/usr/bin/env node
// Phát hành firmware: ký -> upload Firebase Storage -> ghi Firestore firmware_releases (bridge sẽ tự đẩy offer xuống robot).
//
//  node publish.mjs --bin ../../firmware/.pio/build/robot/firmware.bin --version 0.2.0 --channel beta \
//       --key keys/prod_private.pem --notes "Sửa lỗi OLED" [--devices mr-ab12,mr-cd34] [--dry-run]
//
//  Biến môi trường: GOOGLE_APPLICATION_CREDENTIALS, FIREBASE_STORAGE_BUCKET (vd myproj.appspot.com)
import fs from 'node:fs';
import crypto from 'node:crypto';
import { parseArgs } from 'node:util';
import { sha256Hex, signFirmware, verifyFirmware, readSemver } from './lib.mjs';

const { values: a } = parseArgs({ options: {
  bin: { type: 'string' }, version: { type: 'string' }, channel: { type: 'string', default: 'beta' },
  key: { type: 'string' }, pub: { type: 'string' }, notes: { type: 'string', default: '' },
  devices: { type: 'string' }, 'dry-run': { type: 'boolean', default: false },
} });
if (!a.bin || !a.version || !a.key) { console.error('thiếu --bin --version --key'); process.exit(2); }
if (!['stable', 'beta'].includes(a.channel)) { console.error('--channel phải là stable|beta'); process.exit(2); }
readSemver(a.version);

const buf = fs.readFileSync(a.bin);
if (buf[0] !== 0xE9) { console.error('file không phải ESP32 app image (byte đầu phải 0xE9) — nhầm bootloader/merged bin?'); process.exit(2); }
const sha256 = sha256Hex(buf);
const sig = signFirmware(buf, fs.readFileSync(a.key, 'utf8'));
if (a.pub && !verifyFirmware(buf, sig, fs.readFileSync(a.pub, 'utf8'))) { console.error('chữ ký không khớp khoá công khai'); process.exit(1); }

const manifest = { version: a.version, channel: a.channel, sha256, sig, size: buf.length, notes: a.notes,
  status: 'active', rollout: a.devices ? { devices: a.devices.split(',') } : {} };
console.log('manifest:', { ...manifest, sig: sig.slice(0, 16) + '…' });
if (a['dry-run']) { console.log('(dry-run) không upload'); process.exit(0); }

const { default: admin } = await import('firebase-admin');
admin.initializeApp({ storageBucket: process.env.FIREBASE_STORAGE_BUCKET });
const dest = `firmware/${a.channel}/mini-robot-${a.version}.bin`;
const token = crypto.randomUUID();
const bucket = admin.storage().bucket();
await bucket.file(dest).save(buf, { metadata: { contentType: 'application/octet-stream', metadata: { firebaseStorageDownloadTokens: token } } });
const url = `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(dest)}?alt=media&token=${token}`;

const ref = admin.firestore().doc(`firmware_releases/${a.version}-${a.channel}`);
if ((await ref.get()).exists) { console.error('release đã tồn tại — không ghi đè; tăng version'); process.exit(1); }
await ref.set({ ...manifest, url, createdAt: admin.firestore.FieldValue.serverTimestamp() });
console.log('OK:', url);
