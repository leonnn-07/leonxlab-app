import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { join } from 'node:path';
import whatsappWeb from 'whatsapp-web.js';
import { buildOwnerNotification, parseApprovalCommand } from './approvalFlow.js';

const { Client, LocalAuth } = whatsappWeb;
dotenv.config();
const app = express();
app.use(cors());
app.use(express.json());
const PORT = Number(process.env.PORT || 4002);
const ownerNumber = String(process.env.OWNER_NUMBER || process.env.BOT_NUMBER || '').replace(/\D/g, '');
const ownerJid = process.env.OWNER_JID || (ownerNumber ? `${ownerNumber}@c.us` : '');
const ownerLid = String(process.env.OWNER_LID || '').trim();
let latestQR = '';
let botReady = false;
function sameWhatsAppNumber(left, right) {
    const normalize = (value) => {
        const digits = String(value || '').replace(/\D/g, '');
        if (digits.startsWith('0')) return `62${digits.slice(1)}`;
        if (digits.startsWith('8')) return `62${digits}`;
        return digits;
    };
    const leftNumber = normalize(left);
    const rightNumber = normalize(right);
    return Boolean(leftNumber && rightNumber && leftNumber === rightNumber);
}

async function isOwnerMessage(msg) {
    if (ownerLid && msg.from === ownerLid) return true;
    if (ownerJid && (msg.from === ownerJid || sameWhatsAppNumber(msg.from, ownerJid))) return true;
    try {
        const contact = await msg.getContact();
        return Boolean(ownerNumber && sameWhatsAppNumber(contact?.number, ownerNumber));
    }
    catch {
        return false;
    }
}
const client = new Client({
    authStrategy: new LocalAuth({
        dataPath: join(process.cwd(), '.wwebjs_auth', 'owner-session-root'),
    }),
    puppeteer: {
        headless: true,
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
    },
});
client.on('qr', (qr) => {
    latestQR = qr;
    console.log('Scan QR code untuk login WhatsApp Web:');
    console.log(qr);
});
client.on('ready', () => {
    botReady = true;
    latestQR = '';
    console.log('WhatsApp Web bot siap.');
});
client.on('message', async (msg) => {
    if (msg.fromMe)
        return;
    const text = String(msg.body || '').trim();
    if (!text)
        return;

async function handlePaymentConfigCommand(ownerChatId, text) {
    const match = text.match(/^payment\s+(bearer|refresh|merchant|browser|status)(?:\s+([\s\S]+))?$/i);
    if (!match) return false;
    const field = match[1].toLowerCase();
    const value = String(match[2] || '').trim();
    if (field === 'status') {
        const status = await apiRequest('/api/admin/payment-integration/internal', { headers: { 'x-payment-config-secret': process.env.PAYMENT_CONFIG_SECRET || '' } }).catch(() => null);
        await client.sendMessage(ownerChatId, status
            ? `Payment poller: ${status.status}\nPolling aktif: ${status.polling ? 'ya' : 'tidak'}${status.lastError ? `\nError: ${status.lastError}` : ''}`
            : 'Status payment poller tidak bisa dibaca dari bot.');
        return true;
    }
    if (!value) {
        await client.sendMessage(ownerChatId, `Format: payment ${field} <nilai baru>`);
        return true;
    }
    const payload = field === 'bearer'
        ? { bearerToken: value }
        : field === 'refresh'
            ? { refreshCookie: value }
            : field === 'merchant'
                ? { merchantId: value }
                : { browserId: value };
    try {
        await apiRequest('/api/admin/payment-integration/internal', {
            method: 'PUT',
            headers: { 'x-payment-config-secret': process.env.PAYMENT_CONFIG_SECRET || '' },
            body: JSON.stringify(payload),
        });
        await client.sendMessage(ownerChatId, `✅ Payment ${field} berhasil diperbarui. Token tidak ditampilkan.`);
    }
    catch (error) {
        await client.sendMessage(ownerChatId, `❌ Gagal memperbarui payment ${field}: ${error.message}`);
    }
    return true;
}
    const isOwner = await isOwnerMessage(msg);
    if (isOwner) {
        if (await handlePaymentConfigCommand(msg.from, text)) return;
        const approval = parseApprovalCommand(text);
        if (approval.approved) {
            await handleApprove(msg.from, approval.orderId);
            return;
        }
    }
    if (parseApprovalCommand(text).approved) {
        await msg.reply('❌ Perintah approval hanya dapat digunakan oleh owner yang terdaftar.');
        return;
    }
    if (ownerJid && !isOwner) {
        try {
            await client.sendMessage(ownerJid, `Notifikasi baru\nDari: ${msg.from}\nPesan: ${text}`);
        }
        catch (error) {
            console.error('Gagal kirim notifikasi ke owner:', error);
        }
    }
});

