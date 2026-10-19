"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.config = void 0;
const dotenv_1 = __importDefault(require("dotenv"));
dotenv_1.default.config();
exports.config = {
    port: Number(process.env.PORT || 3001),
    appUrl: process.env.APP_URL || 'https://leonxlab.app',
    jwtSecret: process.env.JWT_SECRET || 'dev-secret',
    adminEmail: process.env.ADMIN_EMAIL || 'admin@leonxlab.app',
    adminPasswordHash: process.env.ADMIN_PASSWORD_HASH || '$2a$10$Lx0boW6HJxA4z4JTM2nJ5e0jSdK8m9Q3V1yofR1yTd1O77FJMCa7e',
    paymentProvider: process.env.PAYMENT_PROVIDER || '',
    paymentApiKey: process.env.PAYMENT_API_KEY || '',
    whatsappProvider: process.env.WHATSAPP_PROVIDER || '',
    whatsappApiKey: process.env.WHATSAPP_API_KEY || '',
    botNumber: process.env.BOT_NUMBER || process.env.OWNER_NUMBER || '6285921352007',
    ownerNumber: process.env.OWNER_NUMBER || process.env.BOT_NUMBER || '6285921352007',
    paymentTransactionsUrl: process.env.PAYMENT_TRANSACTIONS_URL || 'https://api.gojekapi.com/merchant-analytics/v2/merchants/transactions',
    paymentMerchantId: process.env.PAYMENT_MERCHANT_ID || '',
    paymentBearerToken: process.env.PAYMENT_BEARER_TOKEN || '',
    paymentRefreshCookie: process.env.PAYMENT_REFRESH_COOKIE || '',
    paymentBrowserId: process.env.PAYMENT_BROWSER_ID || '',
    paymentAmountScale: Number(process.env.PAYMENT_AMOUNT_SCALE || 100),
    paymentPollIntervalMs: Number(process.env.PAYMENT_POLL_INTERVAL_MS || 15000),
    paymentHealthIntervalMs: Number(process.env.PAYMENT_HEALTH_INTERVAL_MS || 60000),
    paymentConfigSecret: process.env.PAYMENT_CONFIG_SECRET || '',
    licenseProdPublicKey: process.env.LICENSE_PROD_PUBLIC_KEY || '',
    licenseDevPublicKey: process.env.LICENSE_DEV_PUBLIC_KEY || '',
};
