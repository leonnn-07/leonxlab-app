import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
dotenv.config();
const configuredDatabaseUrl = process.env.SQLITE_DATABASE_URL || process.env.DATABASE_URL || './data/leonxlab.db';
const databaseUrl = /^(postgres|postgresql):\/\//i.test(configuredDatabaseUrl)
    ? './data/leonxlab.db'
    : configuredDatabaseUrl;
if (databaseUrl !== configuredDatabaseUrl) {
    console.warn('[database] PostgreSQL DATABASE_URL detected, using local SQLite fallback. PostgreSQL migration is not active yet.');
}
const resolvedPath = path.isAbsolute(databaseUrl) ? databaseUrl : path.resolve(process.cwd(), databaseUrl);
fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
const db = new Database(resolvedPath);
db.pragma('journal_mode = WAL');
export function getDatabase() {
    return db;
}
export function closeDatabase() {
    db.close();
}
