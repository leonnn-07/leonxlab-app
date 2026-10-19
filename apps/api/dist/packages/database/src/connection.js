"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getDatabase = getDatabase;
exports.closeDatabase = closeDatabase;
const better_sqlite3_1 = __importDefault(require("better-sqlite3"));
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const dotenv_1 = __importDefault(require("dotenv"));
dotenv_1.default.config();
const configuredDatabaseUrl = process.env.SQLITE_DATABASE_URL || process.env.DATABASE_URL || './data/leonxlab.db';
const databaseUrl = /^(postgres|postgresql):\/\//i.test(configuredDatabaseUrl)
    ? './data/leonxlab.db'
    : configuredDatabaseUrl;
if (databaseUrl !== configuredDatabaseUrl) {
    console.warn('[database] PostgreSQL DATABASE_URL detected, using local SQLite fallback. PostgreSQL migration is not active yet.');
}
const resolvedPath = node_path_1.default.isAbsolute(databaseUrl) ? databaseUrl : node_path_1.default.resolve(process.cwd(), databaseUrl);
node_fs_1.default.mkdirSync(node_path_1.default.dirname(resolvedPath), { recursive: true });
const db = new better_sqlite3_1.default(resolvedPath);
db.pragma('journal_mode = WAL');
function getDatabase() {
    return db;
}
function closeDatabase() {
    db.close();
}
