import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import { join } from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import QRCode from 'qrcode';
import NodeCache from 'node-cache';
import makeWASocket, { DisconnectReason, downloadMediaMessage, makeCacheableSignalKeyStore } from '@whiskeysockets/baileys';
import { otpRoutes } from '../../api/src/routes/otp.js';
import { buildOwnerNotification, parseApprovalCommand } from './approvalFlow.js';
import { TICKETS_KEY, createAuthKv, useKvAuthState } from './authStore.js';
import { createOutgoingMessageStore } from './outgoingMessageStore.js';
import { createIncomingMediaToR2 } from './incomingMediaToR2.js';
import { createLocalSessionLease, createSupabaseSessionLease } from './sessionLease.js';
import { CONNECTION_REPLACED_EXIT_CODE, disconnectAction, reconnectDelay } from './reconnectPolicy.js';
import { createRateLimitedSendQueue } from './writeQueue.js';
import pino from 'pino';
import { createSafeBaileysLogger, installSafeConsoleLogging, jidType } from './safeLogging.js';
import { createGatewayHealthRouter } from './gatewayHealth.js';
import { createTokenGuard } from './tokenAuth.js';

installSafeConsoleLogging();

/**
 * LeonXLab WhatsApp service (Baileys), running on the customer-service number.
 *
 * - Sends OTP codes, payment/license notifications.
 * - Owner commands: "acc <orderId>" approves an order; "payment <field> <value>" updates GoPay tokens.
 * - Customer images/videos are forwarded to the owner with a short ticket id. The owner answers with
 *   "#ID pesan" (or by replying to the forwarded message) and the bot sends the answer to the customer.
 *
 * Every HTTP route except /bot/health and /bot/status requires the internal secret.
 */

dotenv.config({ path: process.env.ROOT_ENV_FILE || undefined });

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: false }));
const allowedOrigins = new Set(String(process.env.ALLOWED_ORIGINS || '').split(',').map((origin) => origin.trim()).filter(Boolean));
app.use(cors({
  origin: (origin, callback) => callback(null, !origin || allowedOrigins.has(origin)),
  credentials: true,
}));
app.use(express.json({ limit: '8mb' }));
app.use(cookieParser());

const port = Number(process.env.PORT || 3000);
const apiBase = process.env.MAIN_API_URL || process.env.API_BASE || 'https://leonxlab.app';
const internalSecret = process.env.WA_GATEWAY_TOKEN || process.env.INTERNAL_API_SECRET || '';
const adminToken = process.env.ADMIN_TOKEN || '';
app.use(createGatewayHealthRouter(() => ({ ready, connectionState })));
const ownerNumber = String(process.env.OWNER_NUMBER || '').replace(/\D/g, '');
const ownerJid = process.env.OWNER_JID || (ownerNumber ? `${ownerNumber}@s.whatsapp.net` : '');
const ownerLid = String(process.env.OWNER_LID || '').trim();
const authDir = process.env.WA_AUTH_DIR || process.env.WA_SESSION_DIR || join(process.cwd(), '.wa-session');
// Session + tickets: Supabase in production so pairing survives restarts, else authDir.
const authKv = createAuthKv(process.env, authDir);
const sessionLease = authKv.kind === 'supabase'
  ? createSupabaseSessionLease({
    client: authKv.client,
    sessionId: authKv.sessionId,
    lockedBy: `${process.env.WA_INSTANCE_ID || 'local'}:${randomUUID()}`,
    ttlSeconds: Number(process.env.WA_LEASE_TTL_SECONDS || 30),
  })
  : createLocalSessionLease();

let sock;
let latestQr = '';
let ready = false;
let connectedAt = null;
let connectionState = 'starting';
let lastConnectionError = null;
let socketGeneration = 0;
let reconnectTimer = null;
let reconnectAttempt = 0;
let leaseRenewTimer = null;
let resetInProgress = false;
let authStoreReady = false;
let leaseHeld = false;
let shuttingDown = false;
let shutdownPromise = null;
let httpServer;
const messageCache = new NodeCache({ stdTTL: 60 * 60, checkperiod: 10 * 60, useClones: false });
const msgRetryCounterCache = new NodeCache({ stdTTL: 60 * 60, checkperiod: 10 * 60 });
const baileysLogger = createSafeBaileysLogger(pino({ level: process.env.LOG_LEVEL || 'warn' }));
const outgoingMessages = createOutgoingMessageStore({
  kv: authKv,
  ttlMs: Number(process.env.MESSAGE_RETENTION_DAYS || 7) * 24 * 60 * 60 * 1000,
});
const sendQueue = createRateLimitedSendQueue({ spacingMs: Number(process.env.SEND_DELAY_MS || 1000) });
const uploadIncomingMedia = createIncomingMediaToR2({
  downloadMediaMessage,
  reuploadRequest: (...args) => sock.updateMediaMessage(...args),
});

function messageCacheKey(key) {
  if (!key?.id) return '';
  return `${key.remoteJid || ''}|${key.participant || ''}|${key.id}`;
}

function cacheMessage(message) {
  const key = messageCacheKey(message?.key);
  if (key && message.message) messageCache.set(key, message.message);
}

