import { getDb, registerIdentifiers, type Db } from './connection.js';

type Migration = { id: number; name: string; up: (db: Db) => Promise<void> };

function ddl(db: Db, sql: string) {
  registerIdentifiers(sql);
  if (db.dialect === 'sqlite') return sql;
  return sql.replace(/\bREAL\b/g, 'DOUBLE PRECISION');
}

async function columnExists(db: Db, table: string, column: string) {
  if (db.dialect === 'sqlite') {
    const cols = await db.all(`PRAGMA table_info(${table})`);
    return cols.some((c) => c.name === column);
  }
  const row = await db.get('SELECT 1 AS present FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = ? AND column_name = ?', [table.toLowerCase(), column.toLowerCase()]);
  return Boolean(row);
}

export async function addColumnIfMissing(db: Db, table: string, column: string, definition: string) {
  registerIdentifiers(column);
  if (await columnExists(db, table, column)) return;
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
const MIGRATIONS: Migration[] = [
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
      for (const sql of indexes) await db.exec(ddl(db, sql));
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
      ]) await db.exec(ddl(db, sql));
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
      ]) await db.exec(ddl(db, sql));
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
      ]) await db.exec(ddl(db, sql));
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
  {
    id: 7,
    name: 'lxpay-gateway',
    async up(db) {
      await db.exec(ddl(db, `
        CREATE TABLE IF NOT EXISTS lxpay_merchants (
          id TEXT PRIMARY KEY,
          merchantId TEXT NOT NULL UNIQUE,
          userId TEXT,
          waNumber TEXT,
          name TEXT NOT NULL,
          businessName TEXT,
          apiKey TEXT NOT NULL UNIQUE,
          apiKeyLast4 TEXT,
          status TEXT NOT NULL DEFAULT 'active',
          feeMode TEXT NOT NULL DEFAULT 'platform',
          feePercent REAL NOT NULL DEFAULT 1,
          withdrawFeeFlats INTEGER NOT NULL DEFAULT 1000,
          apiWebhookUrl TEXT,
          apiWebhookSecret TEXT,
          balance REAL NOT NULL DEFAULT 0,
          excluded INTEGER NOT NULL DEFAULT 0,
          isPlatform INTEGER NOT NULL DEFAULT 0,
          isLxpayStore INTEGER NOT NULL DEFAULT 0,
          qrisPayload TEXT,
          uniqueCodeEnabled INTEGER NOT NULL DEFAULT 1,
          provider TEXT NOT NULL DEFAULT 'qrisstatik',
          createdAt TEXT NOT NULL,
          updatedAt TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS lxpay_unique_codes (
          code INTEGER PRIMARY KEY,
          merchantId TEXT NOT NULL,
          claimedAt TEXT
        );

        CREATE TABLE IF NOT EXISTS lxpay_transactions (
          id TEXT PRIMARY KEY,
          merchantId TEXT NOT NULL,
          reference TEXT NOT NULL UNIQUE,
          amount REAL NOT NULL,
          uniqueCode INTEGER NOT NULL DEFAULT 0,
          amountWithCode REAL NOT NULL,
          qrisPayload TEXT,
          status TEXT NOT NULL DEFAULT 'PENDING',
          feeAmount REAL NOT NULL DEFAULT 0,
          netAmount REAL NOT NULL DEFAULT 0,
          payerPaid REAL,
          providerRef TEXT,
          channel TEXT,
          metadata TEXT,
          withdrawRef TEXT,
          createdAt TEXT NOT NULL,
          updatedAt TEXT NOT NULL,
          paidAt TEXT,
          completedAt TEXT,
          cancelledAt TEXT,
          deletedAt TEXT
        );

        CREATE TABLE IF NOT EXISTS lxpay_withdrawals (
          id TEXT PRIMARY KEY,
          merchantId TEXT NOT NULL,
          reference TEXT NOT NULL UNIQUE,
          amount REAL NOT NULL,
          feeAmount REAL NOT NULL DEFAULT 0,
          netAmount REAL NOT NULL DEFAULT 0,
          bankCode TEXT NOT NULL DEFAULT 'QRIS',
          accountIdentifier TEXT NOT NULL,
          accountName TEXT,
          status TEXT NOT NULL DEFAULT 'PENDING',
          holdReleasedAt TEXT,
          holdUpdatedAt TEXT,
          holdRef TEXT,
          processedAt TEXT,
          createdAt TEXT NOT NULL,
          updatedAt TEXT NOT NULL,
          completedAt TEXT,
          cancelledAt TEXT,
          deletedAt TEXT
        );

        CREATE TABLE IF NOT EXISTS lxpay_name_banks (
          id TEXT PRIMARY KEY,
          bankCode TEXT NOT NULL UNIQUE,
          bankName TEXT NOT NULL,
          uriName TEXT,
          updatedAt TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS lxpay_store (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL,
          updatedAt TEXT NOT NULL
        );
      `));
      await addColumnIfMissing(db, 'lxpay_transactions', 'expiresAt', 'TEXT');
      for (const sql of [
        'CREATE INDEX IF NOT EXISTS idx_lxpay_tx_merchant ON lxpay_transactions(merchantId, createdAt)',
        'CREATE INDEX IF NOT EXISTS idx_lxpay_tx_status ON lxpay_transactions(status)',
        'CREATE INDEX IF NOT EXISTS idx_lxpay_wd_merchant ON lxpay_withdrawals(merchantId, createdAt)',
        'CREATE INDEX IF NOT EXISTS idx_lxpay_wd_status ON lxpay_withdrawals(status)',
        'CREATE INDEX IF NOT EXISTS idx_lxpay_merchants_user ON lxpay_merchants(userId)',
      ]) await db.exec(ddl(db, sql));
    },
  },
  {
    id: 8,
    name: 'otp-service',
    async up(db) {
      // OTP-as-a-service: prepaid balance per account, a priced service catalog with volume tiers,
      // one row per OTP delivered (the code itself is only ever stored hashed), top-ups through QRIS
      // and an append-only ledger so every rupiah of balance has a paper trail.
      await db.exec(ddl(db, `
        CREATE TABLE IF NOT EXISTS otp_accounts (
          id TEXT PRIMARY KEY,
          accountId TEXT NOT NULL UNIQUE,
          userId TEXT,
          phone TEXT,
          name TEXT NOT NULL,
          email TEXT,
          apiKey TEXT NOT NULL UNIQUE,
          apiKeyLast4 TEXT,
          status TEXT NOT NULL DEFAULT 'active',
          testMode INTEGER NOT NULL DEFAULT 0,
          balance REAL NOT NULL DEFAULT 0,
          currency TEXT NOT NULL DEFAULT 'IDR',
          discountPercent REAL NOT NULL DEFAULT 0,
          webhookUrl TEXT,
          webhookSecret TEXT,
          totalSent INTEGER NOT NULL DEFAULT 0,
          createdAt TEXT NOT NULL,
          updatedAt TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS otp_services (
          id TEXT PRIMARY KEY,
          code TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL,
          channel TEXT NOT NULL DEFAULT 'whatsapp',
          country TEXT NOT NULL DEFAULT 'ID',
          description TEXT,
          basePrice REAL NOT NULL,
          costPrice REAL NOT NULL DEFAULT 0,
          currency TEXT NOT NULL DEFAULT 'IDR',
          status TEXT NOT NULL DEFAULT 'active',
          senderName TEXT,
          template TEXT,
          sortOrder INTEGER NOT NULL DEFAULT 0,
          createdAt TEXT NOT NULL,
          updatedAt TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS otp_price_tiers (
          id TEXT PRIMARY KEY,
          serviceCode TEXT NOT NULL,
          minQty INTEGER NOT NULL DEFAULT 1,
          unitPrice REAL NOT NULL,
          createdAt TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS otp_orders (
          id TEXT PRIMARY KEY,
          reference TEXT NOT NULL UNIQUE,
          accountId TEXT NOT NULL,
          serviceCode TEXT NOT NULL,
          channel TEXT NOT NULL DEFAULT 'whatsapp',
          phone TEXT NOT NULL,
          otpHash TEXT,
          message TEXT,
          status TEXT NOT NULL DEFAULT 'PENDING',
          price REAL NOT NULL DEFAULT 0,
          provider TEXT,
          providerRef TEXT,
          attempts INTEGER NOT NULL DEFAULT 0,
          expiresAt TEXT,
          sentAt TEXT,
          verifiedAt TEXT,
          failedReason TEXT,
          metadata TEXT,
          createdAt TEXT NOT NULL,
          updatedAt TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS otp_topups (
          id TEXT PRIMARY KEY,
          reference TEXT NOT NULL UNIQUE,
          accountId TEXT NOT NULL,
          amount REAL NOT NULL,
          feeAmount REAL NOT NULL DEFAULT 0,
          totalAmount REAL NOT NULL,
          uniqueCode INTEGER NOT NULL DEFAULT 0,
          qrisPayload TEXT,
          status TEXT NOT NULL DEFAULT 'PENDING',
          channel TEXT NOT NULL DEFAULT 'qris',
          confirmedBy TEXT,
          createdAt TEXT NOT NULL,
          updatedAt TEXT NOT NULL,
          expiresAt TEXT,
          paidAt TEXT,
          cancelledAt TEXT
        );

        CREATE TABLE IF NOT EXISTS otp_ledger (
          id TEXT PRIMARY KEY,
          accountId TEXT NOT NULL,
          type TEXT NOT NULL,
          direction TEXT NOT NULL,
          amount REAL NOT NULL,
          balanceAfter REAL NOT NULL,
          reference TEXT,
          description TEXT,
          actor TEXT,
          metadata TEXT,
          createdAt TEXT NOT NULL
        );
      `));
      for (const sql of [
        'CREATE INDEX IF NOT EXISTS idx_otp_orders_account ON otp_orders(accountId, createdAt)',
        'CREATE INDEX IF NOT EXISTS idx_otp_orders_status ON otp_orders(status)',
        'CREATE INDEX IF NOT EXISTS idx_otp_orders_reference ON otp_orders(reference)',
        'CREATE INDEX IF NOT EXISTS idx_otp_topups_account ON otp_topups(accountId, createdAt)',
        'CREATE INDEX IF NOT EXISTS idx_otp_topups_status ON otp_topups(status)',
        'CREATE INDEX IF NOT EXISTS idx_otp_ledger_account ON otp_ledger(accountId, createdAt)',
        'CREATE INDEX IF NOT EXISTS idx_otp_accounts_user ON otp_accounts(userId)',
        'CREATE INDEX IF NOT EXISTS idx_otp_tiers_service ON otp_price_tiers(serviceCode, minQty)',
      ]) await db.exec(ddl(db, sql));
    },
  },
  {
    id: 9,
    name: 'organizations-and-guest-download-links',
    async up(db) {
      await db.exec(ddl(db, `
        CREATE TABLE IF NOT EXISTS organizations (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          type TEXT NOT NULL DEFAULT 'company',
          status TEXT NOT NULL DEFAULT 'active',
          createdBy TEXT NOT NULL,
          createdAt TEXT NOT NULL,
          updatedAt TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS organization_members (
          id TEXT PRIMARY KEY,
          organizationId TEXT NOT NULL,
          userId TEXT,
          phone TEXT NOT NULL,
          role TEXT NOT NULL DEFAULT 'member',
          status TEXT NOT NULL DEFAULT 'invited',
          invitedBy TEXT NOT NULL,
          createdAt TEXT NOT NULL,
          joinedAt TEXT
        );

        CREATE TABLE IF NOT EXISTS organization_products (
          organizationId TEXT NOT NULL,
          productId TEXT NOT NULL,
          assignedBy TEXT NOT NULL,
          createdAt TEXT NOT NULL,
          PRIMARY KEY (organizationId, productId)
        );

        CREATE TABLE IF NOT EXISTS guest_download_links (
          id TEXT PRIMARY KEY,
          organizationId TEXT NOT NULL,
          productId TEXT NOT NULL,
          tokenHash TEXT NOT NULL UNIQUE,
          createdBy TEXT NOT NULL,
          createdAt TEXT NOT NULL,
          expiresAt TEXT NOT NULL,
          revokedAt TEXT
        );
      `));
      for (const sql of [
        'CREATE UNIQUE INDEX IF NOT EXISTS idx_organization_members_org_phone ON organization_members(organizationId, phone)',
        'CREATE INDEX IF NOT EXISTS idx_organization_members_user ON organization_members(userId, status)',
        'CREATE INDEX IF NOT EXISTS idx_organization_members_phone ON organization_members(phone, status)',
        'CREATE INDEX IF NOT EXISTS idx_organization_products_product ON organization_products(productId)',
        'CREATE INDEX IF NOT EXISTS idx_guest_download_links_org ON guest_download_links(organizationId, createdAt)',
        'CREATE INDEX IF NOT EXISTS idx_guest_download_links_product ON guest_download_links(productId, expiresAt)',
      ]) await db.exec(ddl(db, sql));
    },
  },
  {
    id: 10,
    name: 'product-store-visibility',
    async up(db) {
      await addColumnIfMissing(db, 'products', 'storeVisible', 'INTEGER NOT NULL DEFAULT 1');
    },
  },
  {
    id: 11,
    name: 'private-r2-download-tickets',
    async up(db) {
      await addColumnIfMissing(db, 'download_logs', 'orderId', 'TEXT');
      await addColumnIfMissing(db, 'download_logs', 'entitlementId', 'TEXT');
      await addColumnIfMissing(db, 'download_logs', 'fileName', 'TEXT');
      await db.exec(ddl(db, `
        CREATE TABLE IF NOT EXISTS download_tickets (
          id TEXT PRIMARY KEY,
          productId TEXT NOT NULL,
          entitlementId TEXT NOT NULL,
          orderId TEXT,
          userId TEXT,
          phone TEXT,
          ip TEXT NOT NULL,
          fileName TEXT NOT NULL,
          objectKey TEXT NOT NULL,
          expiresAt TEXT NOT NULL,
          createdAt TEXT NOT NULL,
          usedAt TEXT
        );
        CREATE TABLE IF NOT EXISTS download_usage (
          entitlementId TEXT PRIMARY KEY,
          downloads INTEGER NOT NULL DEFAULT 0
        );
      `));
      for (const sql of [
        'CREATE INDEX IF NOT EXISTS idx_download_tickets_expiry ON download_tickets(expiresAt)',
        'CREATE INDEX IF NOT EXISTS idx_download_logs_entitlement ON download_logs(entitlementId, createdAt)',
        'CREATE INDEX IF NOT EXISTS idx_download_usage_entitlement ON download_usage(entitlementId)',
      ]) await db.exec(ddl(db, sql));
    },
  },
  {
    id: 12,
    name: 'auth-otp-resend-cooldown',
    async up(db) {
      await db.exec(ddl(db, `
        CREATE TABLE IF NOT EXISTS auth_otp_cooldowns (
          phone TEXT PRIMARY KEY,
          sendCount INTEGER NOT NULL DEFAULT 0,
          lastSentAt TEXT,
          pendingAt TEXT,
          pendingToken TEXT
        );
      `));
    },
  },
  {
    id: 13,
    name: 'orders-email-invoicing',
    async up(db) {
      // Invoice emails are sent to this address (collected at checkout); NULL for legacy orders.
      await addColumnIfMissing(db, 'orders', 'email', 'TEXT');
      await db.exec(ddl(db, 'CREATE INDEX IF NOT EXISTS idx_orders_email ON orders(email)'));
    },
  },
  {
    id: 14,
    name: 'email-reminders-and-user-email-lifecycle',
    async up(db) {
      // Bookkeeping so every reminder/alert email is sent exactly once per milestone.
      await db.exec(ddl(db, `
        CREATE TABLE IF NOT EXISTS reminder_sends (
          id TEXT PRIMARY KEY,
          entityType TEXT NOT NULL,
          entityId TEXT NOT NULL,
          kind TEXT NOT NULL,
          sentAt TEXT NOT NULL
        );
      `));
      await db.exec(ddl(db, 'CREATE UNIQUE INDEX IF NOT EXISTS idx_reminder_unique ON reminder_sends(entityType, entityId, kind)'));
      // Email verification + new-login detection on user accounts.
      await addColumnIfMissing(db, 'users', 'emailVerifiedAt', 'TEXT');
      await addColumnIfMissing(db, 'users', 'emailVerifyToken', 'TEXT');
      await addColumnIfMissing(db, 'users', 'emailVerifyExpiresAt', 'TEXT');
      await addColumnIfMissing(db, 'users', 'lastLoginAt', 'TEXT');
      await addColumnIfMissing(db, 'users', 'lastLoginIp', 'TEXT');
    },
  },
];
let migrated: Promise<void> | null = null;
/**
 * A Db that executes nothing and only remembers the SQL it is given. Replaying an already-applied
 * migration against it registers that migration's camelCase column names, which Postgres folds to
 * lower case; without this, columns added by migrations from an earlier boot (e.g. rh_projects.apiKey)
 * came back as "apikey" and read as undefined.
 */
function identifierRecorder(dialect: Db['dialect']): Db {
  const recorder: Db = {
    dialect,
    async get(sql) { registerIdentifiers(sql); return undefined; },
    async all(sql) { registerIdentifiers(sql); return []; },
    async run(sql) { registerIdentifiers(sql); return { changes: 0 }; },
    async exec(sql) { registerIdentifiers(sql); },
    async tx(fn) { return fn(recorder); },
    async close() { },
  };
  return recorder;
}
export function runMigrations(db: Db = getDb()) {
  if (!migrated) {
    migrated = (async () => {
      await db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (id INTEGER PRIMARY KEY, name TEXT NOT NULL, appliedAt TEXT NOT NULL)');
      registerIdentifiers(BASE_SCHEMA);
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
export function resetMigrationState() {
  migrated = null;
}
