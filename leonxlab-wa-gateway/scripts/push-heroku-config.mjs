/**
 * Copies the production configuration from the local .ENV file to Heroku Config Vars.
 * Values are read from .ENV at run time; nothing secret is stored in this script.
 * Uses the Heroku Platform API directly (no shell quoting problems with PEM keys / JSON).
 *
 *   node scripts/push-heroku-config.mjs            # dry run: lists which keys would be set
 *   node scripts/push-heroku-config.mjs --apply    # updates app "leonxlab-app" (HEROKU_APP to override)
 *
 * Auth: HEROKU_API_KEY, or the token of the logged-in Heroku CLI (`heroku login`).
 */
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import dotenv from 'dotenv';

const KEYS = [
  'JWT_SECRET', 'APP_URL', 'OWNER_NUMBER', 'BOT_NUMBER', 'CS_WHATSAPP', 'GITHUB_TOKEN', 'BOT_SETUP_KEY',
  'LICENSE_PROD_PRIVATE_KEY', 'LICENSE_PROD_PUBLIC_KEY', 'LICENSE_DEV_PRIVATE_KEY', 'LICENSE_DEV_PUBLIC_KEY',
  'INTERNAL_API_SECRET',
  'PAKASIR_SLUG', 'PAKASIR_API_KEY', 'PAKASIR_WEBHOOK_SECRET', 'PAKASIR_METHOD',
  'SUPABASE_URL', 'SUPABASE_DB_URL', 'SUPABASE_SERVICE_ROLE_KEY',
  'FIREBASE_DATABASE_URL', 'FIREBASE_WEB_API_KEY', 'FIREBASE_SERVICE_ACCOUNT_JSON',
];

const envFile = ['.ENV', '.env'].map((name) => path.resolve(name)).find((file) => fs.existsSync(file));
if (!envFile) throw new Error('.ENV not found');
const values = dotenv.parse(fs.readFileSync(envFile));
const present = KEYS.filter((key) => values[key]);
const missing = KEYS.filter((key) => !values[key]);

console.log(`Will set: ${present.join(', ')}`);
if (missing.length) console.log(`Missing in .ENV (skipped): ${missing.join(', ')}`);

if (process.argv.includes('--apply')) {
  const app = process.env.HEROKU_APP || 'leonxlab-app';
  const token = process.env.HEROKU_API_KEY || execSync('heroku auth:token', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  // Newlines are sent as literal \n escapes; apps/api/src/config.ts turns them back into newlines.
  const body = Object.fromEntries(present.map((key) => [key, values[key].replace(/\r?\n/g, '\\n')]));
  const response = await fetch(`https://api.heroku.com/apps/${app}/config-vars`, {
    method: 'PATCH',
    headers: { Accept: 'application/vnd.heroku+json; version=3', 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    console.error(`Heroku API error ${response.status}: ${(await response.text()).slice(0, 300)}`);
    process.exit(1);
  }
  console.log(`Updated ${present.length} config vars on ${app}. Heroku restarts the dyno automatically.`);
}