async function sendMessage(jid, content, options) {
  return sendQueue.send(jid, async () => {
    if (!leaseHeld || shuttingDown) {
      throw Object.assign(new Error('WhatsApp session lease is not active.'), { status: 503 });
    }
    try {
      const sent = await sock.sendMessage(jid, content, options);
      cacheMessage(sent);
      try {
        await outgoingMessages.save(sent?.key, sent?.message);
      } catch (error) {
        console.warn('[bot] outgoing message persistence failed', {
          jidType: jidType(jid),
          messageId: sent?.key?.id || 'unknown',
          result: 'persist-failed',
          errorName: error?.name || 'Error',
        });
      }
      console.info('[bot] WhatsApp message send', {
        jidType: jidType(jid),
        messageId: sent?.key?.id || 'unknown',
        result: 'sent',
      });
      return sent;
    } catch (error) {
      console.warn('[bot] WhatsApp message send', {
        jidType: jidType(jid),
        messageId: options?.messageId || 'unknown',
        result: 'failed',
        errorName: error?.name || 'Error',
      });
      throw error;
    }
  });
}

// ── ticket store (forwarded customer media → customer chat) ────────────────

const tickets = new Map(); // id -> { jid, name, at }
const forwardedKeys = new Map(); // forwarded message id (owner chat) -> ticket id

async function loadTickets() {
  try {
    const raw = (await authKv.getMany([TICKETS_KEY])).get(TICKETS_KEY);
    if (!raw) return; // first run
    const data = JSON.parse(raw);
    for (const [id, value] of Object.entries(data.tickets || {})) tickets.set(id, value);
    for (const [key, id] of Object.entries(data.forwarded || {})) forwardedKeys.set(key, id);
  } catch (error) {
    console.error('[bot] cannot load tickets', { errorName: error?.name || 'Error' });
  }
}

let ticketSave = Promise.resolve();
let ticketSavePending = false;

/** Writes are queued one at a time; calls made while a write is queued share the next snapshot. */
function saveTickets() {
  if (ticketSavePending) return;
  ticketSavePending = true;
  ticketSave = ticketSave.then(async () => {
    ticketSavePending = false;
    // Keep the most recent 500 tickets.
    const entries = [...tickets.entries()].slice(-500);
    const keep = new Set(entries.map(([id]) => id));
    const forwarded = Object.fromEntries([...forwardedKeys.entries()].filter(([, id]) => keep.has(id)).slice(-1000));
    await authKv.setMany([[TICKETS_KEY, JSON.stringify({ tickets: Object.fromEntries(entries), forwarded })]]);
  }).catch((error) => console.error('[bot] cannot persist tickets', { errorName: error?.name || 'Error' }));
}

function ticketFor(jid, name, phone = '') {
  for (const [id, ticket] of tickets) {
    if (ticket.jid === jid) {
      ticket.name = name || ticket.name;
      ticket.phone = phone || ticket.phone || '';
      ticket.at = new Date().toISOString();
      return id;
    }
  }
  let id;
  do id = randomBytes(2).toString('hex').toUpperCase(); while (tickets.has(id));
  tickets.set(id, { jid, name: name || '', phone, at: new Date().toISOString(), autoReplyAt: null });
  return id;
}

const AUTO_REPLY_EVERY_MS = 6 * 60 * 60 * 1000;
const siteUrl = (process.env.APP_URL || 'https://leonxlab.app').replace(/\/$/, '');

/** One acknowledgement per conversation every 6 hours, so customers know the message arrived. */
async function acknowledge(id, jid, name) {
  const ticket = tickets.get(id);
  if (!ticket) return;
  const last = ticket.autoReplyAt ? Date.parse(ticket.autoReplyAt) : 0;
  if (Date.now() - last < AUTO_REPLY_EVERY_MS) return;
  ticket.autoReplyAt = new Date().toISOString();
  saveTickets();
  await sendMessage(jid, { text: [
    `Halo${name ? ` ${name}` : ''}, terima kasih sudah menghubungi LeonXLab.`,
    'Pesan Anda sudah kami terima dan akan dibalas oleh tim CS secepatnya.',
    '',
    `Cek status pesanan & lisensi: ${siteUrl}/orders`,
    `Status layanan: ${siteUrl}/status`,
  ].join('\n') }).catch((error) => console.error('[bot] auto-reply failed', { errorName: error?.name || 'Error' }));
}

// ── helpers ──────────────────────────────────────────────────────────────────

function isOwnerJid(jid) {
  const normalized = String(jid || '').split(':')[0];
  if (!normalized) return false;
  return Boolean(
    (ownerLid && normalized.startsWith(ownerLid)) ||
    (ownerJid && normalized === ownerJid) ||
    (ownerNumber && normalized.endsWith('@s.whatsapp.net') && normalized.replace(/@.*/, '').replace(/\D/g, '').endsWith(ownerNumber)),
  );
}

/**
 * Newer WhatsApp accounts chat through anonymous "@lid" ids. Baileys then exposes the real phone
 * number as senderPn / participantPn, so owner detection and display use whichever is present.
 */
function phoneJidOf(message) {
  const key = message.key || {};
  for (const candidate of [key.senderPn, key.participantPn, key.remoteJid]) {
    if (candidate && String(candidate).includes('@s.whatsapp.net')) return String(candidate).split(':')[0];
  }
  return '';
}

function isOwner(message) {
  return isOwnerJid(message.key?.remoteJid) || isOwnerJid(phoneJidOf(message));
}

function toJid(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  const normalized = digits.startsWith('0') ? `62${digits.slice(1)}` : digits.startsWith('8') ? `62${digits}` : digits;
  return `${normalized}@s.whatsapp.net`;
}

function displayNumber(jid, phoneJid = '') {
  const source = phoneJid || jid;
  const user = String(source || '').split('@')[0].split(':')[0];
  return String(source).endsWith('@s.whatsapp.net') ? `+${user}` : `${user} (ID WhatsApp)`;
}

const requireInternal = createTokenGuard(internalSecret, { allowInternalHeader: true });
const requireAdminToken = createTokenGuard(adminToken);

