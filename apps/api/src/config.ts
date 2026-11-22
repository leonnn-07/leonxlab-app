import dotenv from 'dotenv';

dotenv.config();

const pem = (value: string | undefined) => (value || '').replace(/\\n/g, '\n').trim();
const isProduction = process.env.NODE_ENV === 'production';

export const config = {
  port: Number(process.env.PORT || 3001),
  isProduction,
  appUrl: process.env.APP_URL || 'https://leonxlab.app',
  jwtSecret: process.env.JWT_SECRET || 'dev-secret',
  /** Shared service credential used only for server-to-server WhatsApp calls. */
  internalApiSecret: process.env.INTERNAL_API_SECRET || process.env.WA_GATEWAY_TOKEN || '',
  adminEmail: process.env.ADMIN_EMAIL || 'admin@leonxlab.app',
  /** Recipient for owner-facing emails (daily digest, gateway alerts). */
  ownerEmail: process.env.OWNER_EMAIL || process.env.ADMIN_EMAIL || 'admin@leonxlab.app',
  adminPasswordHash: process.env.ADMIN_PASSWORD_HASH || '$2a$10$Lx0boW6HJxA4z4JTM2nJ5e0jSdK8m9Q3V1yofR1yTd1O77FJMCa7e',
  whatsappProvider: process.env.WHATSAPP_PROVIDER || '',
  whatsappApiKey: process.env.WHATSAPP_API_KEY || '',
  botNumber: process.env.BOT_NUMBER || process.env.OWNER_NUMBER || '6285921352007',
  ownerNumber: process.env.OWNER_NUMBER || process.env.BOT_NUMBER || '6285921352007',
  waGatewayUrl: (process.env.WA_GATEWAY_URL || process.env.BOT_API_BASE_URL || process.env.BOT_API_BASE
    || (isProduction ? 'https://lma1s-wa.leonxlab.com' : 'http://127.0.0.1:4002')).replace(/\/+$/, ''),
  waGatewayToken: process.env.WA_GATEWAY_TOKEN || process.env.INTERNAL_API_SECRET || '',
  waGatewayAdminToken: process.env.WA_GATEWAY_ADMIN_TOKEN || '',
  botBaseUrl: (process.env.WA_GATEWAY_URL || process.env.BOT_API_BASE_URL || process.env.BOT_API_BASE
    || (isProduction ? 'https://lma1s-wa.leonxlab.com' : 'http://127.0.0.1:4002')).replace(/\/+$/, ''),
  /** Customer-service WhatsApp shown on the site (the number the bot runs on). */
  csWhatsapp: process.env.CS_WHATSAPP || '6285117571834',
  /** Lets the owner open the WhatsApp pairing QR before admin OTP login works. */
  botSetupKey: process.env.BOT_SETUP_KEY || '',

  // ── Pakasir (primary payment gateway, API v2) ─────────────────────────────
  pakasirBaseUrl: process.env.PAKASIR_BASE_URL || 'https://app.pakasir.com',
  pakasirSlug: process.env.PAKASIR_SLUG || '',
  pakasirApiKey: process.env.PAKASIR_API_KEY || '',
  pakasirWebhookSecret: process.env.PAKASIR_WEBHOOK_SECRET || '',
  pakasirMethod: process.env.PAKASIR_METHOD || 'qris',
  /** Sandbox transactions are only accepted when explicitly allowed (or outside production). */
  pakasirAllowSandbox: process.env.PAKASIR_ALLOW_SANDBOX === '1' || !isProduction,
  pakasirReconcileIntervalMs: Number(process.env.PAKASIR_RECONCILE_INTERVAL_MS || 30_000),

  // ── GoPay merchant polling (fallback payment) ─────────────────────────────
  paymentTransactionsUrl: process.env.PAYMENT_TRANSACTIONS_URL || 'https://api.gojekapi.com/merchant-analytics/v2/merchants/transactions',
  paymentMerchantId: process.env.PAYMENT_MERCHANT_ID || '',
  paymentBearerToken: process.env.PAYMENT_BEARER_TOKEN || '',
  paymentRefreshCookie: process.env.PAYMENT_REFRESH_COOKIE || '',
  paymentBrowserId: process.env.PAYMENT_BROWSER_ID || '',
  paymentAmountScale: Number(process.env.PAYMENT_AMOUNT_SCALE || 100),
  paymentPollIntervalMs: Number(process.env.PAYMENT_POLL_INTERVAL_MS || 15000),
  paymentHealthIntervalMs: Number(process.env.PAYMENT_HEALTH_INTERVAL_MS || 60000),
  paymentConfigSecret: process.env.PAYMENT_CONFIG_SECRET || '',
  qrisString: process.env.QRIS_STRING || process.env.VITE_QRIS_STRING || '00020101021126610014COM.GO-JEK.WWW01189360091436097590840210G6097590840303UMI51440014ID.CO.QRIS.WWW0215ID10264815910670303UMI5204573453033605802ID5925www.LeonXLab.app, Softwar6015JAKARTA SELATAN61051219062070703A016304B822',
  // ── LxPay gateway (provider keys; a provider is only selectable once configured here) ──
  lxpayProviders: {
    midtrans: process.env.LXPAY_MIDTRANS_SERVER_KEY || '',
    duitku: (process.env.LXPAY_DUITKU_MERCHANT_CODE && process.env.LXPAY_DUITKU_API_KEY) || '',
    xendit: process.env.LXPAY_XENDIT_SECRET_KEY || '',
    doku: (process.env.LXPAY_DOKU_CLIENT_ID && process.env.LXPAY_DOKU_SECRET_KEY) || '',
    ipaymu: (process.env.LXPAY_IPAYMU_API_KEY && process.env.LXPAY_IPAYMU_VA) || '',
    faspay: (process.env.LXPAY_FASPAY_USER_ID && process.env.LXPAY_FASPAY_PASSWORD) || '',
    fasypay: (process.env.LXPAY_FASYPAY_MERCHANT_ID && process.env.LXPAY_FASYPAY_SECRET) || '',
  },

  // ── Transactional email (Resend SMTP): OTP backup + invoices ───────────────
  // From-addresses are fixed in emailService (otp@ / notification@id.leonxlab.com).
  smtpHost: process.env.SMTP_HOST || '',
  smtpPort: Number(process.env.SMTP_PORT || 465),
  smtpSecure: (process.env.SMTP_SECURE || 'true') !== 'false',
  smtpUser: process.env.SMTP_USER || '',
  smtpPass: process.env.SMTP_PASS || '',

  // ── License signing (Ed25519). Private keys live only on the server. ──────
  licenseProdPrivateKey: pem(process.env.LICENSE_PROD_PRIVATE_KEY),
  licenseDevPrivateKey: pem(process.env.LICENSE_DEV_PRIVATE_KEY),
  licenseProdPublicKey: pem(process.env.LICENSE_PROD_PUBLIC_KEY),
  licenseDevPublicKey: pem(process.env.LICENSE_DEV_PUBLIC_KEY),

  // ── Supabase ──────────────────────────────────────────────────────────────
  supabaseUrl: (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/$/, ''),
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '',
  supabaseStorageBucket: process.env.SUPABASE_STORAGE_BUCKET || 'payment-proofs',
  keepAliveIntervalMs: Number(process.env.KEEPALIVE_INTERVAL_MS || 24 * 60 * 60 * 1000),

  // ── Firebase (DonasiX3 realtime input ↔ output) ───────────────────────────
  firebaseDatabaseUrl: (process.env.FIREBASE_DATABASE_URL || 'https://leonxlab-default-rtdb.asia-southeast1.firebasedatabase.app').replace(/\/$/, ''),
  firebaseWebApiKey: process.env.FIREBASE_WEB_API_KEY || '',
  firebaseServiceAccountJson: process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '',
};
