const CONSOLE_METHODS = ['log', 'info', 'warn', 'error'];
const PINO_METHODS = ['trace', 'debug', 'info', 'warn', 'error', 'fatal'];
const SENSITIVE_FIELD = /^(?:privkey|rootkey|noisekey|identitykey|signedprekey|prekey|sessionkey|keydata|ciphertext)$/i;
const SENSITIVE_TEXT = /(?:^\s*(?:closing|opening)\s+session\b|\bSessionEntry\b|\b(?:privKey|rootKey|noiseKey|identityKey|signedPreKey|preKey|sessionKey)\s*[:=]|["']type["']\s*:\s*["']Buffer["'])/i;
const PHONE_PATTERN = /(?<![A-Za-z0-9])(?:\+?62|0)8\d{7,11}(?!\d)/g;
const JID_PATTERN = /[^\s"'<>]+@(s\.whatsapp\.net|lid|g\.us|newsletter)/gi;
const suppressedConsoles = new WeakSet();

export function jidType(jid) {
  const value = String(jid || '').split(':')[0].toLowerCase();
  if (value.endsWith('@lid')) return 'lid';
  if (value.endsWith('@s.whatsapp.net')) return 'pn';
  if (value.endsWith('@g.us')) return 'group';
  if (value.endsWith('@newsletter')) return 'newsletter';
  return 'unknown';
}

function safeString(value) {
  return value
    .replace(JID_PATTERN, (_match, suffix) => `[jid]@${suffix}`)
    .replace(PHONE_PATTERN, '[phone-redacted]');
}

function hasSessionMaterial(value, seen = new Set()) {
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return true;
  if (typeof value === 'string') {
    return SENSITIVE_TEXT.test(value);
  }
  if (value instanceof Error) {
    return SENSITIVE_TEXT.test(`${value.name} ${value.message} ${value.stack || ''}`)
      || hasSessionMaterial(value.cause, seen)
      || Object.entries(value).some(([key, child]) => (
        SENSITIVE_FIELD.test(key) || hasSessionMaterial(child, seen)
      ));
  }
  if (!value || typeof value !== 'object' || seen.has(value)) return false;
  seen.add(value);
  if (value.constructor?.name === 'SessionEntry'
    || value.type === 'SessionEntry'
    || (value.type === 'Buffer' && Array.isArray(value.data))) return true;
  return Object.entries(value).some(([key, child]) => (
    SENSITIVE_FIELD.test(key) || hasSessionMaterial(child, seen)
  ));
}

function sanitize(value, seen = new Map()) {
  if (typeof value === 'string') return safeString(value);
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return '[binary redacted]';
  if (value instanceof Error) {
    return {
      name: safeString(value.name),
      message: safeString(value.message),
      stack: value.stack ? safeString(value.stack) : undefined,
    };
  }
  if (!value || typeof value !== 'object') return value;
  if (seen.has(value)) return '[circular]';
  seen.set(value, true);
  if (Array.isArray(value)) return value.map((item) => sanitize(item, seen));
  if (value.type === 'Buffer' && Array.isArray(value.data)) return '[binary redacted]';
  const result = {};
  for (const [key, child] of Object.entries(value)) {
    result[key] = SENSITIVE_FIELD.test(key) ? '[redacted]' : sanitize(child, seen);
  }
  return result;
}

function collectText(value, result = [], seen = new Set()) {
  if (typeof value === 'string') {
    result.push(value);
  } else if (value instanceof Error) {
    result.push(value.message || '');
  } else if (value && typeof value === 'object' && !seen.has(value)) {
    seen.add(value);
    if (value.type === 'Buffer' && Array.isArray(value.data)) return result;
    for (const child of Object.values(value)) collectText(child, result, seen);
  }
  return result;
}

function findDiagnosticKey(value, state = { jid: '', messageId: '' }, seen = new Set(), parentKey = '') {
  if (!value || typeof value !== 'object' || seen.has(value)) return state;
  seen.add(value);
  if (typeof value.remoteJid === 'string') {
    state.jid = value.remoteJid;
    if (typeof value.id === 'string') state.messageId = value.id;
  }
  for (const [key, child] of Object.entries(value)) {
    if (typeof child === 'string') {
      if (!state.jid && /^(?:jid|remoteJid)$/i.test(key)) state.jid = child;
      if (!state.messageId && /^(?:messageId|msgId)$/i.test(key)) state.messageId = child;
      if (!state.messageId && key === 'id' && /^(?:attrs|key)$/i.test(parentKey)) state.messageId = child;
    } else {
      findDiagnosticKey(child, state, seen, key);
    }
  }
  return state;
}

function diagnosticEvent(text) {
  if (/\b(?:failed to decrypt|bad mac|no matching sessions|no session to decrypt)\b/i.test(text)) {
    return 'decrypt-fail';
  }
  if (/\b(?:retry|resend)\b/i.test(text)) return 'retry';
  return '';
}

export function installSafeConsoleLogging(target = console) {
  if (suppressedConsoles.has(target)) return;
  suppressedConsoles.add(target);
  for (const method of CONSOLE_METHODS) {
    const original = target[method].bind(target);
    target[method] = (...args) => {
      if (hasSessionMaterial(args)) return;
      return original(...args.map((value) => sanitize(value)));
    };
  }
}

export function createSafeBaileysLogger(logger, onDiagnostic = (event) => {
  console.warn('[bot] WhatsApp protocol event', event);
}) {
  const wrap = (base) => {
    const wrapped = {
      child: (bindings) => wrap(base.child(sanitize(bindings))),
      isLevelEnabled: (level) => base.isLevelEnabled(level),
    };
    Object.defineProperty(wrapped, 'level', {
      get: () => base.level,
      set: (value) => { base.level = value; },
    });
    for (const method of PINO_METHODS) {
      wrapped[method] = (...args) => {
        const event = diagnosticEvent(collectText(args).join(' '));
        if (event) {
          const key = findDiagnosticKey(args);
          onDiagnostic({
            event,
            jidType: jidType(key.jid),
            messageId: key.messageId || 'unknown',
            result: event === 'decrypt-fail' ? 'failed' : 'retry',
          });
          return;
        }
        if (hasSessionMaterial(args)) return;
        return base[method](...args.map((value) => sanitize(value)));
      };
    }
    return wrapped;
  };
  return wrap(logger);
}