async function apiRequest(path, options = {}) {
  const response = await fetch(`${apiBase}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', 'X-Internal-Secret': internalSecret, ...(options.headers || {}) },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`${body.error || body.message || 'API request failed'} [${response.status}]`);
  return body;
}

/** Unwraps ephemeral / view-once containers to the real message content. */
function unwrap(message) {
  let content = message?.message || {};
  for (let i = 0; i < 4; i += 1) {
    const inner = content.ephemeralMessage?.message || content.viewOnceMessage?.message || content.viewOnceMessageV2?.message
      || content.viewOnceMessageV2Extension?.message || content.documentWithCaptionMessage?.message;
    if (!inner) break;
    content = inner;
  }
  return content;
}

function textOf(content) {
  return content.conversation || content.extendedTextMessage?.text || content.imageMessage?.caption || content.videoMessage?.caption || '';
}

// ── owner commands ───────────────────────────────────────────────────────────

async function approve(orderId, jid) {
  try {
    let id = orderId;
    if (!id) {
      const orders = await apiRequest('/api/orders');
      id = orders.find((order) => order.status === 'PAYMENT_SUBMITTED')?.id;
    }
    if (!id) return sendMessage(jid, { text: 'Tidak ada order PAYMENT_SUBMITTED yang menunggu approval.' });
    const result = await apiRequest(`/api/orders/${encodeURIComponent(id)}/approve`, { method: 'POST' });
    return sendMessage(jid, { text: `✅ Order di-approve.\nOrder: ${result.orderId}\nKode: ${result.compactCode || '-'}` });
  } catch (error) {
    return sendMessage(jid, { text: `❌ Gagal approve order: ${error.message}` });
  }
}

async function replyToCustomer(ticketId, text, ownerChat) {
  const ticket = tickets.get(ticketId);
  if (!ticket) return sendMessage(ownerChat, { text: `❌ Tiket #${ticketId} tidak ditemukan.` });
  await sendMessage(ticket.jid, { text });
  ticket.at = new Date().toISOString();
  // The owner answered, so the next customer message within 6 hours needs no automatic acknowledgement.
  ticket.autoReplyAt = ticket.at;
  saveTickets();
  return sendMessage(ownerChat, { text: `✅ Terkirim ke #${ticketId} ${ticket.name ? `(${ticket.name}) ` : ''}${displayNumber(ticket.jid, ticket.phone)}` });
}

async function handleOwnerMessage(message, content) {
  const jid = message.key.remoteJid;
  const text = textOf(content).trim();
  if (!text) return;

  // Reply by quoting a forwarded message.
  const quotedId = content.extendedTextMessage?.contextInfo?.stanzaId;
  if (quotedId && forwardedKeys.has(quotedId)) return replyToCustomer(forwardedKeys.get(quotedId), text, jid);

  // "#ID pesan"
  const reply = text.match(/^#([0-9A-F]{4})\s+([\s\S]+)$/i);
  if (reply) return replyToCustomer(reply[1].toUpperCase(), reply[2].trim(), jid);

  const approval = parseApprovalCommand(text);
  if (approval.approved) return approve(approval.orderId, jid);

  const tokenMatch = text.match(/^payment\s+(bearer|refresh|merchant|browser)\s+([\s\S]+)$/i);
  if (tokenMatch) {
    const field = tokenMatch[1].toLowerCase();
    const key = field === 'bearer' ? 'bearerToken' : field === 'refresh' ? 'refreshCookie' : field === 'merchant' ? 'merchantId' : 'browserId';
    try {
      await apiRequest('/api/admin/payment-integration/internal', { method: 'PUT', headers: { 'x-payment-config-secret': process.env.PAYMENT_CONFIG_SECRET || '' }, body: JSON.stringify({ [key]: tokenMatch[2].trim() }) });
      return sendMessage(jid, { text: `✅ Payment ${field} diperbarui.` });
    } catch (error) {
      return sendMessage(jid, { text: `❌ Gagal memperbarui payment ${field}: ${error.message}` });
    }
  }

  const help = ['Perintah owner:', '• #ID pesan → balas pelanggan', '• balas (reply) pesan terusan → balas pelanggan', '• acc <orderId> → setujui order', '• payment bearer|refresh|merchant|browser <nilai>'].join('\n');
  if (/^(help|bantuan)$/i.test(text)) return sendMessage(jid, { text: help });
  return sendMessage(jid, { text: `Pesan tidak dikenali sebagai perintah. Untuk membalas pelanggan tulis #ID pesan, atau reply pesan terusan.\n\n${help}` });
}

/**
 * Customer text, images and videos are forwarded to the owner with a ticket id, and the customer
 * gets an acknowledgement. Stickers, voice notes, reactions and other types are not forwarded.
 */
async function forwardCustomerMessage(message, content) {
  if (!ownerJid) return;
  const kind = content.imageMessage ? 'image' : content.videoMessage ? 'video' : content.audioMessage ? 'audio' : textOf(content).trim() ? 'text' : null;
  if (!kind) return;
  const jid = message.key.remoteJid;
  const phone = phoneJidOf(message);
  const id = ticketFor(jid, message.pushName || '', phone);
  const from = `${message.pushName ? `${message.pushName} ` : ''}${displayNumber(jid, phone)}`;
  await acknowledge(id, jid, message.pushName || '');

  if (kind === 'text') {
    const sent = await sendMessage(ownerJid, { text: [`📩 #${id} dari ${from}`, `“${textOf(content).trim()}”`, `Balas: #${id} pesan Anda (atau reply pesan ini)`].join('\n') });
    if (sent?.key?.id) forwardedKeys.set(sent.key.id, id);
    saveTickets();
    return;
  }
  try {
    const uploaded = await uploadIncomingMedia({ ...message, message: content }, kind);
    if (uploaded.status === 'skipped') {
      const sent = await sendMessage(ownerJid, { text: `📩 #${id} dari ${from} mengirim video lebih dari 15 MB. Upload R2 dilewati.` });
      if (sent?.key?.id) forwardedKeys.set(sent.key.id, id);
      saveTickets();
      return;
    }
    const originalCaption = kind === 'image' ? content.imageMessage.caption || '' : kind === 'video' ? content.videoMessage.caption || '' : '';
    const caption = [
      `📩 #${id} dari ${from}`,
      originalCaption ? `“${originalCaption}”` : '',
      `Media: ${uploaded.url}`,
      `Balas: #${id} pesan Anda (atau reply pesan ini)`,
    ].filter(Boolean).join('\n');
    const payload = kind === 'image'
      ? { image: uploaded.buffer, caption, mimetype: 'image/jpeg' }
      : kind === 'video'
        ? { video: uploaded.buffer, caption, mimetype: 'video/mp4' }
        : { text: caption };
    const sent = await sendMessage(ownerJid, payload);
    if (sent?.key?.id) forwardedKeys.set(sent.key.id, id);
    saveTickets();
  } catch (error) {
    console.error('[bot] forward failed', { errorName: error?.name || 'Error' });
    await sendMessage(ownerJid, { text: `📩 #${id} dari ${from} mengirim ${kind === 'image' ? 'gambar' : 'video'}, tetapi gagal diteruskan (${error.message}).` }).catch(() => undefined);
  }
}

function formatCurrency(value, currency = 'IDR') {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency, maximumFractionDigits: 0 }).format(Number(value || 0));
}

