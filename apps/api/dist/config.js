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
    licenseProdPublicKey: process.env.LICENSE_PROD_PUBLIC_KEY || '',
    licenseDevPublicKey: process.env.LICENSE_DEV_PUBLIC_KEY || '',
};
