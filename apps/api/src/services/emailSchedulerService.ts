import { randomUUID } from 'node:crypto';
import { getDb } from '@database/connection';
import { config } from '../config.js';
import { emailConfigured, sendInvoiceReminderEmail, sendRenewalReminderEmail, sendDailyDigestEmail, sendWaGatewayAlertEmail } from './emailService.js';

/**
 * Time-based email jobs (renewal reminders, unpaid-order nudges, daily owner digest,
 * WhatsApp gateway outage alerts). Every send is recorded in reminder_sends so a job
 * that runs twice never emails the same recipient twice for the same milestone.
 */
async function once(entityType: string, entityId: string, kind: string, send: () => Promise<{ ok: boolean }>) {
  if (!emailConfigured()) return;
  const db = getDb();
  try {
    await db.run('INSERT INTO reminder_sends (id, entityType, entityId, kind, sentAt) VALUES (?, ?, ?, ?, ?)', [randomUUID(), entityType, entityId, kind, new Date().toISOString()]);
    const result = await send();
    if (!result.ok) {
      // Not delivered: clear the marker so the next tick can retry.
      await db.run('DELETE FROM reminder_sends WHERE entityType = ? AND entityId = ? AND kind = ?', [entityType, entityId, kind]);
    }
  } catch (error) {
    // The unique index lost the race: another run already sent it.
    if (!String((error as Error)?.message || '').includes('UNIQUE')) {
      console.error('[email-scheduler] once() failed:', error instanceof Error ? error.message : error);
    }
  }
}

const RECIPIENT_FALLBACK_DOMAIN = /(wa\.)?leonxlab\.(app|com)$/;

/** A real inbox we may email — skips legacy synthetic addresses and database-identity placeholders. */
function isEmailable(email?: string | null): email is string {
  return Boolean(email) && !RECIPIENT_FALLBACK_DOMAIN.test(String(email).split('@')[1] || '');
}

const DAY_MS = 86_400_000;

async function sendRenewalReminders() {
  const db = getDb();
  const soon = new Date(Date.now() + 7 * DAY_MS).toISOString();
  const rows = await db.all(
    `SELECT accountId, name, waNumber, expiresAt, lastOrderId FROM lm_accounts
     WHERE status = 'active' AND expiresAt > ? AND expiresAt < ?`, [new Date().toISOString(), soon],
  );
  const rhRows = await db.all(
    `SELECT projectId, name, waNumber, expiresAt, lastOrderId FROM rh_projects
     WHERE status = 'active' AND expiresAt > ? AND expiresAt < ?`, [new Date().toISOString(), soon],
  );
  for (const account of [...rows, ...rhRows]) {
    const order = account.lastOrderId ? await db.get('SELECT email FROM orders WHERE id = ?', [account.lastOrderId]) : null;
    const user = account.waNumber ? await db.get("SELECT email FROM users WHERE phone = ? OR phone = ?", [account.waNumber, `+${account.waNumber}`]) : null;
    const email = (order?.email && isEmailable(order.email) && order.email) || (isEmailable(user?.email) && user.email) || null;
    if (!email) continue;
    const daysLeft = Math.max(0, Math.ceil((Date.parse(account.expiresAt) - Date.now()) / DAY_MS));
    if (![7, 1].includes(daysLeft)) continue;
    const kind = daysLeft === 7 ? 'renew-7d' : 'renew-1d';
    const entityType = rows.includes(account) ? 'lm_account' : 'rh_project';
    await once(entityType, account[entityType === 'lm_account' ? 'accountId' : 'projectId'], kind, () =>
      sendRenewalReminderEmail({
        to: email,
        customerName: account.name || 'Pelanggan',
        productName: entityType === 'lm_account' ? 'License Manager' : 'ReleaseHub',
        identifier: account[entityType === 'lm_account' ? 'accountId' : 'projectId'],
        expiresAt: account.expiresAt,
        daysLeft,
      }));
  }
}

