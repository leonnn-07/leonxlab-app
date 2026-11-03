"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.addColumnIfMissing = addColumnIfMissing;
exports.runMigrations = runMigrations;
exports.resetMigrationState = resetMigrationState;
const connection_js_1 = require("./connection.js");
/** Translates the SQLite-flavoured DDL used below into Postgres where the two differ. */
function ddl(db, sql) {
    (0, connection_js_1.registerIdentifiers)(sql);
    if (db.dialect === 'sqlite')
        return sql;
    return sql.replace(/\bREAL\b/g, 'DOUBLE PRECISION');
}
async function columnExists(db, table, column) {
    if (db.dialect === 'sqlite') {
        const cols = await db.all(`PRAGMA table_info(${table})`);
        return cols.some((c) => c.name === column);
    }
    const row = await db.get('SELECT 1 AS present FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = ? AND column_name = ?', [table.toLowerCase(), column.toLowerCase()]);
    return Boolean(row);
}
async function addColumnIfMissing(db, table, column, definition) {
    (0, connection_js_1.registerIdentifiers)(column);
    if (await columnExists(db, table, column))
        return;
    await db.exec(ddl(db, `ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`));
}
const BASE_SCHEMA = `
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    phone TEXT UNIQUE,
    passwordHash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'admin',
    name TEXT NOT NULL,
    createdAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS customers (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    phone TEXT,
    company TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    createdAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    category TEXT NOT NULL,
    platform TEXT NOT NULL,
    version TEXT NOT NULL,
    price REAL NOT NULL,
    currency TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'published',
    features TEXT NOT NULL DEFAULT '[]',
    screenshots TEXT NOT NULL DEFAULT '[]',
    testModeEnabled INTEGER NOT NULL DEFAULT 0,
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS product_versions (
    id TEXT PRIMARY KEY,
    productId TEXT NOT NULL,
    version TEXT NOT NULL,
    releaseDate TEXT NOT NULL,
    changelog TEXT,
    downloadUrl TEXT,
    checksum TEXT,
    minimumOS TEXT,
    createdAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS license_types (
    id TEXT PRIMARY KEY,
    productId TEXT NOT NULL,
    name TEXT NOT NULL,
    slug TEXT NOT NULL,
    durationDays INTEGER,
    price REAL NOT NULL,
    currency TEXT NOT NULL,
    maxActivations INTEGER NOT NULL,
    features TEXT NOT NULL DEFAULT '[]',
    environment TEXT NOT NULL DEFAULT 'production',
    createdAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS licenses (
    id TEXT PRIMARY KEY,
    productId TEXT NOT NULL,
    customerId TEXT,
    compactCode TEXT UNIQUE,
    referenceCode TEXT NOT NULL UNIQUE,
    licenseId TEXT NOT NULL UNIQUE,
    title TEXT,
    organizer TEXT,
    year INTEGER,
    licenseType TEXT NOT NULL,
    environment TEXT NOT NULL,
    issuedAt TEXT NOT NULL,
    operatingDate TEXT NOT NULL,
    expiresAt TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    maxActivations INTEGER NOT NULL,
    features TEXT NOT NULL DEFAULT '[]',
    offlineLicenseCode TEXT,
    revokedAt TEXT,
    createdAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS license_activations (
    id TEXT PRIMARY KEY,
    licenseId TEXT NOT NULL,
    appId TEXT,
    activatedAt TEXT NOT NULL,
    metadata TEXT
  );

  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    customerId TEXT NOT NULL,
    productId TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'PENDING',
    total REAL NOT NULL,
    currency TEXT NOT NULL,
    dx3Code TEXT UNIQUE,
    expiresAt TEXT,
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS order_items (
    id TEXT PRIMARY KEY,
    orderId TEXT NOT NULL,
    productId TEXT NOT NULL,
    licenseType TEXT NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 1,
    unitPrice REAL NOT NULL,
    createdAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS payments (
    id TEXT PRIMARY KEY,
    orderId TEXT NOT NULL,
    provider TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'PENDING',
    amount REAL NOT NULL,
    currency TEXT NOT NULL,
    qrCode TEXT,
    metadata TEXT,
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS invoices (
    id TEXT PRIMARY KEY,
    orderId TEXT NOT NULL,
    customerId TEXT NOT NULL,
    amount REAL NOT NULL,
    currency TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft',
    issuedAt TEXT NOT NULL,
    pdfUrl TEXT
  );

  CREATE TABLE IF NOT EXISTS coupons (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    description TEXT,
    discountPercent REAL,
    active INTEGER NOT NULL DEFAULT 1,
    createdAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    actor TEXT NOT NULL,
    action TEXT NOT NULL,
    entity TEXT NOT NULL,
    entityId TEXT,
    timestamp TEXT NOT NULL,
    metadata TEXT
  );

  CREATE TABLE IF NOT EXISTS support_tickets (
    id TEXT PRIMARY KEY,
    customerId TEXT,
    subject TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS payment_integration_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    merchantId TEXT,
    bearerToken TEXT,
    refreshCookie TEXT,
    browserId TEXT,
    amountScale INTEGER NOT NULL DEFAULT 100,
    updatedAt TEXT NOT NULL
  );
`;
const MIGRATIONS = [
    {
        id: 1,
        name: 'base-schema',
        async up(db) {
            await db.exec(ddl(db, BASE_SCHEMA));
            // Columns added ad hoc by older releases (kept for databases created before migrations existed).
            await addColumnIfMissing(db, 'users', 'phone', 'TEXT');
            await addColumnIfMissing(db, 'customers', 'phone', 'TEXT');
            await addColumnIfMissing(db, 'products', 'testModeEnabled', 'INTEGER NOT NULL DEFAULT 0');
            await addColumnIfMissing(db, 'licenses', 'compactCode', 'TEXT');
            await addColumnIfMissing(db, 'licenses', 'offlineLicenseCode', 'TEXT');
            await addColumnIfMissing(db, 'licenses', 'title', 'TEXT');
            await addColumnIfMissing(db, 'licenses', 'organizer', 'TEXT');
            await addColumnIfMissing(db, 'licenses', 'year', 'INTEGER');
            for (const [column, definition] of [
                ['dx3Code', 'TEXT'], ['waNumber', 'TEXT'], ['title', 'TEXT'], ['organizer', 'TEXT'], ['proofUrl', 'TEXT'],
                ['proofSubmittedAt', 'TEXT'], ['year', 'INTEGER'], ['licenseCode', 'TEXT'], ['licenseType', 'TEXT'],
                ['licenseExpiresAt', 'TEXT'], ['paymentAmount', 'REAL'], ['paymentExpiresAt', 'TEXT'],
                ['paymentMatchedAt', 'TEXT'], ['paymentTransactionId', 'TEXT'],
            ]) {
                await addColumnIfMissing(db, 'orders', column, definition);
            }
        },
    },
    {
        id: 2,
        name: 'payments-pakasir-licensing-dx3',
        async up(db) {
            // Orders: server-side plan, provider and paid timestamp.
            await addColumnIfMissing(db, 'orders', 'plan', 'TEXT');
            await addColumnIfMissing(db, 'orders', 'paymentProvider', 'TEXT');
            await addColumnIfMissing(db, 'orders', 'paidAt', 'TEXT');
            await addColumnIfMissing(db, 'orders', 'licenseRowId', 'TEXT');
            // Payments: provider transaction reference and amounts actually charged.
            await addColumnIfMissing(db, 'payments', 'providerRef', 'TEXT');
            await addColumnIfMissing(db, 'payments', 'method', 'TEXT');
            await addColumnIfMissing(db, 'payments', 'fee', 'REAL');
            await addColumnIfMissing(db, 'payments', 'totalPayment', 'REAL');
            await addColumnIfMissing(db, 'payments', 'expiresAt', 'TEXT');
            await addColumnIfMissing(db, 'payments', 'paidAt', 'TEXT');
            await addColumnIfMissing(db, 'payments', 'isSandbox', 'INTEGER NOT NULL DEFAULT 0');
            // Licenses: link to the order that produced them, and the signing key used.
            await addColumnIfMissing(db, 'licenses', 'orderId', 'TEXT');
            await addColumnIfMissing(db, 'licenses', 'keyId', 'TEXT');
            // Device activations.
            await addColumnIfMissing(db, 'license_activations', 'deviceId', 'TEXT');
            await addColumnIfMissing(db, 'license_activations', 'deviceName', 'TEXT');
            await addColumnIfMissing(db, 'license_activations', 'secretHash', 'TEXT');
            await addColumnIfMissing(db, 'license_activations', 'lastValidatedAt', 'TEXT');
            await addColumnIfMissing(db, 'license_activations', 'deactivatedAt', 'TEXT');
            await db.exec(ddl(db, `
        CREATE TABLE IF NOT EXISTS webhook_events (
          id TEXT PRIMARY KEY,
          provider TEXT NOT NULL,
          eventKey TEXT NOT NULL UNIQUE,
          payload TEXT NOT NULL,
          receivedAt TEXT NOT NULL,
          processedAt TEXT,
          result TEXT
        );

        CREATE TABLE IF NOT EXISTS dx3_apps (
          appId TEXT PRIMARY KEY,
          licenseRowId TEXT NOT NULL,
          licenseId TEXT NOT NULL UNIQUE,
          title TEXT,
          organizer TEXT,
          year INTEGER,
          pinHash TEXT NOT NULL,
          pinVersion INTEGER NOT NULL DEFAULT 1,
          status TEXT NOT NULL DEFAULT 'active',
          createdAt TEXT NOT NULL,
          pinUpdatedAt TEXT NOT NULL,
          lastSeenAt TEXT
        );

        CREATE TABLE IF NOT EXISTS dx3_app_devices (
          id TEXT PRIMARY KEY,
          appId TEXT NOT NULL,
          deviceId TEXT NOT NULL,
          deviceName TEXT,
          secretHash TEXT NOT NULL,
          createdAt TEXT NOT NULL,
          lastSeenAt TEXT
        );

        CREATE TABLE IF NOT EXISTS dx3_pin_attempts (
          attemptKey TEXT PRIMARY KEY,
          failedCount INTEGER NOT NULL DEFAULT 0,
          firstFailedAt TEXT NOT NULL,
          lockedUntil TEXT
        );

        CREATE TABLE IF NOT EXISTS system_heartbeats (
          id TEXT PRIMARY KEY,
          lastAt TEXT NOT NULL,
          detail TEXT
        );
      `));
            const indexes = [
                'CREATE UNIQUE INDEX IF NOT EXISTS idx_licenses_compact_code ON licenses(compactCode)',
                'CREATE UNIQUE INDEX IF NOT EXISTS idx_licenses_order_id ON licenses(orderId)',
                'CREATE INDEX IF NOT EXISTS idx_licenses_expires_at ON licenses(expiresAt)',
                'CREATE INDEX IF NOT EXISTS idx_licenses_customer_id ON licenses(customerId)',
                'CREATE INDEX IF NOT EXISTS idx_licenses_product_id ON licenses(productId)',
                'CREATE UNIQUE INDEX IF NOT EXISTS idx_activations_license_device ON license_activations(licenseId, deviceId)',
                'CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_provider_ref ON payments(provider, providerRef)',
                'CREATE INDEX IF NOT EXISTS idx_payments_order_id ON payments(orderId)',
                'CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status)',
                'CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status)',
                'CREATE INDEX IF NOT EXISTS idx_orders_customer_id ON orders(customerId)',
                'CREATE INDEX IF NOT EXISTS idx_orders_wa_number ON orders(waNumber)',
                'CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers(phone)',
                'CREATE UNIQUE INDEX IF NOT EXISTS idx_dx3_devices_app_device ON dx3_app_devices(appId, deviceId)',
                'CREATE INDEX IF NOT EXISTS idx_dx3_apps_last_seen ON dx3_apps(lastSeenAt)',
                'CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs(entity)',
                'CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON audit_logs(actor)',
            ];
            for (const sql of indexes)
                await db.exec(ddl(db, sql));
        },
    },
    {
        id: 3,
        name: 'license-manager-saas',
        async up(db) {
            await db.exec(ddl(db, `
        CREATE TABLE IF NOT EXISTS lm_accounts (
          id TEXT PRIMARY KEY,
          accountId TEXT NOT NULL UNIQUE,
          customerId TEXT,
          waNumber TEXT,
          name TEXT,
          apiKey TEXT NOT NULL UNIQUE,
          publicKey TEXT NOT NULL,
          privateKey TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'active',
          expiresAt TEXT NOT NULL,
          lastOrderId TEXT,
          createdAt TEXT NOT NULL,
          updatedAt TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS lm_licenses (
          id TEXT PRIMARY KEY,
          accountId TEXT NOT NULL,
          licenseKey TEXT NOT NULL,
          product TEXT NOT NULL DEFAULT 'default',
          customerRef TEXT,
          status TEXT NOT NULL DEFAULT 'active',
          maxActivations INTEGER NOT NULL DEFAULT 1,
          expiresAt TEXT,
          metadata TEXT,
          createdAt TEXT NOT NULL,
          updatedAt TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS lm_activations (
          id TEXT PRIMARY KEY,
          licenseId TEXT NOT NULL,
          deviceId TEXT NOT NULL,
          deviceName TEXT,
          activatedAt TEXT NOT NULL,
          lastSeenAt TEXT NOT NULL,
          deactivatedAt TEXT
        );
      `));
            for (const sql of [
                'CREATE UNIQUE INDEX IF NOT EXISTS idx_lm_licenses_key ON lm_licenses(accountId, licenseKey)',
                'CREATE INDEX IF NOT EXISTS idx_lm_licenses_account ON lm_licenses(accountId, product)',
                'CREATE UNIQUE INDEX IF NOT EXISTS idx_lm_activations_device ON lm_activations(licenseId, deviceId)',
                'CREATE INDEX IF NOT EXISTS idx_lm_accounts_wa ON lm_accounts(waNumber)',
            ])
                await db.exec(ddl(db, sql));
            await addColumnIfMissing(db, 'orders', 'lmAccountId', 'TEXT');
            // Catalog decision (2026-10): License Manager Rp100.000/bulan, LeonXLab Suite retired.
            await db.run("UPDATE products SET price = 100000, updatedAt = ? WHERE slug = 'license-manager'", [new Date().toISOString()]);
            await db.run("UPDATE products SET status = 'archived', updatedAt = ? WHERE slug = 'leonxlab-suite'", [new Date().toISOString()]);
        },
    },
    {
        id: 4,
        name: 'product-media-and-releasehub',
        async up(db) {
            await addColumnIfMissing(db, 'products', 'icon', 'TEXT');
            await addColumnIfMissing(db, 'products', 'tagline', 'TEXT');
            await addColumnIfMissing(db, 'products', 'publisher', 'TEXT');
            await addColumnIfMissing(db, 'products', 'sortOrder', 'INTEGER NOT NULL DEFAULT 0');
            await addColumnIfMissing(db, 'orders', 'renewRef', 'TEXT');
            await addColumnIfMissing(db, 'orders', 'rhProjectId', 'TEXT');
            await db.exec(ddl(db, `
        CREATE TABLE IF NOT EXISTS rh_projects (
          id TEXT PRIMARY KEY,
          projectId TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL,
          customerId TEXT,
          waNumber TEXT,
          apiKey TEXT NOT NULL UNIQUE,
          webhookUrl TEXT,
          webhookSecret TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'active',
          expiresAt TEXT NOT NULL,
          lastOrderId TEXT,
          createdAt TEXT NOT NULL,
          updatedAt TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS rh_versions (
          id TEXT PRIMARY KEY,
          projectId TEXT NOT NULL,
          version TEXT NOT NULL,
          channel TEXT NOT NULL DEFAULT 'stable',
          notes TEXT NOT NULL DEFAULT '[]',
          mandatory INTEGER NOT NULL DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'draft',
          fileName TEXT,
          filePath TEXT,
          fileUrl TEXT,
          fileSize INTEGER,
          sha256 TEXT,
          silentArgs TEXT,
          publishedAt TEXT,
          createdAt TEXT NOT NULL,
          updatedAt TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS rh_webhook_deliveries (
          id TEXT PRIMARY KEY,
          projectId TEXT NOT NULL,
          version TEXT NOT NULL,
          url TEXT NOT NULL,
          status INTEGER,
          error TEXT,
          createdAt TEXT NOT NULL
        );
      `));
            for (const sql of [
                'CREATE UNIQUE INDEX IF NOT EXISTS idx_rh_versions_project_version ON rh_versions(projectId, version)',
                'CREATE INDEX IF NOT EXISTS idx_rh_versions_project_status ON rh_versions(projectId, status, channel)',
                'CREATE INDEX IF NOT EXISTS idx_rh_projects_wa ON rh_projects(waNumber)',
            ])
                await db.exec(ddl(db, sql));
        },
    },
    {
        id: 5,
        name: 'app-downloads-and-grants',
        async up(db) {
            // Admin "assign product to user": orders created by the admin carry who granted them and for how long.
            await addColumnIfMissing(db, 'orders', 'grantedBy', 'TEXT');
            await addColumnIfMissing(db, 'orders', 'grantDays', 'INTEGER');
            await db.exec(ddl(db, `
        CREATE TABLE IF NOT EXISTS product_downloads (
          productId TEXT PRIMARY KEY,
          version TEXT,
          fileName TEXT,
          fileSize INTEGER,
          sha256 TEXT,
          sourceType TEXT,
          sourceRef TEXT,
          passwordHash TEXT,
          access TEXT NOT NULL DEFAULT 'login',
          downloads INTEGER NOT NULL DEFAULT 0,
          updatedAt TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS app_grants (
          id TEXT PRIMARY KEY,
          productId TEXT NOT NULL,
          customerId TEXT,
          phone TEXT NOT NULL,
          note TEXT,
          grantedBy TEXT,
          createdAt TEXT NOT NULL,
          revokedAt TEXT
        );

        CREATE TABLE IF NOT EXISTS download_logs (
          id TEXT PRIMARY KEY,
          productId TEXT NOT NULL,
          userId TEXT,
          phone TEXT,
          ip TEXT,
          createdAt TEXT NOT NULL
        );
      `));
            for (const sql of [
                'CREATE INDEX IF NOT EXISTS idx_app_grants_phone ON app_grants(phone)',
                'CREATE INDEX IF NOT EXISTS idx_app_grants_product ON app_grants(productId)',
                'CREATE INDEX IF NOT EXISTS idx_download_logs_product ON download_logs(productId, createdAt)',
            ])
                await db.exec(ddl(db, sql));
            // Default store icons (replaceable from the admin page).
            for (const slug of ['donasix3', 'license-manager', 'releasehub']) {
                await db.run('UPDATE products SET icon = ? WHERE slug = ? AND icon IS NULL', [`/products/${slug}.png`, slug]);
            }
        },
    },
    {
        id: 6,
        name: 'whatsapp-auth-state',
        up: async (db) => {
            // Baileys session (creds + signal keys) and the bot's ticket store, so WhatsApp pairing survives
            // Heroku restarts. Written by apps/bot/src/authStore.js (same DDL, kept in sync).
            await db.exec(ddl(db, 'CREATE TABLE IF NOT EXISTS wa_auth (key TEXT PRIMARY KEY, value TEXT NOT NULL, updatedAt TEXT NOT NULL)'));
        },
    },
];
let migrated = null;
/**
 * A Db that executes nothing and only remembers the SQL it is given. Replaying an already-applied
 * migration against it registers that migration's camelCase column names, which Postgres folds to
 * lower case; without this, columns added by migrations from an earlier boot (e.g. rh_projects.apiKey)
 * came back as "apikey" and read as undefined.
 */