function publicProductName(slug, name) {
  return slug === 'donasix3' ? 'Fabiola' : name || slug || 'Produk';
}

function customerMenu() {
  return [
    'Menu mandiri LeonXLab',
    '• pesanan — cek riwayat/status pesanan',
    '• lisensi — lihat lisensi dan akun aktif',
    '• unduh [slug] [password] — minta link unduhan produk yang dimiliki',
    '• konsol [releasehub|license-manager|lxpay|lxotp] — lihat akun layanan',
    '• bantuan — tampilkan menu ini',
  ].join('\n');
}

function normalizedWhatsappPhone(message) {
  const candidate = phoneJidOf(message);
  const digits = String(candidate || '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.startsWith('0') ? `62${digits.slice(1)}` : digits.startsWith('8') ? `62${digits}` : digits;
}

async function customerSummary(phone) {
  return apiRequest(`/api/customers/internal/whatsapp/${encodeURIComponent(phone)}`);
}

function serviceConsoleMessage(data, service) {
  const consoles = data.consoles || {};
  const activity = data.activity || {};
  const links = {
    releasehub: { name: 'ReleaseHub', href: `${siteUrl}/console/releasehub`, rows: consoles.releaseHub || [], key: 'projectId' },
    'license-manager': { name: 'License Manager', href: `${siteUrl}/docs/license-manager`, rows: consoles.licenseManager || [], key: 'accountId' },
    lxpay: { name: 'LxPay', href: `${siteUrl}/lxpay`, rows: consoles.lxpay || [], key: 'merchantId' },
    lxotp: { name: 'LxOTP', href: `${siteUrl}/console/otp`, rows: consoles.lxotp || [], key: 'accountId' },
  };
  const selected = service ? [links[service]].filter(Boolean) : Object.values(links);
  if (!selected.length) return 'Layanan tidak dikenal. Pilih releasehub, license-manager, lxpay, atau lxotp.';
  const lines = ['Konsol layanan Anda'];
  for (const entry of selected) {
    lines.push('', `${entry.name} · ${entry.href}`);
    if (!entry.rows.length) {
      lines.push('Belum ada akun aktif untuk nomor WhatsApp ini.');
      continue;
    }
    for (const row of entry.rows.slice(0, 5)) {
      const status = row.status || 'unknown';
      const expiresAt = row.expiresAt ? ` · berlaku s.d. ${new Date(row.expiresAt).toLocaleDateString('id-ID')}` : '';
      const balance = row.balance !== undefined ? ` · saldo ${formatCurrency(row.balance)}` : '';
      lines.push(`• ${row.name || entry.name}: ${row[entry.key]} · ${status}${expiresAt}${balance}`);
    }
    if (entry.name === 'ReleaseHub') {
      const projectIds = new Set(entry.rows.map((row) => row.projectId));
      const versions = (activity.releaseHubVersions || []).filter((row) => projectIds.has(row.projectId)).slice(0, 5);
      if (versions.length) lines.push('Versi: ' + versions.map((row) => `${row.version} (${row.channel}/${row.status})`).join(', '));
    }
    if (entry.name === 'LxPay') {
      const transactions = activity.lxpayTransactions || [];
      if (transactions.length) lines.push('Transaksi: ' + transactions.slice(0, 5).map((row) => `${String(row.reference).slice(0, 12)} ${row.status} ${formatCurrency(row.amount)}`).join(' · '));
      const withdrawals = activity.lxpayWithdrawals || [];
      if (withdrawals.length) lines.push('Penarikan: ' + withdrawals.slice(0, 3).map((row) => `${String(row.reference).slice(0, 12)} ${row.status} ${formatCurrency(row.amount)}`).join(' · '));
    }
    if (entry.name === 'LxOTP') {
      const orders = activity.lxotpOrders || [];
      if (orders.length) lines.push('Order OTP: ' + orders.slice(0, 5).map((row) => `${String(row.reference).slice(0, 12)} ${row.serviceCode} ${row.status} ${formatCurrency(row.price)}`).join(' · '));
      const topups = activity.lxotpTopups || [];
      if (topups.length) lines.push('Top up: ' + topups.slice(0, 3).map((row) => `${String(row.reference).slice(0, 12)} ${row.status} ${formatCurrency(row.amount)}`).join(' · '));
    }
  }
  return lines.join('\n');
}

async function handleCustomerCommand(message, content) {
  const raw = textOf(content).trim();
  const text = raw.replace(/^[/!]/, '').trim();
  const [commandRaw = '', ...args] = text.split(/\s+/);
  const command = commandRaw.toLowerCase();
  const aliases = new Map([
    ['menu', 'menu'], ['bantuan', 'menu'], ['help', 'menu'], ['0', 'menu'],
    ['pesanan', 'orders'], ['order', 'orders'], ['orders', 'orders'], ['1', 'orders'],
    ['lisensi', 'licenses'], ['license', 'licenses'], ['licenses', 'licenses'], ['2', 'licenses'],
    ['unduh', 'download'], ['download', 'download'], ['3', 'download'],
    ['konsol', 'console'], ['console', 'console'], ['4', 'console'],
    ['releasehub', 'releasehub'], ['license-manager', 'license-manager'], ['lxpay', 'lxpay'], ['lxotp', 'lxotp'],
    ['fabiola', 'fabiola'],
  ]);
  const action = aliases.get(command);
  if (!action) return false;
  const jid = message.key.remoteJid;
  if (action === 'menu') {
    await sendMessage(jid, { text: customerMenu() });
    return true;
  }
  const phone = normalizedWhatsappPhone(message);
  if (!/^62[1-9]\d{7,11}$/.test(phone)) {
    await sendMessage(jid, { text: 'Nomor WhatsApp tidak terbaca. Gunakan chat pribadi dari nomor yang dipakai saat membeli atau menerima produk.' });
    return true;
  }
  try {
    const data = await customerSummary(phone);
    if (action === 'orders') {
      const orders = data.orders || [];
      const lines = ['Riwayat pesanan Anda'];
      if (!orders.length) lines.push('Belum ada pesanan untuk nomor WhatsApp ini.');
      for (const order of orders.slice(0, 10)) {
        const status = order.status === 'PAID' ? 'Lunas' : order.status === 'WAITING_PAYMENT' ? 'Menunggu pembayaran' : order.status === 'PAYMENT_SUBMITTED' ? 'Menunggu verifikasi' : order.status;
        lines.push(`• ${publicProductName(order.productSlug, order.productName)} · ${status} · ${formatCurrency(order.total, order.currency)} · ${String(order.id).slice(0, 8)}`);
      }
      await sendMessage(jid, { text: lines.join('\n') });
      return true;
    }
    if (action === 'licenses' || action === 'fabiola') {
      const items = (data.items || []).filter((item) => action !== 'fabiola' || item.productSlug === 'donasix3');
      const lines = [action === 'fabiola' ? 'Lisensi Fabiola Anda' : 'Lisensi dan akses Anda'];
      if (!items.length) lines.push('Belum ada lisensi atau akses yang ditetapkan untuk nomor WhatsApp ini.');
      for (const item of items.slice(0, 12)) {
        const expires = item.expiresAt ? ` · sampai ${new Date(item.expiresAt).toLocaleDateString('id-ID')}` : '';
        lines.push(`• ${publicProductName(item.productSlug, item.productName)} · ${item.status} · ${item.identifier}${expires}`);
      }
      await sendMessage(jid, { text: lines.join('\n') });
      return true;
    }
    if (action === 'download') {
      const slugRaw = String(args[0] || '').toLowerCase();
      const slug = ['fabiola', 'donasi', 'donasix3'].includes(slugRaw) ? 'donasix3' : slugRaw;
      if (!slug) {
        const downloads = data.downloads || [];
        await sendMessage(jid, { text: downloads.length
          ? `Produk yang dapat diunduh:\n${downloads.map((item) => `• ${publicProductName(item.slug, item.name)} — ketik: unduh ${item.slug}`).join('\n')}`
          : 'Belum ada produk unduhan yang terkait dengan lisensi aktif Anda.' });
        return true;
      }
      const ticket = await apiRequest('/api/downloads/whatsapp/ticket', {
        method: 'POST',
        body: JSON.stringify({ phone, slug, password: args.slice(1).join(' ') || undefined }),
      });
      const url = /^https?:\/\//i.test(ticket.url) ? ticket.url : `${siteUrl}${ticket.url}`;
      await sendMessage(jid, { text: `Link unduhan ${publicProductName(slug, slug)} (sekali pakai, berlaku ${ticket.expiresIn || 60} detik):\n${url}` });
      return true;
    }
    const service = action === 'console' ? String(args[0] || '').toLowerCase() : action;
    await sendMessage(jid, { text: serviceConsoleMessage(data, service) });
    return true;
  } catch (error) {
    await sendMessage(jid, { text: `❌ Tidak dapat memproses permintaan: ${error.message}` });
    return true;
  }
}

async function handleMessage(message) {
  const jid = message.key.remoteJid;
  if (!jid || message.key.fromMe) return;
  if (jid.endsWith('@g.us') || jid === 'status@broadcast' || jid.endsWith('@newsletter')) return;
  const content = unwrap(message);
  if (content.protocolMessage || content.reactionMessage || content.senderKeyDistributionMessage && Object.keys(content).length === 1) return;
  if (isOwner(message)) return handleOwnerMessage(message, content);
  if (await handleCustomerCommand(message, content)) return;
  console.info('[bot] inbound customer message', {
    messageType: Object.keys(content)[0] || 'unknown',
    jidType: jidType(jid),
    messageId: message.key?.id || 'unknown',
  });
  return forwardCustomerMessage(message, content);
}

// ── connection ───────────────────────────────────────────────────────────────

function scheduleReconnect(generation, immediateDelay) {
  if (generation !== socketGeneration || reconnectTimer || shuttingDown || !leaseHeld) return;
  const delay = immediateDelay === undefined ? reconnectDelay(reconnectAttempt++) : immediateDelay;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    if (generation !== socketGeneration) return;
    connect().catch((error) => console.error('[bot] reconnect failed', { errorName: error?.name || 'Error' }));
  }, delay);
}

