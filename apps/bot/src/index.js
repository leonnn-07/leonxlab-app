import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { join } from 'node:path';
import whatsappWeb from 'whatsapp-web.js';
const { Client, LocalAuth } = whatsappWeb;
dotenv.config();
const app = express();
app.use(cors());
app.use(express.json());
const PORT = Number(process.env.PORT || 4002);
const ownerNumber = String(process.env.OWNER_NUMBER || process.env.BOT_NUMBER || '6285921352007').replace(/\D/g, '');
const ownerJid = process.env.OWNER_JID || (ownerNumber ? `${ownerNumber}@c.us` : '');
let latestQR = '';
let botReady = false;
const normalizeJid = (value) => {
    const raw = String(value || '').trim();
    if (raw.includes('@')) return raw.replace('@s.whatsapp.net', '@c.us');
    const digits = raw.replace(/\D/g, '');
    if (!digits) return '';
    return `${digits.startsWith('0') ? `62${digits.slice(1)}` : digits}@c.us`;
};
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
client.on('auth_failure', (message) => {
    botReady = false;
    console.error('WhatsApp Web authentication failed:', message);
});
client.on('disconnected', (reason) => {
    botReady = false;
    latestQR = '';
    console.warn('WhatsApp Web disconnected:', reason);
});
client.on('message', async (msg) => {
    if (msg.fromMe)
        return;
    const text = String(msg.body || '').trim();
    if (!text)
        return;
    if (ownerJid && msg.from !== ownerJid) {
        try {
            await client.sendMessage(ownerJid, `Notifikasi baru\nDari: ${msg.from}\nPesan: ${text}`);
        }
        catch (error) {
            console.error('Gagal kirim notifikasi ke owner:', error);
        }
    }
});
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
        const target = normalizeJid(jid);
        if (!target) return res.status(400).json({ ok: false, message: 'Nomor WhatsApp tidak valid' });
        await client.sendMessage(target, String(text));
        return res.json({ ok: true });
    }
    catch (error) {
        console.error('Failed to send bot message:', error);
        return res.status(500).json({ ok: false, message: 'Gagal mengirim WhatsApp Web' });
    }
});
app.post('/api/send-otp', async (req, res) => {
    const { phone, otp } = req.body || {};
    const target = normalizeJid(phone);
    if (!target || !otp) return res.status(400).json({ ok: false, message: 'Nomor dan OTP wajib diisi' });
    if (!botReady) return res.status(503).json({ ok: false, message: 'WhatsApp Web belum siap' });
    try {
        await client.sendMessage(target, `Kode OTP LeonXLab Anda: *${String(otp)}*. Kode berlaku selama 5 menit.`);
        return res.json({ ok: true, message: 'OTP berhasil dikirim via WhatsApp Web.' });
    }
    catch (error) {
        console.error('Failed to send OTP via WhatsApp Web:', error);
        return res.status(500).json({ ok: false, message: 'Gagal mengirim OTP WhatsApp.' });
    }
});
app.get('/health', (_req, res) => {
    res.json({ ok: true, ready: botReady, ownerJid });
});
app.listen(PORT, () => console.log(`Bot service listening on http://localhost:${PORT}`));
