import express from 'express';
import cors from 'cors';
import { isAllowedSendTarget, normalizeWA } from '../whatsappSafety.js';

function normalizePhoneForOtp(raw = '') {
    const digits = String(raw).replace(/\D/g, '');
    if (!digits) return '';
    if (digits.startsWith('62')) return `+${digits}`;
    if (digits.startsWith('0')) return `+62${digits.slice(1)}`;
    return `+62${digits}`;
}

function isValidOtpPhone(raw = '') {
    const target = normalizePhoneForOtp(raw);
    const digits = String(target).replace(/\D/g, '');
    return /^628[1-9]\d{7,11}$/.test(digits);
}

export function createServer(client) {
    const app = express();
    const ownerNumber = String(process.env.OWNER_NUMBER || process.env.OWNER_JID || '').trim();

    app.use(cors());
    app.use(express.json());
    app.use(express.urlencoded({ extended: true }));

    app.get('/api/status', (req, res) => {
        res.json({ status: 'OK', message: 'API Server dan Bot berjalan dengan baik.' });
    });

    app.post('/api/send-message', async (req, res) => {
        const { number, message } = req.body || {};

        if (!number || !message) {
            return res.status(400).json({ status: 'error', message: 'Parameter "number" dan "message" wajib diisi.' });
        }

        if (!ownerNumber) {
            return res.status(403).json({ status: 'error', message: 'OWNER_NUMBER belum dikonfigurasi.' });
        }

        if (!isAllowedSendTarget(number, ownerNumber)) {
            return res.status(403).json({
                status: 'error',
                message: 'Pengiriman pesan dibatasi hanya ke nomor owner yang telah dikonfigurasi.',
                ownerNumber: normalizeWA(ownerNumber),
            });
        }

        try {
            const normalized = normalizeWA(number);
            const chatId = `${normalized}@s.whatsapp.net`;
            await client.sendMessage(chatId, message);
            res.status(200).json({ status: 'success', message: 'Pesan berhasil terkirim via Bot.' });
        } catch (error) {
            console.error('Error pengiriman pesan:', error);
            res.status(500).json({ status: 'error', message: error.message });
        }
    });

    app.post('/api/send-otp', async (req, res) => {
        const { phone, otp } = req.body || {};

        if (!phone || !otp) {
            return res.status(400).json({ ok: false, message: 'Nomor dan OTP wajib diisi.' });
        }

        if (!isValidOtpPhone(phone)) {
            return res.status(400).json({ ok: false, message: 'Nomor tujuan OTP tidak valid untuk WhatsApp.' });
        }

        if (!client || typeof client.sendMessage !== 'function') {
            return res.status(503).json({ ok: false, message: 'WhatsApp Web bot belum siap.' });
        }

        try {
            const normalized = normalizePhoneForOtp(phone);
            const chatId = `${normalizeWA(normalized)}@s.whatsapp.net`;
            await client.sendMessage(chatId, `Kode OTP LeonXLab Anda adalah *${otp}*. Kode ini berlaku 5 menit.`);
            return res.status(200).json({ ok: true, message: 'OTP berhasil dikirim via WhatsApp Web.' });
        } catch (error) {
            console.error('Error pengiriman OTP via WA Web:', error);
            return res.status(500).json({ ok: false, message: error?.message || 'Gagal mengirim OTP via WhatsApp Web.' });
        }
    });

    return app;
}
