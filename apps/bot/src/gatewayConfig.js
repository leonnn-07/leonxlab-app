const DEFAULT_PUBLIC_BASE_URL = 'https://lma1s-wa.leonxlab.com';
const DEFAULT_API_BASE = 'https://leonxlab.app';
const DEFAULTS = {
  PORT: '3000',
  LOG_LEVEL: 'warn',
  WA_SESSION_NAME: 'owner',
  WA_AUTH_STORE: 'supabase',
  WA_AUTH_DIR: './.wa-session',
  WA_LEASE_TTL_SECONDS: '30',
  WA_LEASE_RENEW_SECONDS: '10',
  WA_LEASE_POLL_SECONDS: '3',
  RATE_LIMIT_WINDOW_SECONDS: '60',
  RATE_LIMIT_MAX_PER_KEY: '60',
  RATE_LIMIT_MAX_PER_IP: '120',
  SEND_DELAY_MS: '1000',
  MESSAGE_RETENTION_DAYS: '7',
  PUBLIC_BASE_URL: DEFAULT_PUBLIC_BASE_URL,
  API_BASE: DEFAULT_API_BASE,
};

function isPositiveInteger(value) {
  return Number.isInteger(Number(value)) && Number(value) > 0;
}

export function validateGatewayEnv(env = process.env) {
  for (const [key, value] of Object.entries(DEFAULTS)) {
    if (!env[key]) env[key] = value;
  }

  const production = env.NODE_ENV === 'production';
  const required = ['WA_SESSION_NAME', 'WA_GATEWAY_TOKEN', 'ADMIN_TOKEN'];
  if (production) required.push('SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'JWT_SECRET', 'QRIS_STRING');
  const invalid = required.filter((name) => !String(env[name] || '').trim());
  if (production && !env.SUPABASE_DB_URL && !env.DATABASE_URL) invalid.push('SUPABASE_DB_URL or DATABASE_URL');
  if (production && !env.OWNER_NUMBER && !env.OWNER_JID) invalid.push('OWNER_NUMBER or OWNER_JID');
  if (production && env.WA_AUTH_STORE !== 'supabase') invalid.push('WA_AUTH_STORE');

  for (const name of ['WA_GATEWAY_TOKEN', 'ADMIN_TOKEN']) {
    if (String(env[name] || '').length < 32) invalid.push(name);
  }
  if (production && String(env.JWT_SECRET || '').length < 32) invalid.push('JWT_SECRET');
  if (env.WA_GATEWAY_TOKEN && env.WA_GATEWAY_TOKEN === env.ADMIN_TOKEN) invalid.push('ADMIN_TOKEN');
  if (!isPositiveInteger(env.PORT)) invalid.push('PORT');
  for (const name of [
    'WA_LEASE_TTL_SECONDS',
    'WA_LEASE_RENEW_SECONDS',
    'WA_LEASE_POLL_SECONDS',
    'RATE_LIMIT_WINDOW_SECONDS',
    'RATE_LIMIT_MAX_PER_KEY',
    'RATE_LIMIT_MAX_PER_IP',
    'MESSAGE_RETENTION_DAYS',
  ]) {
    if (!isPositiveInteger(env[name])) invalid.push(name);
  }
  if (!Number.isInteger(Number(env.SEND_DELAY_MS)) || Number(env.SEND_DELAY_MS) < 0) invalid.push('SEND_DELAY_MS');
  if (Number(env.WA_LEASE_TTL_SECONDS) <= Number(env.WA_LEASE_RENEW_SECONDS)) {
    invalid.push('WA_LEASE_TTL_SECONDS', 'WA_LEASE_RENEW_SECONDS');
  }
  if (!['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'].includes(env.LOG_LEVEL)) invalid.push('LOG_LEVEL');

  const hasR2Config = ['R2_ACCOUNT_ID', 'R2_BUCKET', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_PUBLIC_URL']
    .some((name) => Boolean(env[name]));
  if (hasR2Config) {
    for (const name of ['R2_ACCOUNT_ID', 'R2_BUCKET', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_PUBLIC_URL']) {
      if (!env[name]) invalid.push(name);
    }
  }

  if (invalid.length) {
    const names = [...new Set(invalid)].sort();
    throw new Error(`Invalid or missing gateway environment variables: ${names.join(', ')}`);
  }

  return {
    port: Number(env.PORT),
    authStore: env.WA_AUTH_STORE,
    authDir: env.WA_AUTH_DIR,
    sessionName: env.WA_SESSION_NAME,
    leaseTtlSeconds: Number(env.WA_LEASE_TTL_SECONDS),
    leaseRenewSeconds: Number(env.WA_LEASE_RENEW_SECONDS),
    leasePollSeconds: Number(env.WA_LEASE_POLL_SECONDS),
    sendDelayMs: Number(env.SEND_DELAY_MS),
    messageRetentionDays: Number(env.MESSAGE_RETENTION_DAYS),
  };
}
