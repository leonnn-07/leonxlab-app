"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.orderRoutes = void 0;
const express_1 = require("express");
const zod_1 = require("zod");
const node_crypto_1 = require("node:crypto");
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const connection_1 = require("@database/connection");
exports.orderRoutes = (0, express_1.Router)();
// Helper: hitung expiresAt dari productId
function calcExpiresAt(productId) {
    const now = new Date();
    if (productId.includes('monthly')) {
        now.setMonth(now.getMonth() + 1);
        return now.toISOString();
    }
    if (productId.includes('yearly')) {
        now.setFullYear(now.getFullYear() + 1);
        return now.toISOString();
    }
    return null; // lifetime
}
// Helper: resolve productId slug → UUID di DB
function resolveProductId(productId) {
    const db = (0, connection_1.getDatabase)();
    let product = db.prepare('SELECT id, slug, name, testModeEnabled FROM products WHERE id = ?').get(productId);
    if (product)
        return product;
    const allProducts = db.prepare('SELECT id, slug, name, testModeEnabled FROM products').all();
    const baseSlug = productId.replace(/-trial$|-monthly$|-yearly$|-lifetime$/, '');
    return allProducts.find((p) => p.slug === productId || p.slug === baseSlug) || null;
}
// Pastikan kolom opsional ada (migrasi aman)
function ensureColumns() {
    const db = (0, connection_1.getDatabase)();
    const extras = [
        `ALTER TABLE orders ADD COLUMN dx3Code TEXT`,
        `ALTER TABLE orders ADD COLUMN waNumber TEXT`,
        `ALTER TABLE orders ADD COLUMN title TEXT`,
        `ALTER TABLE orders ADD COLUMN organizer TEXT`,
        `ALTER TABLE orders ADD COLUMN proofUrl TEXT`,
        `ALTER TABLE orders ADD COLUMN proofSubmittedAt TEXT`,
        `ALTER TABLE orders ADD COLUMN year INTEGER`,
        `ALTER TABLE orders ADD COLUMN licenseCode TEXT`,
        `ALTER TABLE orders ADD COLUMN licenseType TEXT`,
        `ALTER TABLE orders ADD COLUMN licenseExpiresAt TEXT`,
        `ALTER TABLE orders ADD COLUMN paymentAmount REAL`,
        `ALTER TABLE orders ADD COLUMN paymentExpiresAt TEXT`,
        `ALTER TABLE orders ADD COLUMN paymentMatchedAt TEXT`,
        `ALTER TABLE orders ADD COLUMN paymentTransactionId TEXT`,
    ];
    for (const sql of extras) {
        try {
            db.exec(sql);
        }
        catch { /* already exists */ }
    }
}
exports.orderRoutes.get('/', (_req, res) => {
    const db = (0, connection_1.getDatabase)();
    return res.json(db.prepare('SELECT * FROM orders ORDER BY createdAt DESC').all());
});
exports.orderRoutes.get('/:id', (req, res) => {
    ensureColumns();
    const db = (0, connection_1.getDatabase)();
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
    if (!order)
        return res.status(404).json({ error: 'Order not found' });
    return res.json(order);
});
exports.orderRoutes.get('/by-phone/:phone', (req, res) => {
    ensureColumns();
    const raw = String(req.params.phone || '').replace(/\D/g, '');
    const variants = new Set();
    if (raw) {
        variants.add(raw);
        if (raw.startsWith('62'))
            variants.add(raw.replace(/^62/, '0'));
        if (raw.startsWith('0'))
            variants.add(raw.replace(/^0/, '62'));
    }
    const db = (0, connection_1.getDatabase)();
    const clauses = Array.from(variants).map(() => 'o.waNumber LIKE ?').join(' OR ');
    const params = Array.from(variants).map((value) => `%${value}%`);
    if (!clauses || params.length === 0) {
        return res.json([]);
    }
    const sql = `SELECT o.*, p.name AS productName FROM orders o LEFT JOIN products p ON p.id = o.productId WHERE ${clauses} ORDER BY o.createdAt DESC`;
    return res.json(db.prepare(sql).all(...params));
});
exports.orderRoutes.post('/', (req, res) => {
    ensureColumns();
    const schema = zod_1.z.object({
        customerId: zod_1.z.string(),
        productId: zod_1.z.string(),
        status: zod_1.z.enum(['PENDING', 'WAITING_PAYMENT', 'PAYMENT_SUBMITTED', 'PAID', 'CANCELLED', 'EXPIRED', 'REFUNDED']).default('PENDING'),
        total: zod_1.z.number().nonnegative(),
        currency: zod_1.z.string().default('IDR'),
        title: zod_1.z.string().optional(),
        organizer: zod_1.z.string().optional(),
        waNumber: zod_1.z.string().optional(),
        year: zod_1.z.number().int().positive().optional(),
        licenseType: zod_1.z.string().optional(),
        licenseExpiresAt: zod_1.z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: 'Invalid order payload' });
    const resolvedProduct = resolveProductId(parsed.data.productId);
    const realProductId = resolvedProduct?.id ?? parsed.data.productId;
    const db = (0, connection_1.getDatabase)();
    const orderId = (0, node_crypto_1.randomUUID)();
    const dx3Suffix = (0, node_crypto_1.randomBytes)(8).toString('base64').replace(/[^A-Za-z0-9]/g, '').slice(0, 13).toUpperCase();
    const dx3Code = `DX3${dx3Suffix}`;
    const isTrial = parsed.data.licenseType === 'trial';
    if (isTrial && (!resolvedProduct || Number(resolvedProduct.testModeEnabled) !== 1)) {
        return res.status(400).json({ error: 'Testing mode is disabled for this product' });
    }
    if (isTrial && parsed.data.total !== 1) {
        return res.status(400).json({ error: 'Testing mode must use a total of Rp 1' });
    }
    const openAmounts = new Set(db.prepare("SELECT paymentAmount FROM orders WHERE status = 'WAITING_PAYMENT'").all().map((row) => Number(row.paymentAmount)));
    let uniqueSuffix = 100 + Math.floor(Math.random() * 900);
    while (openAmounts.has(parsed.data.total + uniqueSuffix))
        uniqueSuffix = 100 + Math.floor(Math.random() * 900);
    const paymentAmount = isTrial ? parsed.data.total : parsed.data.total + uniqueSuffix;
    const paymentMinutes = isTrial ? 5 : 10;
    const paymentExpiresAt = new Date(Date.now() + paymentMinutes * 60 * 1000).toISOString();
    const now = new Date().toISOString();
    db.prepare(`INSERT INTO orders (id, customerId, productId, status, total, currency, dx3Code, title, organizer, waNumber, year, licenseType, licenseExpiresAt, paymentAmount, paymentExpiresAt, createdAt, updatedAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(orderId, parsed.data.customerId, realProductId, parsed.data.status, parsed.data.total, parsed.data.currency, dx3Code, parsed.data.title || null, parsed.data.organizer || null, parsed.data.waNumber || null, parsed.data.year || null, parsed.data.licenseType || null, parsed.data.licenseExpiresAt || null, paymentAmount, paymentExpiresAt, now, now);
    return res.status(201).json({ ok: true, orderId, dx3Code, paymentAmount, paymentExpiresAt });
});
// PATCH status order (dipakai bot saat user kirim foto bukti)
exports.orderRoutes.post('/:id/status', (req, res) => {
    const allowed = ['PENDING', 'WAITING_PAYMENT', 'PAYMENT_SUBMITTED', 'PAID', 'CANCELLED', 'EXPIRED', 'REFUNDED'];
    const { status } = req.body;
    if (!status || !allowed.includes(status))
        return res.status(400).json({ error: 'Invalid status' });
    const db = (0, connection_1.getDatabase)();
    db.prepare('UPDATE orders SET status = ?, updatedAt = ? WHERE id = ?').run(status, new Date().toISOString(), req.params.id);
    return res.json({ ok: true });
});
exports.orderRoutes.post('/:id/payment-proof', async (req, res) => {
    ensureColumns();
    const { proofUrl: submittedProofUrl, proofData, customerName, productName } = req.body ?? {};
    let proofUrl = submittedProofUrl;
    if (typeof proofData === 'string' && /^data:image\/(png|jpe?g|webp);base64,/.test(proofData)) {
        const match = proofData.match(/^data:image\/(png|jpe?g|webp);base64,(.+)$/);
        if (!match)
            return res.status(400).json({ error: 'Invalid payment proof image' });
        const extension = match[1] === 'jpeg' ? 'jpg' : match[1];
        const uploadDir = node_path_1.default.resolve(process.cwd(), 'data', 'payment-proofs');
        node_fs_1.default.mkdirSync(uploadDir, { recursive: true });
        const filename = `${(0, node_crypto_1.randomUUID)()}.${extension}`;
        node_fs_1.default.writeFileSync(node_path_1.default.join(uploadDir, filename), Buffer.from(match[2], 'base64'));
        proofUrl = `/uploads/payment-proofs/${filename}`;
    }
    if (!proofUrl || typeof proofUrl !== 'string' || (!proofUrl.startsWith('http') && !proofUrl.startsWith('/uploads/'))) {
        return res.status(400).json({ error: 'Upload a proof image or provide a valid URL' });
    }
    const db = (0, connection_1.getDatabase)();
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
    if (!order)
        return res.status(404).json({ error: 'Order not found' });
    const now = new Date().toISOString();
    db.prepare(`UPDATE orders SET status = ?, proofUrl = ?, proofSubmittedAt = ?, updatedAt = ? WHERE id = ?`).run('PAYMENT_SUBMITTED', proofUrl, now, now, req.params.id);
    try {
        const botBaseUrl = process.env.BOT_API_BASE || 'http://127.0.0.1:4002';
        const orderUrl = `${process.env.APP_URL || 'http://localhost:5175'}/orders/${order.id}`;
        const notification = {
            orderId: order.id,
            customerName: customerName || 'Customer',
            amount: Number(order.total || 0),
            proofUrl: proofUrl.startsWith('/') ? `${process.env.APP_URL || 'http://localhost:3002'}${proofUrl}` : proofUrl,
            productName: productName || order.title || order.id,
            orderUrl,
        };
        let lastFailure = 'WhatsApp bot tidak merespons';
        for (let attempt = 0; attempt < 3; attempt += 1) {
            const response = await fetch(`${botBaseUrl}/bot/notify-new-payment`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(notification),
            });
            if (response.ok)
                break;
            const body = await response.text().catch(() => '');
            lastFailure = body || `Bot returned HTTP ${response.status}`;
            if (attempt < 2)
                await new Promise((resolve) => setTimeout(resolve, 1000));
            if (attempt === 2)
                throw new Error(lastFailure);
        }
    }
    catch (e) {
        console.error('Failed to notify owner about payment proof:', e instanceof Error ? e.message : e);
    }
    return res.json({ ok: true, orderId: order.id, status: 'PAYMENT_SUBMITTED' });
});
// PATCH waNumber (nomor WA pembeli, disimpan setelah order dibuat)
exports.orderRoutes.patch('/:id/wa', (req, res) => {
    ensureColumns();
    const { waNumber } = req.body;
    if (!waNumber)
        return res.status(400).json({ error: 'waNumber required' });
    const db = (0, connection_1.getDatabase)();
    db.prepare('UPDATE orders SET waNumber = ? WHERE id = ?').run(waNumber, req.params.id);
    return res.json({ ok: true });
});
// POST approve — generate license and expose it through the website order page
exports.orderRoutes.post('/:id/approve', async (req, res) => {
    const db = (0, connection_1.getDatabase)();
    const requestedId = String(req.params.id || '').trim();
    const order = db.prepare('SELECT * FROM orders WHERE LOWER(id) = LOWER(?) OR UPPER(dx3Code) = UPPER(?)').get(requestedId, requestedId);
    if (!order)
        return res.status(404).json({ error: 'Order not found' });
    const orderId = order.id;
    if (order.status === 'PAID' && order.licenseCode) {
        return res.json({
            ok: true,
            alreadyApproved: true,
            orderId,
            compactCode: order.licenseCode,
            expiresAt: order.licenseExpiresAt || null,
        });
    }
    // Mark paid
    db.prepare('UPDATE orders SET status = ?, updatedAt = ? WHERE id = ?').run('PAID', new Date().toISOString(), orderId);
    try {
        const expiresAt = order.licenseExpiresAt || calcExpiresAt(order.productId);
        const licenseType = order.licenseType || (order.productId.includes('yearly')
            ? 'Yearly License'
            : order.productId.includes('monthly')
                ? 'Monthly License'
                : 'Lifetime License');
        const licensePayload = {
            productId: order.productId,
            customerId: order.customerId,
            // Sertakan title & organizer untuk license-manager (field wajib di generateLicense)
            title: order.title || 'DonasiX3 Event',
            organizer: order.organizer || 'Unknown',
            licenseType,
            environment: 'production',
            operatingDate: new Date().toISOString(),
            expiresAt,
            maxActivations: 3,
            features: [],
        };
        const apiPort = process.env.PORT || '3002';
        const createRes = await fetch(`http://127.0.0.1:${apiPort}/api/licenses`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(licensePayload),
        });
        const createJson = await createRes.json();
        // compactCode = kode pendek 16 digit dari leonxlab license-manager (XX-XXXX-XXXX-XXXX)
        const compactCode = createJson.license?.compactCode || createJson.compactCode || '-';
        db.prepare('UPDATE orders SET licenseCode = ? WHERE id = ?').run(compactCode, orderId);
        return res.json({ ok: true, orderId, compactCode, expiresAt, license: createJson });
    }
    catch (e) {
        console.error('approve error:', e);
        return res.status(500).json({ error: 'license creation failed', detail: e.message });
    }
});
