export const CONNECTION_REPLACED_EXIT_CODE = 44;
export const INITIAL_RECONNECT_DELAY_MS = 2000;
export const MAX_RECONNECT_DELAY_MS = 60_000;

export function disconnectAction(statusCode, reasons) {
  if (statusCode === reasons.connectionReplaced) return 'stop';
  if (statusCode === reasons.loggedOut) return 'manual-pairing';
  if (statusCode === reasons.restartRequired) return 'immediate';
  return 'backoff';
}

export function reconnectDelay(attempt, random = Math.random) {
  const exponent = Math.max(0, Math.min(30, Math.floor(attempt)));
  const base = Math.min(MAX_RECONNECT_DELAY_MS, INITIAL_RECONNECT_DELAY_MS * (2 ** exponent));
  const jitter = 0.9 + (random() * 0.2);
  return Math.min(MAX_RECONNECT_DELAY_MS, Math.round(base * jitter));
}
