import { randomBytes } from 'node:crypto';

/**
 * License code format shared with the DonasiX3 desktop app (src/shared/license/licenseCode.ts there).
 * Keep both copies identical.
 *
 * - Compact code: five groups of four characters, e.g. K7P4-9X2M-Q8HF-3T6W-8R2N.
 *   New codes use the Crockford alphabet (no I, L, O, U) so they are easy to read aloud.
 *   Legacy four-group codes (e.g. LEON-XLAB-DX3E-DEMO) are still accepted on input.
 * - Offline code: "DX3." + base64url(JSON { payload, signature, keyId }).
 */
export const COMPACT_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const COMPACT_GROUPS = 5;
export const COMPACT_GROUP_SIZE = 4;
export const OFFLINE_PREFIX = 'DX3.';

export function normalizeCompactInput(raw: string) {
  return String(raw || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}

export function formatCompactCode(normalized: string) {
  const clean = normalizeCompactInput(normalized);
  const groups: string[] = [];
  for (let i = 0; i < clean.length; i += COMPACT_GROUP_SIZE) groups.push(clean.slice(i, i + COMPACT_GROUP_SIZE));
  return groups.join('-');
}

export function generateCompactCode() {
  const length = COMPACT_GROUPS * COMPACT_GROUP_SIZE;
  const bytes = randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i += 1) out += COMPACT_ALPHABET[bytes[i] % COMPACT_ALPHABET.length];
  return formatCompactCode(out);
}

export function isOfflineCode(raw: string) {
  return String(raw || '').trim().startsWith(OFFLINE_PREFIX);
}

export function encodeOfflineCode(signed: { payload: Record<string, unknown>; signature: string; keyId?: string }) {
  return OFFLINE_PREFIX + Buffer.from(JSON.stringify(signed)).toString('base64url');
}

export function decodeOfflineCode(raw: string): { payload: Record<string, unknown>; signature: string; keyId?: string } | null {
  const trimmed = String(raw || '').replace(/\s+/g, '');
  if (!trimmed.startsWith(OFFLINE_PREFIX)) return null;
  try {
    const decoded = JSON.parse(Buffer.from(trimmed.slice(OFFLINE_PREFIX.length), 'base64url').toString('utf8'));
    if (!decoded || typeof decoded !== 'object' || typeof decoded.signature !== 'string' || typeof decoded.payload !== 'object') return null;
    return decoded;
  } catch {
    return null;
  }
}

/** Canonical bytes that are signed: top-level keys sorted, identical to the desktop verifier. */
export function canonicalLicensePayload(payload: Record<string, unknown>) {
  return JSON.stringify(payload, Object.keys(payload).sort());
}
