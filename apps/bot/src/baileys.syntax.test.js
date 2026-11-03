import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
// A syntax error in the bot takes WhatsApp OTP down in production (it happened once); catch it in CI.
describe('WhatsApp bot', () => {
    it('parses', () => {
        const file = fileURLToPath(new URL('./baileys.js', import.meta.url));
        expect(() => execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' })).not.toThrow();
    });
});
