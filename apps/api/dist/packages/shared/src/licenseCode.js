"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.OFFLINE_PREFIX = exports.COMPACT_GROUP_SIZE = exports.COMPACT_GROUPS = exports.COMPACT_ALPHABET = void 0;
exports.normalizeCompactInput = normalizeCompactInput;
exports.formatCompactCode = formatCompactCode;
exports.generateCompactCode = generateCompactCode;
exports.isOfflineCode = isOfflineCode;
exports.encodeOfflineCode = encodeOfflineCode;
exports.decodeOfflineCode = decodeOfflineCode;
exports.canonicalLicensePayload = canonicalLicensePayload;
const node_crypto_1 = require("node:crypto");
/**
 * License code format shared with the DonasiX3 desktop app (src/shared/license/licenseCode.ts there).
 * Keep both copies identical.
 *
 * - Compact code: five groups of four characters, e.g. K7P4-9X2M-Q8HF-3T6W-8R2N.
 *   New codes use the Crockford alphabet (no I, L, O, U) so they are easy to read aloud.
 *   Legacy four-group codes (e.g. LEON-XLAB-DX3E-DEMO) are still accepted on input.
 * - Offline code: "DX3." + base64url(JSON { payload, signature, keyId }).
 */
exports.COMPACT_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
exports.COMPACT_GROUPS = 5;
exports.COMPACT_GROUP_SIZE = 4;
exports.OFFLINE_PREFIX = 'DX3.';
function normalizeCompactInput(raw) {
    return String(raw || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}
function formatCompactCode(normalized) {
    const clean = normalizeCompactInput(normalized);
    const groups = [];
    for (let i = 0; i < clean.length; i += exports.COMPACT_GROUP_SIZE)
        groups.push(clean.slice(i, i + exports.COMPACT_GROUP_SIZE));
    return groups.join('-');
}
function generateCompactCode() {
    const length = exports.COMPACT_GROUPS * exports.COMPACT_GROUP_SIZE;
    const bytes = (0, node_crypto_1.randomBytes)(length);
    let out = '';
    for (let i = 0; i < length; i += 1)
        out += exports.COMPACT_ALPHABET[bytes[i] % exports.COMPACT_ALPHABET.length];
    return formatCompactCode(out);
}
function isOfflineCode(raw) {
    return String(raw || '').trim().startsWith(exports.OFFLINE_PREFIX);
}
function encodeOfflineCode(signed) {
    return exports.OFFLINE_PREFIX + Buffer.from(JSON.stringify(signed)).toString('base64url');
}
function decodeOfflineCode(raw) {
    const trimmed = String(raw || '').replace(/\s+/g, '');
    if (!trimmed.startsWith(exports.OFFLINE_PREFIX))
        return null;
    try {
        const decoded = JSON.parse(Buffer.from(trimmed.slice(exports.OFFLINE_PREFIX.length), 'base64url').toString('utf8'));
        if (!decoded || typeof decoded !== 'object' || typeof decoded.signature !== 'string' || typeof decoded.payload !== 'object')
            return null;
        return decoded;
    }
    catch {
        return null;
    }
}
/** Canonical bytes that are signed: top-level keys sorted, identical to the desktop verifier. */
function canonicalLicensePayload(payload) {
    return JSON.stringify(payload, Object.keys(payload).sort());
}