async function apiRequest(path, options = {}) {
    const apiBaseUrl = process.env.API_BASE || 'http://127.0.0.1:3002';
    const response = await fetch(`${apiBaseUrl}${path}`, {
        ...options,
        headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(`${body.error || body.message || `API request failed (${response.status})`} [${response.status} ${path}]`);
    }
    return body;
}

async function handleApprove(ownerChatId, requestedOrderId) {
    try {
        let orderId = requestedOrderId;
        if (!orderId) {
            const orders = await apiRequest('/api/orders');
            const pending = Array.isArray(orders)
                ? orders.find((order) => order.status === 'PAYMENT_SUBMITTED')
                : null;
            orderId = pending?.id || null;
        }

        if (!orderId) {
            await client.sendMessage(ownerChatId, 'Tidak ada order PAYMENT_SUBMITTED yang menunggu approval.');
            return;
        }

        const order = await apiRequest(`/api/orders/${encodeURIComponent(orderId)}`);
        orderId = order.id;
        if (order.status === 'PAID' && order.licenseCode) {
            await client.sendMessage(ownerChatId,
                `ℹ️ Order ini sudah di-approve sebelumnya.\n\n` +
                `Order ID: ${orderId}\n` +
                `License tersedia di website: ${order.licenseCode}`);
            return;
        }

        const result = await apiRequest(`/api/orders/${encodeURIComponent(orderId)}/approve`, { method: 'POST' });
        const expiresAt = result.expiresAt
            ? new Date(result.expiresAt).toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' })
            : 'Lifetime';
        await client.sendMessage(ownerChatId,
            `${result.alreadyApproved ? 'ℹ️ Order ini sudah di-approve sebelumnya.' : '✅ Order berhasil di-approve!'}\n\n` +
            `Order ID: ${orderId}\n` +
            `License Code: ${result.compactCode || '-'}\n` +
            `Berlaku hingga: ${expiresAt}`);
    }
    catch (error) {
        console.error('Approve order failed:', error);
        await client.sendMessage(ownerChatId, `❌ Gagal approve order: ${error.message}`);
    }
}
client.initialize();
app.get('/bot/qr', (_req, res) => {
    if (!latestQR)
        return res.status(204).send();
    return res.json({ qr: latestQR, ready: botReady });
});
app.post('/bot/send', async (req, res) => {
    const { jid, text } = req.body || {};
    if (!jid || !text) {
        return res.status(400).json({ ok: false, message: 'jid dan text wajib diisi' });
    }
    if (!botReady) {
        return res.status(503).json({ ok: false, message: 'WhatsApp Web belum siap' });
    }
    try {
        await client.sendMessage(jid, String(text));
        return res.json({ ok: true });
    }
    catch (error) {
        console.error('Failed to send bot message:', error);
        return res.status(500).json({ ok: false, message: 'Gagal mengirim WhatsApp Web' });
    }
});
app.post('/bot/notify-new-payment', async (req, res) => {
    const { orderId, customerName, amount, proofUrl, productName, orderUrl } = req.body || {};
    if (!orderId || !proofUrl) {
        return res.status(400).json({ ok: false, message: 'orderId dan proofUrl wajib diisi' });
    }
    if (!botReady) {
        return res.status(503).json({ ok: false, message: 'WhatsApp Web belum siap' });
    }
    try {
        const message = buildOwnerNotification({
            orderId,
            customerName: customerName || 'Customer',
            amount: Number(amount || 0),
            proofUrl,
            productName,
            orderUrl,
        });
        await client.sendMessage(ownerJid, message);
        return res.json({ ok: true, sent: true, orderId });
    }
    catch (error) {
        console.error('Gagal kirim notifikasi pembayaran ke owner:', error);
        return res.status(500).json({ ok: false, message: 'Gagal mengirim notifikasi pembayaran' });
    }
});
app.post('/bot/notify-approved', async (req, res) => {
    const { jid, message } = req.body || {};
    if (!jid || !message) {
        return res.status(400).json({ ok: false, message: 'jid dan message wajib diisi' });
    }
    if (!botReady) {
        return res.status(503).json({ ok: false, message: 'WhatsApp Web belum siap' });
    }
    try {
        await client.sendMessage(String(jid).includes('@') ? String(jid) : `${String(jid).replace(/\D/g, '')}@c.us`, String(message));
        return res.json({ ok: true, sent: true, jid });
    }
    catch (error) {
        console.error('Gagal mengirim license ke customer:', error);
        return res.status(500).json({ ok: false, message: 'Gagal mengirim license ke customer' });
    }
});
app.get('/health', (_req, res) => {
    res.json({ ok: true, ready: botReady, ownerJid });
});
app.listen(PORT, () => console.log(`Bot service listening on http://localhost:${PORT}`));
