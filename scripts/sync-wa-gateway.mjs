#!/usr/bin/env node
/**
 * Syncs LxPay-related sources from the main app into leonxlab-wa-gateway/, the folder
 * deployed as the standalone WhatsApp gateway service (lma1s-wa.leonxlab.com).
 *
 * The gateway runs its own copy because it is built and shipped independently
 * (see leonxlab-wa-gateway/Dockerfile). Run this after editing any shared file:
 *
 *   node scripts/sync-wa-gateway.mjs
 *
 * It compares content first (ignoring CRLF) and only rewrites files that actually
 * changed, so OneDrive/cloud-sync timestamps stay stable.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const src = (p) => join(root, p);
const dst = (p) => join(root, 'leonxlab-wa-gateway', p);

// Files shared between the main app and the standalone gateway. Keep both sides in lockstep.
const FILES = [
  'apps/api/src/routes/lxpay.ts',
  'apps/api/src/routes/customers.ts',
  'apps/api/src/services/lxpayService.ts',
  'apps/api/src/services/notifyService.ts',
  'apps/api/src/services/orderService.ts',
  'apps/api/src/services/qrService.js',
  'apps/api/src/services/qrService.ts',
  'apps/api/src/middleware/auth.js',
  'apps/api/src/middleware/auth.ts',
  'apps/bot/src/baileys.js',
  'apps/bot/src/server.js',
];

const normalize = (buf) => buf.toString('utf8').replace(/\r\n/g, '\n');
let copied = 0;
for (const file of FILES) {
  const from = src(file);
  const to = dst(file);
  let content;
  try {
    content = readFileSync(from);
  } catch {
    console.warn(`skip (missing in main): ${file}`);
    continue;
  }
  let current = null;
  try {
    current = readFileSync(to);
  } catch {
    mkdirSync(dirname(to), { recursive: true });
  }
  if (current && normalize(current) === normalize(content)) continue;
  mkdirSync(dirname(to), { recursive: true });
  writeFileSync(to, content);
  copied += 1;
  console.log(`copied: ${file}`);
}
console.log(copied === 0 ? 'gateway already in sync' : `${copied} file(s) updated in leonxlab-wa-gateway/`);
