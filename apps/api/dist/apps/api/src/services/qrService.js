"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.makeDynamicQris = makeDynamicQris;
exports.qrDataUrl = qrDataUrl;
const qrcode_1 = __importDefault(require("qrcode"));
const config_js_1 = require("../config.js");
function crc16(value) {
    let crc = 0xffff;
    for (const char of value) {
        crc ^= char.charCodeAt(0) << 8;
        for (let bit = 0; bit < 8; bit += 1)
            crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
    return crc.toString(16).toUpperCase().padStart(4, '0');
}
/** Turns the merchant's static GoPay QRIS into a dynamic QRIS with a fixed amount (tag 54). */
function makeDynamicQris(amount, baseQris = config_js_1.config.qrisString) {
    const withoutCrc = baseQris.replace(/6304[0-9A-F]{4}$/i, '');
    const dynamicBase = withoutCrc.replace('010211', '010212');
    const amountText = String(Math.round(amount));
    const amountTag = `54${String(amountText.length).padStart(2, '0')}${amountText}`;
    const countryIndex = dynamicBase.indexOf('5802ID');
    if (countryIndex < 0)
        throw new Error('QRIS tidak memiliki Tag 58 Country Code');
    const payload = `${dynamicBase.slice(0, countryIndex)}${amountTag}${dynamicBase.slice(countryIndex)}`;
    const crcPayload = `${payload}6304`;
    return `${crcPayload}${crc16(crcPayload)}`;
}
/** Renders a QR payload as an inline SVG data URL (no third-party QR image service). */
async function qrDataUrl(payload) {
    const svg = await qrcode_1.default.toString(payload, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', width: 320 });
    return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}
