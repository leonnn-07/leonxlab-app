import { describe, expect, it } from 'vitest';
import { createOutgoingMessageStore } from './outgoingMessageStore.js';

describe('outgoing message retention', () => {
  it('does not return persisted messages older than the retention window', async () => {
    let now = 10_000;
    const writes = [];
    const values = new Map([['outmsg:chat||message-id', JSON.stringify({
      message: { conversation: 'test' },
      savedAt: 1,
    })]]);
    const kv = {
      async getMany(keys) {
        return new Map(keys.map((key) => [key, values.get(key)]));
      },
      async setMany(entries) {
        writes.push(entries);
        for (const [key, value] of entries) {
          if (value === null) values.delete(key);
          else values.set(key, value);
        }
      },
    };
    const store = createOutgoingMessageStore({ kv, ttlMs: 1000, now: () => now });
    const key = { remoteJid: 'chat', id: 'message-id' };

    expect(await store.get(key)).toBeUndefined();
    expect(writes).toEqual([[['outmsg:chat||message-id', null]]]);
    now += 1;
    expect(values.has('outmsg:chat||message-id')).toBe(false);
  });
});
