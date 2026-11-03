"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.isFirebaseConfigured = isFirebaseConfigured;
exports.firebaseClientConfig = firebaseClientConfig;
exports.mintCustomToken = mintCustomToken;
exports.resetFirebaseServiceAccountCache = resetFirebaseServiceAccountCache;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const config_js_1 = require("../config.js");
const FIREBASE_CUSTOM_TOKEN_AUDIENCE = 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit';
let cached;
function serviceAccount() {
    if (cached !== undefined)
        return cached;
    const raw = config_js_1.config.firebaseServiceAccountJson.trim();
    if (!raw)
        return (cached = null);
    try {
        const json = raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8');
        const parsed = JSON.parse(json);
        if (!parsed.client_email || !parsed.private_key)
            return (cached = null);
        parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
        return (cached = parsed);
    }
    catch {
        console.error('[firebase] FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON');
        return (cached = null);
    }
}
function isFirebaseConfigured() {
    return Boolean(serviceAccount() && config_js_1.config.firebaseWebApiKey && config_js_1.config.firebaseDatabaseUrl);
}
function firebaseClientConfig() {
    return { apiKey: config_js_1.config.firebaseWebApiKey, databaseURL: config_js_1.config.firebaseDatabaseUrl };
}
function mintCustomToken(uid, claims) {
    const sa = serviceAccount();
    if (!sa)
        throw new Error('Firebase service account is not configured');
    const now = Math.floor(Date.now() / 1000);
    return jsonwebtoken_1.default.sign({
        iss: sa.client_email,
        sub: sa.client_email,
        aud: FIREBASE_CUSTOM_TOKEN_AUDIENCE,
        iat: now,
        exp: now + 3600,
        uid: uid.slice(0, 128),
        claims,
    }, sa.private_key, { algorithm: 'RS256' });
}
/** Test hook. */
function resetFirebaseServiceAccountCache() {
    cached = undefined;
}
