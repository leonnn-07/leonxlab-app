import express from 'express';
import dotenv from 'dotenv';
import qrcodeTerminal from 'qrcode-terminal';
import QRCode from 'qrcode';
import makeWASocket, { DisconnectReason, useMultiFileAuthState } from '@whiskeysockets/baileys';
import { buildOwnerNotification, parseApprovalCommand } from './approvalFlow.js';
import { join } from 'node:path';

dotenv.config({ path: process.env.ROOT_ENV_FILE || undefined });
const app = express();
app.use(express.json());
const port = Number(process.env.PORT || 4002);
const apiBase = process.env.API_BASE || 'http://127.0.0.1:3002';
const ownerNumber = String(process.env.OWNER_NUMBER || '').replace(/\D/g, '');
const ownerJid = process.env.OWNER_JID || (ownerNumber ? `${ownerNumber}@s.whatsapp.net` : '');
const ownerLid = String(process.env.OWNER_LID || '').trim();
const authDir = process.env.WA_SESSION_DIR || join(process.cwd(), '.wwebjs_auth', 'owner-session-baileys');
let sock;
let latestQr = '';
let ready = false;

function isOwner(jid) {
  const normalized = String(jid || '').split(':')[0];
  return Boolean((ownerLid && normalized === ownerLid) || (ownerJid && normalized === ownerJid) || (ownerNumber && normalized.replace(/\D/g, '').endsWith(ownerNumber)));
}

async function apiRequest(path, options = {}) {
  const response = await fetch(`${apiBase}${path}`, { ...options, headers: { 'Content-Type': 'application/json', ...(options.headers || {}) } });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`${body.error || body.message || 'API request failed'} [${response.status}]`);
  return body;
}

async function approve(orderId, jid) {
  try {
    let id = orderId;
    if (!id) {
      const orders = await apiRequest('/api/orders');
      id = orders.find((order) => order.status === 'PAYMENT_SUBMITTED')?.id;
    }
    if (!id) return sock.sendMessage(jid, { text: 'Tidak ada order PAYMENT_SUBMITTED yang menunggu approval.' });
    const order = await apiRequest(`/api/orders/${encodeURIComponent(id)}`);
    if (order.status === 'PAID' && order.licenseCode) return sock.sendMessage(jid, { text: `Order sudah di-approve. License tersedia di website: ${order.licenseCode}` });
    const result = await apiRequest(`/api/orders/${encodeURIComponent(order.id)}/approve`, { method: 'POST' });
    return sock.sendMessage(jid, { text: `✅ Order berhasil di-approve.\nOrder ID: ${order.id}\nLicense tersedia di website: ${result.compactCode || '-'}` });
  } catch (error) {
    return sock.sendMessage(jid, { text: `❌ Gagal approve order: ${error.message}` });
  }
}

async function handleMessage(message) {
  const jid = message.key.remoteJid;
  if (!jid || message.key.fromMe) return;
  const text = message.message?.conversation || message.message?.extendedTextMessage?.text || '';
  if (!text.trim() || !isOwner(jid)) return;
  const approval = parseApprovalCommand(text);
  if (approval.approved) return approve(approval.orderId, jid);
  const tokenMatch = text.match(/^payment\s+(bearer|refresh|merchant|browser)\s+([\s\S]+)$/i);
  if (tokenMatch) {
    const field = tokenMatch[1].toLowerCase();
    const key = field === 'bearer' ? 'bearerToken' : field === 'refresh' ? 'refreshCookie' : field === 'merchant' ? 'merchantId' : 'browserId';
    try {
      await apiRequest('/api/admin/payment-integration/internal', { method: 'PUT', headers: { 'x-payment-config-secret': process.env.PAYMENT_CONFIG_SECRET || '' }, body: JSON.stringify({ [key]: tokenMatch[2].trim() }) });
      return sock.sendMessage(jid, { text: `✅ Payment ${field} berhasil diperbarui. Token tidak ditampilkan.` });
    } catch (error) {
      return sock.sendMessage(jid, { text: `❌ Gagal memperbarui payment ${field}: ${error.message}` });
    }
  }
}

