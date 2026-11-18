import { randomUUID } from 'node:crypto';
import dotenv from 'dotenv';
import { validateGatewayEnv } from './gatewayConfig.js';

dotenv.config({ path: process.env.ROOT_ENV_FILE || undefined });

const gateway = validateGatewayEnv(process.env);
process.env.WA_INSTANCE_ID = process.env.WA_INSTANCE_ID || randomUUID();
process.env.APP_URL = process.env.PUBLIC_BASE_URL;
process.env.BOT_API_BASE_URL = `http://127.0.0.1:${gateway.port}`;
process.env.MAIN_API_URL = process.env.MAIN_API_URL || process.env.API_BASE || 'https://leonxlab.app';
process.env.INTERNAL_API_SECRET = process.env.WA_GATEWAY_TOKEN;

await import('./baileys.js');