async function connect() {
  if (shuttingDown || !leaseHeld) return;
  const generation = ++socketGeneration;
  const previousSock = sock;
  sock = undefined;
  previousSock?.end(new Error('Replacing previous WhatsApp socket'));
  connectionState = 'connecting';
  let authState;
  try {
    authState = await useKvAuthState(authKv);
  } catch (error) {
    if (generation === socketGeneration) {
      connectionState = 'session-error';
      lastConnectionError = error?.name || 'Error';
    }
    throw error;
  }
  if (generation !== socketGeneration || shuttingDown || !leaseHeld) return;
  const { state, saveCreds } = authState;
  const currentSock = makeWASocket({
    auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys) },
    getMessage: async (key) => messageCache.get(messageCacheKey(key)) || outgoingMessages.get(key),
    msgRetryCounterCache,
    logger: baileysLogger,
    printQRInTerminal: false,
    browser: ['LeonXLab', 'Chrome', '1.0.0'],
  });
  sock = currentSock;
  currentSock.ev.on('creds.update', async () => {
    if (generation !== socketGeneration) return;
    try {
      await saveCreds();
    } catch (error) {
      console.error('[bot] cannot persist creds', { errorName: error?.name || 'Error' });
    }
  });
  currentSock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
    if (generation !== socketGeneration) return;
    if (qr) {
      latestQr = qr;
      connectionState = 'qr';
      lastConnectionError = null;
    }
    if (connection === 'open') {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
      reconnectAttempt = 0;
      ready = true;
      latestQr = '';
      connectedAt = new Date().toISOString();
      connectionState = 'open';
      lastConnectionError = null;
      console.log('[bot] WhatsApp connected');
    }
    if (connection === 'close') {
      ready = false;
      latestQr = '';
      connectionState = 'closed';
      lastConnectionError = lastDisconnect?.error?.name || null;
      const code = lastDisconnect?.error?.output?.statusCode;
      const action = disconnectAction(code, DisconnectReason);
      if (sock === currentSock) sock = undefined;
      if (action === 'stop') {
        console.error('[bot] WhatsApp connection was replaced; automatic reconnect is disabled');
        void shutdown('connection-replaced', { exitCode: CONNECTION_REPLACED_EXIT_CODE });
        return;
      }
      if (action === 'manual-pairing') {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
        socketGeneration += 1;
        connectionState = 'pairing-required';
        void (async () => {
          try {
            await authKv.flushWrites();
            await authKv.clearAuth();
            console.error('[bot] WhatsApp logged out; auth cleared, manual pairing is required');
          } catch (error) {
            connectionState = 'pairing-required-error';
            console.error('[bot] logged-out auth clear failed; manual pairing is required', { errorName: error?.name || 'Error' });
          }
        })();
        return;
      }
      if (action === 'immediate') {
        scheduleReconnect(generation, 0);
        return;
      }
      scheduleReconnect(generation);
    }
  });
  currentSock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (generation !== socketGeneration) return;
    for (const message of messages) {
      cacheMessage(message);
      if (message.key.fromMe) {
        try {
          await outgoingMessages.save(message.key, message.message);
        } catch (error) {
          console.warn('[bot] outgoing message persistence failed', {
            jidType: jidType(message.key.remoteJid),
            messageId: message.key.id || 'unknown',
            result: 'persist-failed',
            errorName: error?.name || 'Error',
          });
        }
      }
    }
    if (type !== 'notify') return;
    for (const message of messages) {
      try {
        await handleMessage(message);
      } catch (error) {
        console.error('[bot] message handling failed', { errorName: error?.name || 'Error' });
      }
    }
  });
}

