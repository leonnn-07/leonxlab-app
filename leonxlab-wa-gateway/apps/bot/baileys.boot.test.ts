import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

// `node --check` cannot see a missing import (it once shipped as "ReferenceError: createOutgoingMessageStore is
// not defined" and took the whole WhatsApp service down). Boot the real bot and talk to it over HTTP.
const port = 20_000 + Math.floor(Math.random() * 20_000);
const adminToken = 'a'.repeat(40);
const sessionDir = mkdtempSync(join(tmpdir(), 'wa-boot-'));
const file = fileURLToPath(new URL('./src/server.js', import.meta.url));
const output: string[] = [];
const child = spawn(process.execPath, [file], {
  cwd: fileURLToPath(new URL('.', import.meta.url)),
  env: {
    ...process.env,
    PORT: String(port),
    WA_SESSION_NAME: 'boot-test',
    WA_GATEWAY_TOKEN: 'b'.repeat(40),
    ADMIN_TOKEN: adminToken,
    WA_AUTH_DIR: sessionDir,
    WA_AUTH_STORE: 'file',
    NODE_ENV: 'test',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
child.stdout.on('data', (chunk) => output.push(String(chunk)));
child.stderr.on('data', (chunk) => output.push(String(chunk)));
let exited: number | null = null;
child.on('exit', (code) => { exited = code ?? -1; });

async function waitForHealth() {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (exited !== null) throw new Error(`bot exited with code ${exited}:\n${output.join('')}`);
    try {
      const response = await fetch(`http://127.0.0.1:${port}/healthz`);
      if (response.ok) return response;
    } catch { /* not listening yet */ }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`gateway did not answer /healthz:\n${output.join('')}`);
}

afterAll(async () => {
  child.kill('SIGTERM');
  if (exited === null) {
    await Promise.race([
      new Promise<void>((resolve) => child.once('exit', () => resolve())),
      new Promise<void>((resolve) => setTimeout(resolve, 5000)),
    ]);
  }
  rmSync(sessionDir, { recursive: true, force: true });
});

describe('WhatsApp gateway boot', () => {
  it('serves liveness while the WhatsApp connection is not ready', async () => {
    const health = await waitForHealth();
    expect(await health.json()).toMatchObject({ ok: true, connectionState: expect.any(String) });
    const ready = await fetch(`http://127.0.0.1:${port}/readyz`);
    expect(ready.status).toBe(503);
    expect(await ready.json()).toMatchObject({ ok: false, message: 'gateway standby' });
    expect(output.join('')).not.toMatch(/ReferenceError|SyntaxError/);
  }, 35_000);

  it('protects the pairing QR with the admin bearer token', async () => {
    await waitForHealth();
    expect((await fetch(`http://127.0.0.1:${port}/bot/qr`)).status).toBe(403);
    const ok = await fetch(`http://127.0.0.1:${port}/bot/qr`, { headers: { Authorization: `Bearer ${adminToken}` } });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ ok: true });
  }, 35_000);
});
