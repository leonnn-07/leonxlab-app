import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS module without type declarations
import { createOutgoingMessageStore } from './outgoingMessageStore.js';

describe('outgoing message retry store', () => {
  it('retrieves by complete message key and keeps chats isolated', () => {
    const store = createOutgoingMessageStore();
    const message = { conversation: 'Payment received' };
    store.save({ remoteJid: '628111@s.whatsapp.net', id: 'msg-1' }, message);
    store.save({ remoteJid: '628222@s.whatsapp.net', id: 'msg-1' }, { conversation: 'Other chat' });

    expect(store.get({ remoteJid: '628111@s.whatsapp.net', id: 'msg-1' })).toBe(message);
    expect(store.get({ remoteJid: '628222@s.whatsapp.net', id: 'msg-1' })).toEqual({ conversation: 'Other chat' });
    expect(store.get({ remoteJid: '628333@s.whatsapp.net', id: 'msg-1' })).toBeUndefined();
  });

  it('evicts expired messages and enforces the configured capacity', () => {
    let now = 1000;
    const store = createOutgoingMessageStore({ maxEntries: 2, ttlMs: 50, now: () => now });
    const key = (id: string) => ({ remoteJid: '628111@s.whatsapp.net', id });

    store.save(key('1'), { conversation: 'one' });
    now += 10;
    store.save(key('2'), { conversation: 'two' });
    now += 10;
    store.save(key('3'), { conversation: 'three' });
    expect(store.size).toBe(2);
    expect(store.get(key('1'))).toBeUndefined();

    now += 51;
    expect(store.get(key('2'))).toBeUndefined();
    expect(store.get(key('3'))).toBeUndefined();
    expect(store.size).toBe(0);
  });
});
