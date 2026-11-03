"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * One-time copy of the legacy SQLite database (./data/leonxlab.db) into Supabase Postgres.
 * Safe to re-run: rows that already exist (same primary key) are skipped.
 *
 *   SUPABASE_DB_URL=postgresql://... npx tsx apps/api/src/scripts/migrate-sqlite-to-supabase.ts [path/to/leonxlab.db]
 */
const connection_1 = require("@database/connection");
const migrations_1 = require("@database/migrations");
const TABLES = [
    'users', 'customers', 'products', 'product_versions', 'license_types', 'licenses', 'license_activations', 'orders',
    'order_items', 'payments', 'invoices', 'coupons', 'audit_logs', 'support_tickets', 'payment_integration_settings',
];
async function main() {
    const url = process.env.SUPABASE_DB_URL || (/^postgres/i.test(process.env.DATABASE_URL || '') ? process.env.DATABASE_URL : '');
    if (!url)
        throw new Error('Set SUPABASE_DB_URL to the Supabase session pooler connection string');
    const sourcePath = process.argv[2] || './data/leonxlab.db';
    const source = (0, connection_1.openSqlite)(sourcePath);
    const target = (0, connection_1.openPostgres)(url);
    (0, migrations_1.resetMigrationState)();
    await (0, migrations_1.runMigrations)(target);
    for (const table of TABLES) {
        const exists = await source.get("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?", [table]);
        if (!exists)
            continue;
        const sourceColumns = (await source.all(`PRAGMA table_info(${table})`)).map((c) => c.name);
        const targetColumns = new Set((await target.all('SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = ?', [table])).map((c) => c.column_name.toLowerCase()));
        const columns = sourceColumns.filter((c) => targetColumns.has(c.toLowerCase()));
        const rows = await source.all(`SELECT ${columns.join(', ')} FROM ${table}`);
        let inserted = 0;
        for (const row of rows) {
            const result = await target.run(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')}) ON CONFLICT DO NOTHING`, columns.map((c) => row[c]));
            inserted += result.changes;
        }
        console.log(`${table.padEnd(30)} ${String(rows.length).padStart(5)} rows, ${inserted} inserted`);
    }
    await source.close();
    await target.close();
}
main().catch((error) => {
    console.error(error);
    process.exit(1);
});