async function connect() {
  const { state, saveCreds } = await useMultiFileAuthState(authDir);
  sock = makeWASocket({ auth: state, printQRInTerminal: false, browser: ['LeonXLab', 'Chrome', '1.0.0'] });
  sock.ev.on('creds.update', saveCreds);
  sock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
    if (qr) { latestQr = qr; qrcodeTerminal.generate(qr, { small: true }); }
    ready = connection === 'open';
    if (connection === 'close') {
      const code = lastDisconnect?.error?.output?.statusCode;
      if (code !== DisconnectReason.loggedOut) setTimeout(connect, 2000);
    }
  });
  sock.ev.on('messages.upsert', async ({ messages }) => { for (const message of messages) await handleMessage(message); });
}

app.get('/bot/health', (_req, res) => res.json({ ok: true, ready, provider: 'baileys' }));
app.get('/bot/status', (_req, res) => res.json({ ok: true, ready, provider: 'baileys' }));
app.get('/bot/qr', (_req, res) => latestQr ? res.json({ qr: latestQr, ready }) : res.status(204).send());
app.get('/bot/qr.png', async (_req, res) => {
  if (!latestQr) return res.status(204).send();
  try {
    const image = await QRCode.toBuffer(latestQr, { type: 'png', width: 420, margin: 2 });
    res.set('Content-Type', 'image/png');
    res.set('Cache-Control', 'no-store');
    return res.send(image);
  } catch (error) {
    console.error('Failed to render WhatsApp QR image:', error);
    return res.status(500).json({ ok: false, message: 'Gagal membuat gambar QR' });
  }
});
app.post('/bot/notify-new-payment', async (req, res) => {
  if (!ready || !ownerJid) return res.status(503).json({ ok: false, message: 'WhatsApp bot belum siap' });
  const { orderId, customerName, amount, proofUrl, productName, orderUrl } = req.body || {};
  try {
    const text = buildOwnerNotification({ orderId, customerName: customerName || 'Customer', amount: Number(amount || 0), proofUrl, productName, orderUrl });
    await sock.sendMessage(ownerJid, { text });
    return res.json({ ok: true, sent: true, orderId });
  } catch (error) { return res.status(500).json({ ok: false, message: error.message }); }
});
app.post('/bot/send', async (req, res) => {
  if (!ready) return res.status(503).json({ ok: false, message: 'WhatsApp bot belum siap' });
  try { await sock.sendMessage(req.body.jid, { text: String(req.body.text || '') }); return res.json({ ok: true }); } catch (error) { return res.status(500).json({ ok: false, message: error.message }); }
});
app.post('/api/send-otp', async (req, res) => {
  if (!ready) return res.status(503).json({ ok: false, message: 'WhatsApp bot belum siap' });
  const phone = String(req.body?.phone || '').replace(/\D/g, '');
  const otp = String(req.body?.otp || '').trim();
  if (!phone || !otp) return res.status(400).json({ ok: false, message: 'Nomor dan OTP wajib diisi' });
  const normalizedPhone = phone.startsWith('0') ? `62${phone.slice(1)}` : phone.startsWith('8') ? `62${phone}` : phone;
  const jid = `${normalizedPhone}@s.whatsapp.net`;
  try {
    await sock.sendMessage(jid, { text: `Kode OTP LeonXLab Anda: *${otp}*. Kode berlaku selama 5 menit.` });
    return res.json({ ok: true, message: 'OTP berhasil dikirim via WhatsApp Web.' });
  } catch (error) {
    console.error('Failed to send OTP via Baileys:', error);
    return res.status(500).json({ ok: false, message: error.message });
  }
});
app.listen(port, () => { console.log(`Baileys bot service listening on http://localhost:${port}`); connect().catch((error) => console.error('[baileys] startup failed', error)); });
