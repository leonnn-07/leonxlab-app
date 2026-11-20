import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS module without type declarations
import { createOutgoingMessageStore } from './outgoingMessageStore.js';
describe('outgoing message retry store', () => {
    it('retrieves by complete message key and keeps chats isolated', async () => {
        const store = createOutgoingMessageStore();
        const message = { conversation: 'Payment received' };
        await store.save({ remoteJid: '628111@s.whatsapp.net', id: 'msg-1' }, message);
        await store.save({ remoteJid: '628222@s.whatsapp.net', id: 'msg-1' }, { conversation: 'Other chat' });
        expect(await store.get({ remoteJid: '628111@s.whatsapp.net', id: 'msg-1' })).toBe(message);
        expect(await store.get({ remoteJid: '628222@s.whatsapp.net', id: 'msg-1' })).toEqual({ conversation: 'Other chat' });
        expect(await store.get({ remoteJid: '628333@s.whatsapp.net', id: 'msg-1' })).toBeUndefined();
    });
    it('evicts expired messages and enforces the configured capacity', async () => {
        let now = 1000;
        const store = createOutgoingMessageStore({ maxEntries: 2, ttlMs: 50, now: () => now });
        const key = (id) => ({ remoteJid: '628111@s.whatsapp.net', id });
        await store.save(key('1'), { conversation: 'one' });
        now += 10;
        await store.save(key('2'), { conversation: 'two' });
        now += 10;
        await store.save(key('3'), { conversation: 'three' });
        expect(store.size).toBe(2);
        expect(await store.get(key('1'))).toBeUndefined();
        now += 51;
        expect(await store.get(key('2'))).toBeUndefined();
        expect(await store.get(key('3'))).toBeUndefined();
        expect(store.size).toBe(0);
    });
    it('reads persisted messages after a new store instance is created', async () => {
        const persisted = new Map();
        const kv = {
            async setMany(entries) {
                for (const [key, value] of entries)
                    persisted.set(key, value);
            },
            async getMany(keys) {
                return new Map(keys.filter((key) => persisted.has(key)).map((key) => [key, persisted.get(key)]));
            },
        };
        const key = { remoteJid: 'chat@s.whatsapp.net', id: 'msg-persisted' };
        const message = { conversation: 'saved' };
        await createOutgoingMessageStore({ kv }).save(key, message);
        const restartedStore = createOutgoingMessageStore({ kv });
        expect(await restartedStore.get(key)).toEqual(message);
    });
    it('surfaces outgoing message persistence failures to the caller', async () => {
        const store = createOutgoingMessageStore({
            kv: { async setMany() { throw new Error('storage unavailable'); } },
        });
        await expect(store.save({ remoteJid: 'chat@s.whatsapp.net', id: 'msg-failed' }, { conversation: 'not persisted' })).rejects.toThrow('storage unavailable');
    });
});
