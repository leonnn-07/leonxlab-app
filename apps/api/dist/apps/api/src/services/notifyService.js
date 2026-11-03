"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.orderUrl = orderUrl;
exports.notifyOwnerPaymentProof = notifyOwnerPaymentProof;
exports.notifyLicenseIssued = notifyLicenseIssued;
const config_js_1 = require("../config.js");
/** Calls the in-dyno WhatsApp bot. Failures are logged, never thrown: payments must not depend on WhatsApp. */
async function callBot(path, body, attempts = 3) {
    let lastError = '';
    for (let attempt = 0; attempt < attempts; attempt += 1) {
        try {
            const response = await fetch(`${config_js_1.config.botBaseUrl}${path}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-Internal-Secret': config_js_1.config.internalApiSecret },
                body: JSON.stringify(body),
                signal: AbortSignal.timeout(10_000),
            });
            if (response.ok)
                return true;
            lastError = (await response.text().catch(() => '')) || `HTTP ${response.status}`;
        }
        catch (error) {
            lastError = error instanceof Error ? error.message : String(error);
        }
        if (attempt < attempts - 1)
            await new Promise((resolve) => setTimeout(resolve, 1500 * (attempt + 1)));
    }
    console.error(`[notify] ${path} failed: ${lastError}`);
    return false;
}
function orderUrl(orderId) {
    return `${config_js_1.config.appUrl.replace(/\/$/, '')}/orders/${orderId}`;
}
function notifyOwnerPaymentProof(input) {
    return callBot('/bot/notify-new-payment', { ...input, orderUrl: orderUrl(input.orderId) });
}
function notifyLicenseIssued(input) {
    return callBot('/bot/notify-license', { ...input, orderUrl: orderUrl(input.orderId) });
}
