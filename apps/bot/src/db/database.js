import Database from 'better-sqlite3';

// Inisialisasi Database
const db = new Database('database.db', { verbose: console.log });

// Contoh inisialisasi tabel untuk menyimpan pesan yang masuk
db.exec(`
  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sender TEXT,
    body TEXT,
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`);

export default db;
