import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS module without type declarations
import { CONNECTION_REPLACED_EXIT_CODE, disconnectAction, reconnectDelay } from './reconnectPolicy.js';
describe('WhatsApp reconnect policy', () => {
    it('uses exponential delays with jitter and a 60-second ceiling', () => {
        expect(reconnectDelay(0, () => 0)).toBe(1800);
        expect(reconnectDelay(1, () => 0.5)).toBe(4000);
        expect(reconnectDelay(20, () => 1)).toBe(60_000);
        expect(CONNECTION_REPLACED_EXIT_CODE).toBe(44);
    });
    it('distinguishes replaced, logged-out, immediate-restart, and ordinary disconnects', () => {
        const reasons = { connectionReplaced: 440, loggedOut: 401, restartRequired: 515 };
        expect(disconnectAction(440, reasons)).toBe('stop');
        expect(disconnectAction(401, reasons)).toBe('manual-pairing');
        expect(disconnectAction(515, reasons)).toBe('immediate');
        expect(disconnectAction(428, reasons)).toBe('backoff');
    });
});
