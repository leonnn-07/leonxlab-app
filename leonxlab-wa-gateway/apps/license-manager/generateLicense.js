#!/usr/bin/env tsx
import dotenv from 'dotenv';
import crypto from 'node:crypto';
import { z } from 'zod';
dotenv.config();
const args = process.argv.slice(2);
const parseArg = (key) => {
    const idx = args.findIndex(a => a === `--${key}`);
    if (idx === -1)
        return null;
    return args[idx + 1];
};
const Schema = z.object({
    title: z.string(),
    organizer: z.string(),
    year: z.number().int(),
    operatingDate: z.string(),
    licenseType: z.string(),
    environment: z.enum(['production', 'development']).optional().default('production'),
    durationMonths: z.number().int().optional(),
    expiresAt: z.string().nullable().optional(),
    appId: z.string().nullable().optional(),
});
function genCompactCode() {
    const bytes = crypto.randomBytes(10).toString('hex').toUpperCase();
    const parts = bytes.match(/.{1,4}/g);
    return parts ? parts.join('-') : bytes;
}
function canonicalize(obj) {
    const keys = Object.keys(obj).sort();
    const out = {};
    for (const k of keys)
        out[k] = obj[k];
    return JSON.stringify(out);
}
function signPayload(payload, privKey) {
    const dataStr = canonicalize(payload);
    const formattedKey = privKey.replace(/\\n/g, '\n');
    const signature = crypto.sign(null, Buffer.from(dataStr, 'utf-8'), formattedKey).toString('base64');
    return signature;
}
function createOfflineLicenseCode(payload, signature) {
    const encoded = Buffer.from(JSON.stringify({ payload, signature }), 'utf-8').toString('base64url');
    return `DX3.${encoded}`;
}
async function main() {
    const input = {
        title: parseArg('title') || process.env.TITLE || 'DonasiX3 Event',
        organizer: parseArg('organizer') || process.env.ORGANIZER || 'Unknown',
        year: Number(parseArg('year') || process.env.YEAR || new Date().getFullYear()),
        operatingDate: parseArg('operatingDate') || process.env.OPERATING_DATE || new Date().toISOString(),
        licenseType: parseArg('licenseType') || process.env.LICENSE_TYPE || 'monthly',
        environment: (parseArg('env') || process.env.ENV || 'production'),
        durationMonths: parseArg('durationMonths') ? Number(parseArg('durationMonths')) : undefined,
        expiresAt: parseArg('expiresAt') || process.env.EXPIRES_AT || undefined,
        appId: parseArg('appId') || process.env.APP_ID || null,
    };
    const parsed = Schema.safeParse(input);
    if (!parsed.success) {
        console.error('Invalid input', parsed.error.format());
        process.exit(1);
    }
    const data = parsed.data;
    // compute expiresAt if durationMonths provided
    let expires = data.expiresAt || null;
    if (!expires && data.durationMonths) {
        const d = new Date(data.operatingDate);
        d.setMonth(d.getMonth() + data.durationMonths);
        expires = d.toISOString();
    }
    const licenseId = crypto.randomUUID();
    const compactCode = genCompactCode();
    const payload = {
        licenseId,
        compactCode,
        appId: data.appId || null,
        title: data.title,
        organizer: data.organizer,
        year: data.year,
        operatingDate: data.operatingDate,
        environment: data.environment,
        expiresAt: expires,
        licenseType: data.licenseType,
        version: 1,
    };
    const privKey = data.environment === 'production' ? (process.env.PROD_PRIVATE_KEY || '') : (process.env.DEV_PRIVATE_KEY || '');
    if (!privKey) {
        console.error('Private key not found in .env (PROD_PRIVATE_KEY or DEV_PRIVATE_KEY)');
        process.exit(1);
    }
    const signature = signPayload(payload, privKey);
    const offline = createOfflineLicenseCode(payload, signature);
    console.log('--- LICENSE GENERATED ---');
    console.log('licenseId:', licenseId);
    console.log('compactCode:', compactCode);
    console.log('expiresAt:', expires);
    console.log('environment:', data.environment);
    console.log('offlineLicenseCode:', offline);
    console.log('signature:', signature);
    console.log('payload JSON:\n', JSON.stringify(payload, null, 2));
}
main().catch((e) => { console.error(e); process.exit(1); });