async function regenerateQr() {
  if (!authStoreReady) throw Object.assign(new Error('Penyimpanan sesi WhatsApp belum siap.'), { status: 503 });
  if (!leaseHeld || shuttingDown) throw Object.assign(new Error('WhatsApp session lease tidak aktif.'), { status: 503 });
  if (ready) throw Object.assign(new Error('WhatsApp sudah terhubung.'), { status: 409 });
  if (resetInProgress) throw Object.assign(new Error('Permintaan QR baru sedang diproses.'), { status: 409 });

  resetInProgress = true;
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  const previousSock = sock;
  socketGeneration += 1;
  sock = undefined;
  ready = false;
  latestQr = '';
  connectedAt = null;
  connectionState = 'resetting';
  lastConnectionError = null;

  try {
    previousSock?.end(new Error('WhatsApp pairing reset requested'));
    await authKv.clearAuth();
    await connect();
  } catch (error) {
    connectionState = 'reset-failed';
    lastConnectionError = error?.name || 'Error';
    throw error;
  } finally {
    resetInProgress = false;
  }
}

// ── HTTP ─────────────────────────────────────────────────────────────────────

app.get('/bot/health', requireInternal, (_req, res) => res.json({ ok: true, ready, provider: 'baileys' }));
app.get('/bot/status', requireInternal, (_req, res) => res.json({
  ok: true,
  ready,
  provider: 'baileys',
  connectedAt,
  pairing: Boolean(latestQr),
  connectionState,
}));

app.use('/api/otp', otpRoutes);