function identifierRecorder(dialect) {
    const recorder = {
        dialect,
        async get(sql) { (0, connection_js_1.registerIdentifiers)(sql); return undefined; },
        async all(sql) { (0, connection_js_1.registerIdentifiers)(sql); return []; },
        async run(sql) { (0, connection_js_1.registerIdentifiers)(sql); return { changes: 0 }; },
        async exec(sql) { (0, connection_js_1.registerIdentifiers)(sql); },
        async tx(fn) { return fn(recorder); },
        async close() { },
    };
    return recorder;
}
function runMigrations(db = (0, connection_js_1.getDb)()) {
    if (!migrated) {
        migrated = (async () => {
            await db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (id INTEGER PRIMARY KEY, name TEXT NOT NULL, appliedAt TEXT NOT NULL)');
            (0, connection_js_1.registerIdentifiers)(BASE_SCHEMA);
            const applied = new Set((await db.all('SELECT id FROM schema_migrations')).map((row) => Number(row.id)));
            for (const migration of MIGRATIONS) {
                if (applied.has(migration.id)) {
                    await migration.up(identifierRecorder(db.dialect));
                    continue;
                }
                await db.tx(async (tx) => {
                    await migration.up(tx);
                    await tx.run('INSERT INTO schema_migrations (id, name, appliedAt) VALUES (?, ?, ?)', [migration.id, migration.name, new Date().toISOString()]);
                });
                console.log(`[migration] applied ${migration.id} ${migration.name}`);
            }
        })().catch((error) => {
            migrated = null;
            throw error;
        });
    }
    return migrated;
}
/** For tests: forget that migrations ran (used together with setDb). */
function resetMigrationState() {
    migrated = null;
}
