export const otpConfig = {
    gatewayUrl: (process.env.BOT_API_BASE_URL || process.env.WA_GATEWAY_URL || 'http://127.0.0.1:3000').replace(/\/+$/, ''),
    appUrl: process.env.PUBLIC_BASE_URL || process.env.APP_URL || 'https://leonxlab.app',
    internalApiSecret: process.env.WA_GATEWAY_TOKEN || process.env.INTERNAL_API_SECRET || '',
    jwtSecret: process.env.JWT_SECRET || '',
    qrisString: process.env.QRIS_STRING || process.env.VITE_QRIS_STRING || '',
    ownerNumber: process.env.OWNER_NUMBER || String(process.env.OWNER_JID || '').replace(/@.*$/, ''),
};