app.get('/bot/qr', requireAdminToken, (_req, res) => res.json({ ok: true, ready, qr: latestQr || null, connectedAt, connectionState, lastConnectionError }));
app.post('/bot/qr/regenerate', requireAdminToken, async (_req, res) => {
  try {
    await regenerateQr();
    return res.status(202).json({ ok: true, regenerating: true });
  } catch (error) {
    const status = Number(error.status) || 500;
    console.error('[bot] cannot regenerate WhatsApp QR', { errorName: error?.name || 'Error' });
    return res.status(status).json({ ok: false, message: error.message || 'Gagal membuat QR baru.' });
  }
});
app.get('/bot/qr.png', requireAdminToken, async (_req, res) => {
  if (!latestQr) return res.status(204).send();
  try {
    const image = await QRCode.toBuffer(latestQr, { type: 'png', width: 420, margin: 2 });
    res.set('Content-Type', 'image/png');
    res.set('Cache-Control', 'no-store');
    return res.send(image);
  } catch (error) {
    return res.status(500).json({ ok: false, message: error.message });
  }
});

app.post('/bot/notify-new-payment', requireInternal, async (req, res) => {
  if (!ready || !leaseHeld || !ownerJid) return res.status(503).json({ ok: false, message: 'gateway standby' });
  const { orderId, customerName, amount, proofUrl, productName, orderUrl } = req.body || {};
  try {
    const text = buildOwnerNotification({ orderId, customerName: customerName || 'Customer', amount: Number(amount || 0), proofUrl, productName, orderUrl });
    await sendMessage(ownerJid, { text });
    return res.json({ ok: true, sent: true, orderId });
  } catch (error) {
    return res.status(500).json({ ok: false, message: error.message });
  }
});

app.post('/bot/notify-license', requireInternal, async (req, res) => {
  if (!ready || !leaseHeld) return res.status(503).json({ ok: false, message: 'gateway standby' });
  const { orderId, waNumber, customerName, productName, compactCode, expiresAt, amount, provider, orderUrl, kind } = req.body || {};
  const amountText = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(amount || 0));
  const expiry = expiresAt ? new Date(expiresAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : 'Tanpa batas';
  let lines;
  if (kind === 'license-manager') {
    lines = ['✅ Langganan License Manager aktif', `Account ID: *${compactCode}*`, `Aktif hingga: ${expiry}`, '', `API key & detail: ${orderUrl}`, 'Dokumentasi: https://leonxlab.app/docs/license-manager'];
  } else if (kind === 'releasehub') {
    lines = ['✅ ReleaseHub aktif', `Project ID: *${compactCode}*`, `Aktif hingga: ${expiry}`, '', `API key & detail: ${orderUrl}`, 'Dokumentasi: https://leonxlab.app/docs/releasehub'];
  } else {
    lines = [`✅ Pembayaran ${productName || 'Fabiola'} diterima`, `Acara: ${customerName || '-'}`, '', 'Kode lisensi Anda:', `*${compactCode}*`, `Berlaku hingga: ${expiry}`, '', `Detail pesanan: ${orderUrl}`];
  }
  const results = {};
  try {
    const customerJid = toJid(waNumber);
    if (customerJid) {
      await sendMessage(customerJid, { text: lines.join('\n') });
      results.customer = true;
    }
  } catch (error) {
    results.customer = false;
    console.error('[bot] license message to customer failed', { errorName: error?.name || 'Error' });
  }
  try {
    if (ownerJid) {
      await sendMessage(ownerJid, { text: `💰 Lunas via ${provider}: ${productName || '-'} · ${customerName || '-'} — ${amountText}\nOrder: ${orderId}\nKode: ${compactCode}` });
      results.owner = true;
    }
  } catch (error) {
    results.owner = false;
    console.error('[bot] owner notification failed', { errorName: error?.name || 'Error' });
  }
  return res.json({ ok: true, ...results });
});

app.post('/bot/notify-lxpay', requireInternal, async (req, res) => {
  if (!ready || !leaseHeld) return res.status(503).json({ ok: false, message: 'gateway standby' });
  const { reference, merchantName, merchantWa, amount, amountWithCode, uniqueCode, netAmount, paidAt } = req.body || {};
  const rupiah = (v) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(v || 0));
  let results = {};
  try {
    if (ownerJid) {
      await sendMessage(ownerJid, { text: [
        `💸 LxPay lunas: ${merchantName || '-'} — ${rupiah(amountWithCode)}`,
        `Ref: *${reference}*`,
        `Tagihan: ${rupiah(amount)} (kode unik ${uniqueCode ?? '-'})`,
        `Saldo merchant +${rupiah(netAmount)}`,
        paidAt ? `Dibayar: ${new Date(paidAt).toLocaleString('id-ID')}` : '',
      ].filter(Boolean).join('\n') });
      results.owner = true;
    }
  } catch (error) {
    results.owner = false;
    console.error('[bot] lxpay owner notification failed', { errorName: error?.name || 'Error' });
  }
  const merchantJid = toJid(merchantWa);
  if (merchantJid) {
    try {
      await sendMessage(merchantJid, { text: [
        '✅ Pembayaran LxPay diterima',
        `Ref: *${reference}*`,
        `Masuk: ${rupiah(netAmount)}`,
        '',
        'Cek dashboard: https://leonxlab.app/lxpay',
        'Dokumentasi: https://leonxlab.app/docs/lxpay',
      ].join('\n') });
      results.merchant = true;
    } catch (error) {
      results.merchant = false;
      console.error('[bot] lxpay merchant notification failed', { errorName: error?.name || 'Error' });
    }
  }
  return res.json({ ok: true, ...results });
});

