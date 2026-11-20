import { createFileKv, createAuthKv, chooseAuthStore } from './authStore.js';

const DEFAULT_MAX_ENTRIES = 500;
const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;
const PREFIX = 'outmsg:';

function keyOf(key) {
  if (!key?.id) return '';
  return `${key.remoteJid || ''}|${key.participant || ''}|${key.id}`;
}

function kvKey(id) {
  return `${PREFIX}${id}`;
}

function encodeEntry(entry) {
  return JSON.stringify(entry);
}

function decodeEntry(raw) {
  try { return raw ? JSON.parse(raw) : null; } catch { return null; }
}

/**
 * Outgoing message store so Baileys can resend messages requested by recipient devices.
 *
 * An in-memory Map is a write-through cache for fast local reads; an optional KV backend
 * (Supabase in production, file KV locally) persists entries so the outbox survives
 * restarts. `save`/`get` are async: reads fall through to the KV store on a memory miss,
 * which is what makes Baileys' `getMessage` resend work after a restart.
 */
export function createOutgoingMessageStore({ kv, maxEntries = DEFAULT_MAX_ENTRIES, ttlMs = DEFAULT_TTL_MS, now = Date.now } = {}) {
  const messages = new Map();

  const prune = () => {
    const cutoff = now() - ttlMs;
    for (const [id, entry] of messages) {
      if (entry.savedAt > cutoff) break;
      messages.delete(id);
    }
    while (messages.size > maxEntries) messages.delete(messages.keys().next().value);
  };

  async function read(id) {
    const mem = messages.get(id);
    if (mem) return mem.message;
    if (kv) {
      const found = await kv.getMany([kvKey(id)]);
      const entry = decodeEntry(found.get(kvKey(id)));
      if (entry) {
        if (!Number.isFinite(Number(entry.savedAt)) || now() - Number(entry.savedAt) > ttlMs) {
          await kv.setMany([[kvKey(id), null]]);
          return undefined;
        }
        messages.set(id, entry);
        return entry.message;
      }
    }
    return undefined;
  }

  async function write(id, entry) {
    messages.delete(id);
    messages.set(id, entry);
    prune();
    if (kv) {
      await kv.setMany([[kvKey(id), encodeEntry(entry)]]);
    }
  }

  return {
    async save(key, message) {
      const id = keyOf(key);
      if (!id || !message) return;
      prune();
      await write(id, { message, savedAt: now() });
    },
    async get(key) {
      prune();
      return read(keyOf(key));
    },
    get size() {
      prune();
      return messages.size;
    },
  };
}

/** Build a store backed by the same KV as the WhatsApp auth store (Supabase or file). */
export function createKvOutgoingMessageStore(env, dir) {
  const kv = chooseAuthStore(env).kind === 'file' ? createFileKv(dir) : createAuthKv(env, dir);
  return createOutgoingMessageStore({ kv });
}
