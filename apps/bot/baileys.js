import express from 'express';
import dotenv from 'dotenv';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import qrcodeTerminal from 'qrcode-terminal';
import QRCode from 'qrcode';
import makeWASocket, { DisconnectReason, downloadMediaMessage, makeCacheableSignalKeyStore } from '@whiskeysockets/baileys';
import { buildOwnerNotification, parseApprovalCommand } from './approvalFlow.js';
import { TICKETS_KEY, createAuthKv, useKvAuthState } from './authStore.js';
import { createOutgoingMessageStore } from './outgoingMessageStore.js';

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
app.use(express.json({ limit: '1mb' }));

const port = Number(process.env.PORT || 4002);
const apiBase = process.env.API_BASE || 'http://127.0.0.1:3002';
const internalSecret = process.env.INTERNAL_API_SECRET || '';
const ownerNumber = String(process.env.OWNER_NUMBER || '').replace(/\D/g, '');
const ownerJid = process.env.OWNER_JID || (ownerNumber ? `${ownerNumber}@s.whatsapp.net` : '');
const ownerLid = String(process.env.OWNER_LID || '').trim();
const authDir = process.env.WA_SESSION_DIR || join(process.cwd(), '.wwebjs_auth', 'owner-session-baileys');
// Session + tickets: Postgres (wa_auth) in production so pairing survives restarts, else authDir.
const authKv = createAuthKv(process.env, authDir);

let sock;
let latestQr = '';
let ready = false;
let connectedAt = null;
let reconnectAttempt = 0;
const outgoingMessages = createOutgoingMessageStore({ kv: authKv });

async function sendMessage(jid, content, options) {
  const sent = await sock.sendMessage(jid, content, options);
  try {
    await outgoingMessages.save(sent?.key, sent?.message);
  } catch {
    // Outbox persistence must not break sending; the merchant can poll status instead.
  }
  return sent;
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
    console.error('[bot] cannot load tickets:', error.message);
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
  }).catch((error) => console.error('[bot] cannot persist tickets:', error.message));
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
  ].join('\n') }).catch((error) => console.error('[bot] auto-reply failed:', error.message));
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

function requireInternal(req, res, next) {
  if (!internalSecret || req.get('x-internal-secret') !== internalSecret) return res.status(403).json({ ok: false, message: 'Forbidden' });
  return next();
}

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
  const kind = content.imageMessage ? 'image' : content.videoMessage ? 'video' : textOf(content).trim() ? 'text' : null;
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
    const buffer = await downloadMediaMessage({ ...message, message: content }, 'buffer', {}, { reuploadRequest: sock.updateMediaMessage });
    const originalCaption = (kind === 'image' ? content.imageMessage.caption : content.videoMessage.caption) || '';
    const caption = [
      `📩 #${id} dari ${from}`,
      originalCaption ? `“${originalCaption}”` : '',
      `Balas: #${id} pesan Anda (atau reply pesan ini)`,
    ].filter(Boolean).join('\n');
    const payload = kind === 'image'
      ? { image: buffer, caption }
      : { video: buffer, caption, mimetype: content.videoMessage.mimetype || 'video/mp4' };
    const sent = await sendMessage(ownerJid, payload);
    if (sent?.key?.id) forwardedKeys.set(sent.key.id, id);
    saveTickets();
  } catch (error) {
    console.error('[bot] forward failed:', error.message);
    await sendMessage(ownerJid, { text: `📩 #${id} dari ${from} mengirim ${kind === 'image' ? 'gambar' : 'video'}, tetapi gagal diteruskan (${error.message}).` }).catch(() => undefined);
  }
}

async function handleMessage(message) {
  const jid = message.key.remoteJid;
  if (!jid || message.key.fromMe) return;
  if (jid.endsWith('@g.us') || jid === 'status@broadcast' || jid.endsWith('@newsletter')) return;
  const content = unwrap(message);
  if (content.protocolMessage || content.reactionMessage || content.senderKeyDistributionMessage && Object.keys(content).length === 1) return;
  if (isOwner(message)) return handleOwnerMessage(message, content);
  console.log(`[bot] customer message (${Object.keys(content)[0] || 'unknown'}) from ${jid}`);
  return forwardCustomerMessage(message, content);
}

// ── connection ───────────────────────────────────────────────────────────────

