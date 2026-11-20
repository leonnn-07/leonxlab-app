import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
// `node --check` cannot see a missing import (it once shipped as "ReferenceError: createOutgoingMessageStore is
// not defined" and took the whole WhatsApp service down). Boot the real bot and talk to it over HTTP.
const port = 4600 + Math.floor(Math.random() * 300);
const secret = 'boot-test-secret';
const sessionDir = mkdtempSync(join(tmpdir(), 'wa-boot-'));
const file = fileURLToPath(new URL('./src/baileys.js', import.meta.url));
const output = [];
const child = spawn(process.execPath, [file], {
    env: { ...process.env, PORT: String(port), INTERNAL_API_SECRET: secret, WA_SESSION_DIR: sessionDir, WA_AUTH_STORE: 'file', NODE_ENV: 'test' },
    stdio: ['ignore', 'pipe', 'pipe'],
});
child.stdout.on('data', (chunk) => output.push(String(chunk)));
child.stderr.on('data', (chunk) => output.push(String(chunk)));
let exited = null;
child.on('exit', (code) => { exited = code ?? -1; });
async function waitForHealth() {
    const deadline = Date.now() + 15_000;
    while (Date.now() < deadline) {
        if (exited !== null)
            throw new Error(`bot exited with code ${exited}:\n${output.join('')}`);
        try {
            const response = await fetch(`http://127.0.0.1:${port}/bot/health`);
            if (response.ok)
                return response;
        }
        catch { /* not listening yet */ }
        await new Promise((resolve) => setTimeout(resolve, 250));
    }
    throw new Error(`bot did not answer /bot/health:\n${output.join('')}`);
}
afterAll(() => {
    child.kill('SIGTERM');
    rmSync(sessionDir, { recursive: true, force: true });
});
describe('WhatsApp bot boot', () => {
    it('starts and serves /bot/health and /bot/status without crashing', async () => {
        const health = await waitForHealth();
        expect(await health.json()).toMatchObject({ ok: true, provider: 'baileys' });
        const status = await fetch(`http://127.0.0.1:${port}/bot/status`);
        expect(await status.json()).toMatchObject({ ok: true, ready: false });
        expect(output.join('')).not.toMatch(/ReferenceError|SyntaxError/);
    }, 20_000);
    it('protects /bot/qr with the internal secret', async () => {
        await waitForHealth();
        expect((await fetch(`http://127.0.0.1:${port}/bot/qr`)).status).toBe(403);
        expect((await fetch(`http://127.0.0.1:${port}/bot/qr/regenerate`, { method: 'POST' })).status).toBe(403);
        const ok = await fetch(`http://127.0.0.1:${port}/bot/qr`, { headers: { 'X-Internal-Secret': secret } });
        expect(ok.status).toBe(200);
        expect(await ok.json()).toMatchObject({ ok: true });
    }, 20_000);
});
