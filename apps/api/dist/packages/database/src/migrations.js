"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.runMigrations = runMigrations;
const connection_js_1 = require("./connection.js");
function runMigrations() {
    const db = (0, connection_js_1.getDatabase)();
    db.exec(`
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
      createdAt TEXT NOT NULL,
      FOREIGN KEY (productId) REFERENCES products(id)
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
      createdAt TEXT NOT NULL,
      FOREIGN KEY (productId) REFERENCES products(id)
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
      createdAt TEXT NOT NULL,
      FOREIGN KEY (customerId) REFERENCES customers(id)
    );

    CREATE TABLE IF NOT EXISTS license_activations (
      id TEXT PRIMARY KEY,
      licenseId TEXT NOT NULL,
      appId TEXT,
      activatedAt TEXT NOT NULL,
      metadata TEXT,
      FOREIGN KEY (licenseId) REFERENCES licenses(id)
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
      updatedAt TEXT NOT NULL,
      FOREIGN KEY (customerId) REFERENCES customers(id),
      FOREIGN KEY (productId) REFERENCES products(id)
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id TEXT PRIMARY KEY,
      orderId TEXT NOT NULL,
      productId TEXT NOT NULL,
      licenseType TEXT NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 1,
      unitPrice REAL NOT NULL,
      createdAt TEXT NOT NULL,
      FOREIGN KEY (orderId) REFERENCES orders(id),
      FOREIGN KEY (productId) REFERENCES products(id)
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
      updatedAt TEXT NOT NULL,
      FOREIGN KEY (orderId) REFERENCES orders(id)
    );

    CREATE TABLE IF NOT EXISTS invoices (
      id TEXT PRIMARY KEY,
      orderId TEXT NOT NULL,
      customerId TEXT NOT NULL,
      amount REAL NOT NULL,
      currency TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'draft',
      issuedAt TEXT NOT NULL,
      pdfUrl TEXT,
      FOREIGN KEY (orderId) REFERENCES orders(id),
      FOREIGN KEY (customerId) REFERENCES customers(id)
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
  `);
    try {
        db.exec('ALTER TABLE products ADD COLUMN testModeEnabled INTEGER NOT NULL DEFAULT 0');
    }
    catch { }
    try {
        db.exec('ALTER TABLE customers ADD COLUMN phone TEXT');
    }
    catch { }
    const indexesSql = `
    CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
    CREATE INDEX IF NOT EXISTS idx_customers_email ON customers(email);
    CREATE INDEX IF NOT EXISTS idx_products_slug ON products(slug);
    CREATE INDEX IF NOT EXISTS idx_products_status ON products(status);
    CREATE INDEX IF NOT EXISTS idx_licenses_reference ON licenses(referenceCode);
    CREATE INDEX IF NOT EXISTS idx_licenses_license_id ON licenses(licenseId);
    CREATE INDEX IF NOT EXISTS idx_licenses_product_id ON licenses(productId);
    CREATE INDEX IF NOT EXISTS idx_licenses_customer_id ON licenses(customerId);
    CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
    CREATE INDEX IF NOT EXISTS idx_orders_customer_id ON orders(customerId);
    CREATE INDEX IF NOT EXISTS idx_payments_order_id ON payments(orderId);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs(entity);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON audit_logs(actor);
  `;
    db.exec(indexesSql);
    // ── Column migrations (ALTER TABLE for existing DBs) ────────────────────────
    // SQLite does not support IF NOT EXISTS on ALTER TABLE, so we check pragma first.
    const alterColumns = [
        { table: 'users', column: 'phone', definition: 'TEXT' },
        { table: 'customers', column: 'phone', definition: 'TEXT' },
        { table: 'licenses', column: 'compactCode', definition: 'TEXT' },
        { table: 'licenses', column: 'offlineLicenseCode', definition: 'TEXT' },
    ];
    for (const { table, column, definition } of alterColumns) {
        const cols = db.pragma(`table_info(${table})`);
        const exists = cols.some((c) => c.name === column);
        if (!exists) {
            db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
            console.log(`[migration] Added column ${table}.${column}`);
        }
    }
    // Add indexes that depend on the altered columns (safe to run after ALTER)
    try {
        db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_licenses_compact_code ON licenses(compactCode)');
    }
    catch { }
    try {
        db.exec('CREATE INDEX IF NOT EXISTS idx_licenses_expires_at ON licenses(expiresAt)');
    }
    catch { }
}