app.post('/bot/send', requireInternal, async (req, res) => {
  if (!ready || !leaseHeld) return res.status(503).json({ ok: false, message: 'gateway standby' });
  try {
    await sendMessage(req.body.jid, { text: String(req.body.text || '') });
    return res.json({ ok: true });
  } catch (error) {
    return res.status(500).json({ ok: false, message: error.message });
  }
});

app.post('/api/send-otp', requireInternal, async (req, res) => {
  if (!ready || !leaseHeld) return res.status(503).json({ ok: false, message: 'gateway standby' });
  const phone = String(req.body?.phone || '').replace(/\D/g, '');
  const otp = String(req.body?.otp || '').trim();
  if (!phone || !otp) return res.status(400).json({ ok: false, message: 'Nomor dan OTP wajib diisi' });
  // Callers that own the wording (the LxOTP service) pass a ready-to-send `text`; fall back to the
  // built-in sentence so the plain store OTP flow keeps working unchanged.
  const text = String(req.body?.text || '').trim() || `Kode OTP LeonXLab Anda: *${otp}*. Berlaku 5 menit. Jangan berikan kode ini kepada siapa pun.`;
  try {
    await sendMessage(toJid(phone), { text });
    return res.json({ ok: true, message: 'OTP terkirim via WhatsApp.' });
  } catch (error) {
    console.error('[bot] OTP send failed', { errorName: error?.name || 'Error' });
    return res.status(500).json({ ok: false, message: 'WhatsApp message could not be sent.' });
  }
});

httpServer = app.listen(port, '0.0.0.0', () => {
  console.log(`WhatsApp gateway listening on port ${port} (session store: ${authKv.kind})`);
  start();
});

function wait(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function acquireLeaseBeforeConnecting() {
  let waitingLogged = false;
  while (!shuttingDown) {
    try {
      if (await sessionLease.acquireOrRenew()) {
        leaseHeld = true;
        connectionState = 'lease-held';
        console.info('[bot] WhatsApp session lease acquired');
        return true;
      }
      if (!waitingLogged) {
        console.info('[bot] another process holds the WhatsApp session lease; waiting');
        waitingLogged = true;
      }
      connectionState = 'waiting-for-lease';
    } catch (error) {
      console.error('[bot] session lease acquisition failed', { errorName: error?.name || 'Error' });
      connectionState = 'lease-error';
    }
    await wait(Number(process.env.WA_LEASE_POLL_SECONDS || 3) * 1000);
  }
  return false;
}

function scheduleLeaseRenewal() {
  clearTimeout(leaseRenewTimer);
  if (shuttingDown || !leaseHeld) return;
  leaseRenewTimer = setTimeout(async () => {
    leaseRenewTimer = null;
    if (shuttingDown || !leaseHeld) return;
    try {
      if (!await sessionLease.acquireOrRenew()) {
        throw new Error('lease ownership was lost');
      }
      scheduleLeaseRenewal();
    } catch (error) {
      console.error('[bot] session lease renewal failed; stopping WhatsApp sends', { errorName: error?.name || 'Error' });
      leaseHeld = false;
      ready = false;
      connectionState = 'lease-lost';
      await shutdown('lease-lost', { exitCode: 1 });
    }
  }, Number(process.env.WA_LEASE_RENEW_SECONDS || 10) * 1000);
  leaseRenewTimer.unref?.();
}

async function shutdown(signal, { exitCode = 0 } = {}) {
  if (shutdownPromise) return shutdownPromise;
  shuttingDown = true;
  ready = false;
  connectionState = 'stopping';
  clearTimeout(reconnectTimer);
  reconnectTimer = null;
  clearTimeout(leaseRenewTimer);
  leaseRenewTimer = null;
  const deadline = setTimeout(() => {
    console.error('[bot] graceful shutdown exceeded 20 seconds');
    process.exit(1);
  }, 20_000);

  shutdownPromise = (async () => {
    console.info(`[bot] ${signal}; closing WhatsApp and flushing session writes`);
    if (httpServer?.listening) {
      await new Promise((resolve) => httpServer.close(resolve));
    }
    const previousSock = sock;
    sock = undefined;
    socketGeneration += 1;
    previousSock?.end(new Error(`WhatsApp bot stopping: ${signal}`));
    try {
      await sendQueue.flush();
      await ticketSave;
      await authKv.flushWrites();
    } catch (error) {
      console.error('[bot] session write flush failed', { errorName: error?.name || 'Error' });
      exitCode = 1;
    }
    try {
      await sessionLease.release();
      leaseHeld = false;
    } catch (error) {
      console.error('[bot] session lease release failed', { errorName: error?.name || 'Error' });
      exitCode = 1;
    }
    clearTimeout(deadline);
    process.exit(exitCode);
  })();
  return shutdownPromise;
}

process.on('SIGTERM', () => { void shutdown('SIGTERM'); });
process.on('SIGINT', () => { void shutdown('SIGINT'); });

/** Opens the session store and connects; retried so a database hiccup at boot does not leave the bot offline. */
async function start(attempt = 1) {
  try {
    if (!leaseHeld) {
      const acquired = await acquireLeaseBeforeConnecting();
      if (!acquired) return;
      scheduleLeaseRenewal();
    }
    await authKv.init();
    authStoreReady = true;
    await loadTickets();
    await connect();
  } catch (error) {
    connectionState = 'startup-error';
    lastConnectionError = error?.name || 'Error';
    const delay = Math.min(60_000, 2000 * attempt);
    console.error('[bot] startup failed; retrying', {
      attempt,
      retryInSeconds: delay / 1000,
      errorName: error?.name || 'Error',
    });
    setTimeout(() => start(attempt + 1), delay);
  }
}
