import db from '../db/database.js';

export default async function handleMessage(msg) {
    // 1. Simpan history chat masuk ke SQLite
    try {
        const insert = db.prepare('INSERT INTO messages (sender, body) VALUES (?, ?)');
        insert.run(msg.from, msg.body);
    } catch (error) {
        console.error('Gagal menyimpan pesan ke database:', error);
    }

    // 2. Balasan otomatis
    if (msg.body === '!ping') {
        msg.reply('pong!');
    }
}
