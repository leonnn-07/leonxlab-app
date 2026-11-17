import { describe, expect, it, vi } from 'vitest';
// @ts-expect-error plain JS module without type declarations
import { createSafeBaileysLogger, installSafeConsoleLogging, jidType } from './safeLogging.js';
describe('WhatsApp safe logging', () => {
    it('classifies JIDs without exposing the identifier', () => {
        expect(jidType('contact@lid')).toBe('lid');
        expect(jidType('contact@s.whatsapp.net')).toBe('pn');
        expect(jidType('group@g.us')).toBe('group');
        expect(jidType('other')).toBe('unknown');
    });
    it('drops session and Buffer-bearing console entries and redacts JIDs', () => {
        const target = {
            log: vi.fn(),
            info: vi.fn(),
            warn: vi.fn(),
            error: vi.fn(),
        };
        const original = { ...target };
        installSafeConsoleLogging(target);
        target.warn('Closing session: SessionEntry');
        target.info({ key: Buffer.from([1, 2, 3]) });
        target.log('recipient contact@s.whatsapp.net');
        expect(original.warn).not.toHaveBeenCalled();
        expect(original.info).not.toHaveBeenCalled();
        expect(original.log).toHaveBeenCalledWith('recipient [jid]@s.whatsapp.net');
    });
    it('logs only safe metadata for decrypt failures and retries', () => {
        const diagnostic = vi.fn();
        const base = {
            level: 'warn',
            child: vi.fn(),
            isLevelEnabled: vi.fn(() => true),
            trace: vi.fn(),
            debug: vi.fn(),
            info: vi.fn(),
            warn: vi.fn(),
            error: vi.fn(),
            fatal: vi.fn(),
        };
        base.child.mockImplementation(() => base);
        const logger = createSafeBaileysLogger(base, diagnostic);
        logger.error({ key: { remoteJid: 'contact@lid', id: 'msg-1' }, err: new Error('Bad MAC') }, 'failed to decrypt message');
        logger.debug({ attrs: { jid: 'contact@s.whatsapp.net', id: 'msg-2' } }, 'recv retry request');
        expect(diagnostic).toHaveBeenNthCalledWith(1, {
            event: 'decrypt-fail',
            jidType: 'lid',
            messageId: 'msg-1',
            result: 'failed',
        });
        expect(diagnostic).toHaveBeenNthCalledWith(2, {
            event: 'retry',
            jidType: 'pn',
            messageId: 'msg-2',
            result: 'retry',
        });
        expect(base.error).not.toHaveBeenCalled();
        expect(base.debug).not.toHaveBeenCalled();
    });
});
