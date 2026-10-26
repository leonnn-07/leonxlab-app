const DEFAULT_MAX_ENTRIES = 500;
const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;

function keyOf(key) {
  if (!key?.id) return '';
  return `${key.remoteJid || ''}|${key.participant || ''}|${key.id}`;
}

/** Keeps a bounded, in-memory copy so Baileys can resend messages requested by recipient devices. */
export function createOutgoingMessageStore({ maxEntries = DEFAULT_MAX_ENTRIES, ttlMs = DEFAULT_TTL_MS, now = Date.now } = {}) {
  const messages = new Map();

  const prune = () => {
    const cutoff = now() - ttlMs;
    for (const [id, entry] of messages) {
      if (entry.savedAt > cutoff) break;
      messages.delete(id);
    }
    while (messages.size > maxEntries) messages.delete(messages.keys().next().value);
  };

  return {
    save(key, message) {
      const id = keyOf(key);
      if (!id || !message) return;
      prune();
      messages.delete(id);
      messages.set(id, { message, savedAt: now() });
      prune();
    },
    get(key) {
      prune();
      return messages.get(keyOf(key))?.message;
    },
    get size() {
      prune();
      return messages.size;
    },
  };
}
