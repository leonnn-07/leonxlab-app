import pkg from 'whatsapp-web.js';
const { Client, LocalAuth } = pkg;
import qrcode from 'qrcode-terminal';
import handleMessage from './commands.js';

// Setup Klien WhatsApp menggunakan LocalAuth agar sesi tersimpan
const client = new Client({
    authStrategy: new LocalAuth(),
    puppeteer: {
        args: ['--no-sandbox', '--disable-setuid-sandbox'] // Mencegah error jika dijalankan di server Linux/Docker
    }
});

client.on('qr', (qr) => {
    console.log('Scan QR Code ini untuk login ke WhatsApp:');
    qrcode.generate(qr, { small: true });
});

client.on('ready', () => {
    console.log('⚡ WhatsApp Bot berhasil terhubung dan siap!');
});

// Listener untuk pesan masuk
client.on('message', handleMessage);

export default client;