async function connect() {
  const { state, saveCreds } = await useKvAuthState(authKv);
  sock = makeWASocket({
    auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys) },
    getMessage: async (key) => outgoingMessages.get(key),
    printQRInTerminal: false,
    browser: ['LeonXLab', 'Chrome', '1.0.0'],
  });
  sock.ev.on('creds.update', () => saveCreds().catch((error) => console.error('[bot] cannot persist creds:', error.message)));
  sock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      latestQr = qr;
      qrcodeTerminal.generate(qr, { small: true });
    }
    if (connection === 'open') {
      ready = true;
      latestQr = '';
      connectedAt = new Date().toISOString();
      reconnectAttempt = 0;
      console.log('[bot] WhatsApp connected');
    }
    if (connection === 'close') {
      ready = false;
      const code = lastDisconnect?.error?.output?.statusCode;
      console.error(`[bot] WhatsApp connection closed (code=${code ?? 'n/a'}): ${lastDisconnect?.error?.message || 'unknown reason'}`);
      if (code === DisconnectReason.loggedOut) {
        // Session revoked from the phone: wipe it and start over with a fresh QR (tickets are kept).
        reconnectAttempt = 0;
        authKv.clearAuth()
          .catch((error) => console.error('[bot] cannot clear session:', error.message))
          .finally(() => setTimeout(() => connect().catch((error) => console.error('[bot] reconnect failed', error)), 2000));
        return;
      }
      // Back off (2s, 4s, ... 30s) so an unreachable WhatsApp does not turn into a tight reconnect loop.
      reconnectAttempt += 1;
      const delay = Math.min(30_000, 2000 * reconnectAttempt);
      setTimeout(() => connect().catch((error) => console.error('[bot] reconnect failed', error)), delay);
    }
  });
  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    for (const message of messages) {
      if (message.key.fromMe) outgoingMessages.save(message.key, message.message);
    }
    if (type !== 'notify') return;
    for (const message of messages) {
      try {
        await handleMessage(message);
      } catch (error) {
        console.error('[bot] message handling failed:', error.message);
      }
    }
  });
}

// ── HTTP ─────────────────────────────────────────────────────────────────────

app.get('/bot/health', (_req, res) => res.json({ ok: true, ready, provider: 'baileys' }));
app.get('/bot/status', (_req, res) => res.json({ ok: true, ready, provider: 'baileys', connectedAt, pairing: Boolean(latestQr) }));

app.get('/bot/qr', requireInternal, (_req, res) => res.json({ ok: true, ready, qr: latestQr || null, connectedAt }));
app.get('/bot/qr.png', requireInternal, async (_req, res) => {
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
  if (!ready || !ownerJid) return res.status(503).json({ ok: false, message: 'WhatsApp bot belum siap' });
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
  if (!ready) return res.status(503).json({ ok: false, message: 'WhatsApp bot belum siap' });
  const { orderId, waNumber, customerName, productName, compactCode, expiresAt, amount, provider, orderUrl, kind } = req.body || {};
  const amountText = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(amount || 0));
  const expiry = expiresAt ? new Date(expiresAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : 'Tanpa batas';
  let lines;
  if (kind === 'license-manager') {
    lines = ['✅ Langganan License Manager aktif', `Account ID: *${compactCode}*`, `Aktif hingga: ${expiry}`, '', `API key & detail: ${orderUrl}`, 'Dokumentasi: https://leonxlab.app/docs/license-manager'];
  } else if (kind === 'releasehub') {
    lines = ['✅ ReleaseHub aktif', `Project ID: *${compactCode}*`, `Aktif hingga: ${expiry}`, '', `API key & detail: ${orderUrl}`, 'Dokumentasi: https://leonxlab.app/docs/releasehub'];
  } else {
    lines = [`✅ Pembayaran ${productName || 'DonasiX3'} diterima`, `Acara: ${customerName || '-'}`, '', 'Kode lisensi Anda:', `*${compactCode}*`, `Berlaku hingga: ${expiry}`, '', `Detail pesanan: ${orderUrl}`];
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
    console.error('[bot] license message to customer failed:', error.message);
  }
  try {
    if (ownerJid) {
      await sendMessage(ownerJid, { text: `💰 Lunas via ${provider}: ${productName || '-'} · ${customerName || '-'} — ${amountText}\nOrder: ${orderId}\nKode: ${compactCode}` });
      results.owner = true;
    }
  } catch (error) {
    results.owner = false;
    console.error('[bot] owner notification failed:', error.message);
  }
  return res.json({ ok: true, ...results });
});

app.post('/bot/send', requireInternal, async (req, res) => {
  if (!ready) return res.status(503).json({ ok: false, message: 'WhatsApp bot belum siap' });
  try {
    await sendMessage(req.body.jid, { text: String(req.body.text || '') });
    return res.json({ ok: true });
  } catch (error) {
    return res.status(500).json({ ok: false, message: error.message });
  }
});

app.post('/api/send-otp', requireInternal, async (req, res) => {
  if (!ready) return res.status(503).json({ ok: false, message: 'Layanan WhatsApp sedang tidak terhubung. Coba beberapa saat lagi.' });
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
    console.error('[bot] OTP send failed:', error.message);
    return res.status(500).json({ ok: false, message: error.message });
  }
});

app.listen(port, () => {
  console.log(`Baileys bot service listening on http://localhost:${port} (session store: ${authKv.kind})`);
  if (!internalSecret) console.error('[bot] INTERNAL_API_SECRET is empty: every internal route (QR, OTP, notifications) will answer 403.');
  if (process.env.NODE_ENV === 'production' && authKv.kind !== 'postgres') {
    console.error('[bot] WARNING: production but the WhatsApp session is NOT stored in Postgres; it will be lost on every dyno restart. Set SUPABASE_DB_URL (or a postgres:// DATABASE_URL).');
  }
  start();
});

/** Opens the session store and connects; retried so a database hiccup at boot does not leave the bot offline. */
async function start(attempt = 1) {
  try {
    await authKv.init();
    await loadTickets();
    await connect();
  } catch (error) {
    const delay = Math.min(60_000, 2000 * attempt);
    console.error(`[bot] startup failed (attempt ${attempt}), retrying in ${delay / 1000}s:`, error.message);
    setTimeout(() => start(attempt + 1), delay);
  }
}
