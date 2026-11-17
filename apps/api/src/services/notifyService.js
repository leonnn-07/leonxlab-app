import { config } from '../config.js';
import { requestWaGateway } from './waGatewayClient.js';
/** Calls the in-dyno WhatsApp bot. Failures are logged, never thrown: payments must not depend on WhatsApp. */
async function callBot(path, body, attempts = 3) {
    let lastError = '';
    for (let attempt = 0; attempt < attempts; attempt += 1) {
        try {
            await requestWaGateway(path, {
                method: 'POST',
                body,
                timeoutMs: 10_000,
            });
            return true;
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
export function orderUrl(orderId) {
    return `${config.appUrl.replace(/\/$/, '')}/orders/${orderId}`;
}
export function notifyOwnerPaymentProof(input) {
    return callBot('/bot/notify-new-payment', { ...input, orderUrl: orderUrl(input.orderId) });
}
export function notifyLicenseIssued(input) {
    return callBot('/bot/notify-license', { ...input, orderUrl: orderUrl(input.orderId) });
}