async function sendUnpaidOrderReminders() {
  const db = getDb();
  // Orders created 15–20 minutes ago whose payment window has not closed yet.
  const from = new Date(Date.now() - 20 * 60_000).toISOString();
  const until = new Date(Date.now() - 15 * 60_000).toISOString();
  const rows = await db.all(
    `SELECT o.id, o.total, o.email, o.paymentExpiresAt, p.name AS productName
     FROM orders o LEFT JOIN products p ON p.id = o.productId
     WHERE o.status = 'WAITING_PAYMENT' AND o.email IS NOT NULL AND o.createdAt BETWEEN ? AND ?`, [from, until],
  );
  for (const order of rows) {
    if (!isEmailable(order.email)) continue;
    await once('order', order.id, 'invoice-reminder-15m', () =>
      sendInvoiceReminderEmail({
        to: order.email,
        orderId: order.id,
        productName: order.productName || 'pesanan Anda',
        total: Number(order.total || 0),
        payUrl: `${config.appUrl.replace(/\/$/, '')}/orders/${order.id}`,
        expiresAt: order.paymentExpiresAt || null,
      }));
  }
}

async function sendDailyDigest() {
  const db = getDb();
  const today = new Date().toISOString().slice(0, 10);
  await once('system', today, 'daily-digest', async () => {
    if (!config.ownerEmail) return { ok: false };
    const paidToday = await db.get(
      "SELECT COUNT(*) AS count, COALESCE(SUM(paymentAmount), 0) AS total FROM orders WHERE status = 'PAID' AND paidAt >= ?", [`${today}T00:00:00.000Z`],
    );
    const waiting = await db.get("SELECT COUNT(*) AS count FROM orders WHERE status = 'WAITING_PAYMENT'");
    const expired = await db.get("SELECT COUNT(*) AS count FROM orders WHERE status = 'EXPIRED' AND updatedAt >= ?", [`${today}T00:00:00.000Z`]);
    const newUsers = await db.get('SELECT COUNT(*) AS count FROM users WHERE createdAt >= ?', [`${today}T00:00:00.000Z`]);
    const result = await sendDailyDigestEmail({
      to: config.ownerEmail,
      date: today,
      stats: [
        { label: 'Pesanan lunas', value: `${Number(paidToday?.count || 0)} (${Number(paidToday?.total || 0).toLocaleString('id-ID')} IDR)` },
        { label: 'Menunggu pembayaran', value: String(waiting?.count || 0) },
        { label: 'Kadaluarsa hari ini', value: String(expired?.count || 0) },
        { label: 'Pengguna baru', value: String(newUsers?.count || 0) },
      ],
    });
    return { ok: result.ok };
  });
}

let lastAlertAt = 0;

/** Called from the auth WhatsApp send path; alerts the owner at most once per 6 hours. */
export function alertWaGatewayDown(reason: string) {
  const now = Date.now();
  if (!emailConfigured() || !config.ownerEmail || now - lastAlertAt < 6 * 3600_000) return;
  lastAlertAt = now;
  void sendWaGatewayAlertEmail({ to: config.ownerEmail, reason }).catch(() => { });
}

async function runTick() {
  try {
    await sendRenewalReminders();
    await sendUnpaidOrderReminders();
    // Digest once per hour; the reminder_sends marker keeps it to one send per day.
    const minute = new Date().getUTCHours();
    if (minute === 1) await sendDailyDigest();
  } catch (error) {
    console.error('[email-scheduler] tick failed:', error instanceof Error ? error.message : error);
  }
}

let timer: NodeJS.Timeout | null = null;

/** Starts the hourly email job loop (skipped when email is not configured). */
export function startEmailScheduler() {
  if (!emailConfigured() || timer) return;
  void runTick();
  timer = setInterval(() => void runTick(), 60 * 60_000);
  timer.unref?.();
  console.log('[email-scheduler] started (hourly ticks)');
}
