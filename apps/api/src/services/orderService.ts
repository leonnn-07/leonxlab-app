import { randomBytes, randomUUID } from 'node:crypto';
import { getDb, type Db } from '@database/connection';
import { config } from '../config.js';
import { licenseService } from './licenseService.js';
import { createPakasirTransaction, getPakasirStatus, isPakasirConfigured, PAKASIR_LIMITS, paymentLinkFor } from './pakasirService.js';
import { makeDynamicQris, qrDataUrl } from './qrService.js';
import { notifyLicenseIssued } from './notifyService.js';
import { sendInvoiceEmail, sendPaymentReceiptEmail, sendOrderCancelledEmail } from './emailService.js';
import { isPlaceholderEmail } from './authService.js';
import { lxpayService } from './lxpayService.js';
import { lmService } from './lmService.js';
import { rhService } from './rhService.js';

export type PlanId = 'monthly' | 'yearly' | 'trial';
export type Plan = { id: PlanId; label: string; days: number; price: number; trial: boolean };

const TEST_PLAN_PRICE = Number(process.env.TEST_PLAN_PRICE || PAKASIR_LIMITS.qris.min);

/** Server-side price list. The browser only chooses a plan id; it never sends a price. */
export function plansForProduct(product: { price: number; slug?: string; testModeEnabled?: number | boolean }): Plan[] {
  // Free store apps (price 0) are downloaded, not bought.
  if (Number(product.price || 0) <= 0) return [];
  const monthly = Math.max(1, Math.round(Number(product.price || 0)));
  // License Manager and ReleaseHub are monthly subscriptions; DonasiX3 offers a monthly and a yearly event license.
  const plans: Plan[] = product.slug === 'license-manager' || product.slug === 'releasehub'
    ? [{ id: 'monthly', label: '1 Bulan', days: 30, price: monthly, trial: false }]
    : [
      { id: 'monthly', label: '1 Bulan', days: 31, price: monthly, trial: false },
      { id: 'yearly', label: '1 Tahun', days: 360, price: monthly * 2, trial: false },
    ];
  if (Number(product.testModeEnabled) === 1 || product.testModeEnabled === true) {
    plans.push({ id: 'trial', label: 'Uji Pembayaran', days: 31, price: TEST_PLAN_PRICE, trial: true });
  }
  return plans;
}

function normalizeWa(raw: string) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('62')) return digits;
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

export function normalizeWaNumber(raw: string) {
  return normalizeWa(raw);
}

const normalizeEmail = (value: string) => String(value || '').trim().toLowerCase();
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Finds or creates the customer row for a WhatsApp number. */
async function ensureCustomer(db: Db, waNumber: string, name: string, company: string | null) {
  const now = new Date().toISOString();
  const email = `${waNumber}@wa.leonxlab.app`;
  let customer = await db.get('SELECT id FROM customers WHERE email = ? OR phone = ?', [email, waNumber]);
  if (!customer) {
    customer = { id: randomUUID() };
    await db.run('INSERT INTO customers (id, name, email, phone, company, status, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (email) DO NOTHING',
      [customer.id, name, email, waNumber, company, 'active', now]);
    customer = (await db.get('SELECT id FROM customers WHERE email = ?', [email])) || customer;
  }
  return customer as { id: string };
}

function newOrderCode() {
  return `DX3${randomBytes(8).toString('hex').toUpperCase().slice(0, 12)}`;
}

const PAYMENT_WINDOW_MINUTES = Number(process.env.PAYMENT_WINDOW_MINUTES || 30);
const GOPAY_WINDOW_MINUTES = Number(process.env.GOPAY_WINDOW_MINUTES || 10);

export type PaymentView = {
  provider: 'pakasir' | 'gopay' | 'lxpay';
  method: string;
  status: string;
  amount: number;
  fee: number;
  totalPayment: number;
  qrString: string | null;
  qrImage: string | null;
  vaNumber: string | null;
  paymentLink: string | null;
  expiresAt: string | null;
  isSandbox: boolean;
};

async function paymentView(row: any): Promise<PaymentView> {
  let metadata: any = {};
  try { metadata = JSON.parse(row.metadata || '{}'); } catch { metadata = {}; }
  return {
    provider: row.provider,
    method: row.method || 'qris',
    status: row.status,
    amount: Number(row.amount),
    fee: Number(row.fee || 0),
    totalPayment: Number(row.totalPayment || row.amount),
    qrString: row.qrCode || null,
    qrImage: row.qrCode ? await qrDataUrl(row.qrCode) : null,
    vaNumber: metadata.vaNumber || null,
    paymentLink: row.provider === 'pakasir' && row.providerRef ? paymentLinkFor(row.providerRef) : null,
    expiresAt: row.expiresAt || null,
    isSandbox: Number(row.isSandbox) === 1,
  };
}

async function createPakasirPayment(db: Db, order: any) {
  const txn = await createPakasirTransaction(order.dx3Code, Number(order.total));
  const now = new Date().toISOString();
  const expiresAt = txn.expiredAt || new Date(Date.now() + PAYMENT_WINDOW_MINUTES * 60_000).toISOString();
  await db.run(
    `INSERT INTO payments (id, orderId, provider, status, amount, currency, qrCode, metadata, createdAt, updatedAt, providerRef, method, fee, totalPayment, expiresAt, isSandbox)
     VALUES (?, ?, 'pakasir', 'PENDING', ?, 'IDR', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (provider, providerRef) DO NOTHING`,
    [randomUUID(), order.id, txn.amount, txn.qrString, JSON.stringify({ vaNumber: txn.vaNumber, paymentLink: txn.paymentLink }), now, now,
      txn.txnId, txn.method, txn.fee, txn.totalPayment, expiresAt, txn.isSandbox ? 1 : 0],
  );
  await db.run("UPDATE orders SET paymentProvider = 'pakasir', paymentAmount = ?, paymentExpiresAt = ?, updatedAt = ? WHERE id = ?",
    [txn.totalPayment, expiresAt, now, order.id]);
}

async function createGopayPayment(db: Db, order: any) {
  const isTrial = order.plan === 'trial';
  const open = await db.all<{ paymentAmount: number }>("SELECT paymentAmount FROM orders WHERE status = 'WAITING_PAYMENT' AND paymentProvider = 'gopay'");
  const taken = new Set(open.map((row) => Number(row.paymentAmount)));
  let amount = Number(order.total);
  if (!isTrial) {
    let suffix = 100 + Math.floor(Math.random() * 900);
    for (let guard = 0; taken.has(amount + suffix) && guard < 2000; guard += 1) suffix = 100 + Math.floor(Math.random() * 900);
    amount += suffix;
  }
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + GOPAY_WINDOW_MINUTES * 60_000).toISOString();
  await db.run(
    `INSERT INTO payments (id, orderId, provider, status, amount, currency, qrCode, metadata, createdAt, updatedAt, providerRef, method, fee, totalPayment, expiresAt)
     VALUES (?, ?, 'gopay', 'PENDING', ?, 'IDR', ?, '{}', ?, ?, ?, 'qris', 0, ?, ?)`,
    [randomUUID(), order.id, amount, makeDynamicQris(amount, config.qrisString), now, now, `${order.id}:${amount}`, amount, expiresAt],
  );
  await db.run("UPDATE orders SET paymentProvider = 'gopay', paymentAmount = ?, paymentExpiresAt = ?, updatedAt = ? WHERE id = ?",
    [amount, expiresAt, now, order.id]);
}

export const orderService = {
  async getProductBySlug(slug: string) {
    return getDb().get("SELECT * FROM products WHERE slug = ? AND status = 'published' AND storeVisible = 1", [slug]);
  },

  async checkout(input: { productSlug: string; plan: PlanId; title: string; organizer: string; waNumber: string; email?: string; customerName?: string; renewRef?: string }) {
    const db = getDb();
    const product = await this.getProductBySlug(input.productSlug);
    if (!product) return { ok: false as const, status: 404, error: 'Produk tidak ditemukan' };
    const plan = plansForProduct(product).find((p) => p.id === input.plan);
    if (!plan) return { ok: false as const, status: 400, error: 'Paket lisensi tidak tersedia' };
    const waNumber = normalizeWa(input.waNumber);
    if (!/^62\d{8,13}$/.test(waNumber)) return { ok: false as const, status: 400, error: 'Nomor WhatsApp tidak valid' };
    const email = normalizeEmail(input.email || '');
    if (email && !EMAIL_RE.test(email)) return { ok: false as const, status: 400, error: 'Alamat email tidak valid' };
    let renewRef: string | null = null;
    if (input.renewRef && product.slug === 'releasehub') {
      // Renewal of an existing ReleaseHub project (1 purchase = 1 project; renewals extend, not add).
      const project = await rhService.byProjectId(input.renewRef);
      if (!project) return { ok: false as const, status: 404, error: 'Project ID untuk perpanjangan tidak ditemukan' };
      renewRef = project.projectId;
    }

    const now = new Date().toISOString();
    const customer = await ensureCustomer(db, waNumber, input.customerName || input.title, input.organizer);

    const order = {
      id: randomUUID(),
      customerId: customer.id,
      productId: product.id,
      status: 'WAITING_PAYMENT',
      total: plan.price,
      currency: 'IDR',
      dx3Code: newOrderCode(),
      title: input.title,
      organizer: input.organizer,
      waNumber,
      email: email || null,
      year: new Date().getFullYear(),
      licenseType: plan.trial ? 'Trial License' : plan.id === 'yearly' ? 'Yearly License' : 'Monthly License',
      plan: plan.id,
    };
    await db.run(
      `INSERT INTO orders (id, customerId, productId, status, total, currency, dx3Code, title, organizer, waNumber, email, year, licenseType, plan, renewRef, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [order.id, order.customerId, order.productId, order.status, order.total, order.currency, order.dx3Code, order.title, order.organizer,
        order.waNumber, order.email, order.year, order.licenseType, order.plan, renewRef, now, now],
    );

    let fallbackReason: string | null = null;
    let lxpayReference: string | null = null;
    let lxpayAmountWithCode = 0;

    // Site checkout pays through LeonXLab's own LxPay gateway when the platform merchant exists.
    const platform = await lxpayService.ensurePlatformMerchant(db);
    if (platform) {
      try {
        const { transaction } = await lxpayService.createTransaction({
          merchant: platform,
          amount: order.total,
          reference: `ord_${order.id}`,
          metadata: { orderId: order.id, productSlug: product.slug, plan: order.plan },
          expiresInMinutes: PAYMENT_WINDOW_MINUTES,
        });
        await db.run(
          `INSERT INTO payments (id, orderId, provider, status, amount, currency, qrCode, metadata, createdAt, updatedAt, providerRef, method, fee, totalPayment, expiresAt, isSandbox)
           VALUES (?, ?, 'lxpay', 'PENDING', ?, 'IDR', ?, ?, ?, ?, ?, 'qris', ?, ?, ?, 0)`,
          [randomUUID(), order.id, order.total, transaction.qrisPayload, JSON.stringify({ orderId: order.id }), now, now, transaction.reference, transaction.feeAmount, transaction.amountWithCode, transaction.expiresAt],
        );
        await db.run("UPDATE orders SET paymentProvider = 'lxpay', paymentAmount = ?, paymentExpiresAt = ?, updatedAt = ? WHERE id = ?",
          [transaction.amountWithCode, transaction.expiresAt, now, order.id]);
        lxpayReference = transaction.reference;
        lxpayAmountWithCode = transaction.amountWithCode;
      } catch (error) {
        fallbackReason = error instanceof Error ? error.message : String(error);
        console.error('[checkout] LxPay unavailable, using Pakasir/GoPay fallback:', fallbackReason);
      }
    }

    if (!lxpayReference) {
      if (isPakasirConfigured()) {
        try {
          await createPakasirPayment(db, order);
        } catch (error) {
          fallbackReason = error instanceof Error ? error.message : String(error);
          console.error('[checkout] Pakasir unavailable, using GoPay fallback:', fallbackReason);
        }
      } else {
        fallbackReason = 'Pakasir belum dikonfigurasi';
      }
      if (fallbackReason) await createGopayPayment(db, order);
    }

    const payment = await this.currentPayment(order.id);

    // Invoice by email (best-effort — checkout must not depend on email delivery).
    if (order.email) {
      void sendInvoiceEmail({
        to: order.email,
        customerName: input.customerName || input.title,
        orderId: order.id,
        productName: product.name,
        planLabel: plan.label,
        amount: order.total,
        fee: 0,
        total: order.total,
        payUrl: `${config.appUrl.replace(/\/$/, '')}/orders/${order.id}`,
        expiresAt: payment?.expiresAt || null,
      }).catch(() => { });
    }

    return { ok: true as const, orderId: order.id, dx3Code: order.dx3Code, payment, fallbackReason, lxpay: lxpayReference ? { reference: lxpayReference, amountWithCode: lxpayAmountWithCode } : null };
  },

  async currentPayment(orderId: string): Promise<PaymentView | null> {
    const row = await getDb().get("SELECT * FROM payments WHERE orderId = ? AND status IN ('PENDING', 'PAID') ORDER BY CASE status WHEN 'PAID' THEN 0 ELSE 1 END, createdAt DESC LIMIT 1", [orderId]);
    return row ? paymentView(row) : null;
  },

  /** Customer-initiated switch to the GoPay QRIS backup (Pakasir transaction stays valid). */
  async useFallback(orderId: string) {
    const db = getDb();
    const order = await db.get('SELECT * FROM orders WHERE id = ?', [orderId]);
    if (!order) return { ok: false as const, status: 404, error: 'Order tidak ditemukan' };
    if (order.status !== 'WAITING_PAYMENT') return { ok: false as const, status: 409, error: 'Order tidak sedang menunggu pembayaran' };
    if (order.paymentProvider !== 'gopay') await createGopayPayment(db, order);
    return { ok: true as const, payment: await this.currentPayment(orderId) };
  },

  /** Customer-initiated cancellation of an unpaid order (the unguessable id acts as the token). */
  async cancelByCustomer(orderId: string) {
    const db = getDb();
    const order = await db.get(
      `SELECT o.id, o.status, o.email, p.name AS productName FROM orders o LEFT JOIN products p ON p.id = o.productId WHERE o.id = ?`, [orderId]);
    if (!order) return { ok: false as const, status: 404, error: 'Order tidak ditemukan' };
    if (order.status !== 'WAITING_PAYMENT') return { ok: false as const, status: 409, error: 'Hanya pesanan yang menunggu pembayaran bisa dibatalkan' };
    await db.run("UPDATE orders SET status = 'CANCELLED', updatedAt = ? WHERE id = ?", [new Date().toISOString(), orderId]);
    await db.run("UPDATE payments SET status = 'CANCELLED', updatedAt = ? WHERE orderId = ? AND status = 'PENDING'", [new Date().toISOString(), orderId]);
    if (order.email && !isPlaceholderEmail(order.email)) {
      void sendOrderCancelledEmail({ to: order.email, orderId, productName: order.productName || 'pesanan Anda' }).catch(() => { });
    }
    return { ok: true as const };
  },

  /** Public, sanitized order view (the unguessable order id acts as the access token). */
  async publicOrder(orderId: string) {
    const db = getDb();
    const order = await db.get(
      `SELECT o.id, o.status, o.title, o.organizer, o.year, o.total, o.currency, o.dx3Code, o.licenseCode, o.licenseExpiresAt, o.licenseType,
              o.plan, o.paymentProvider, o.paymentAmount, o.paymentExpiresAt, o.proofUrl, o.createdAt, o.paidAt, o.lmAccountId, o.rhProjectId,
              p.name AS productName, p.slug AS productSlug, p.icon AS productIcon
       FROM orders o LEFT JOIN products p ON p.id = o.productId WHERE o.id = ?`, [orderId]);
    if (!order) return null;
    const license = order.licenseCode && order.productSlug === 'donasix3' ? await licenseService.getByOrderId(orderId) : null;
    const { lmAccountId, rhProjectId, ...rest } = order;
    return {
      ...rest,
      licenseManager: lmAccountId && order.status === 'PAID' ? await lmService.ownerView(lmAccountId) : null,
      releaseHub: rhProjectId && order.status === 'PAID' ? await rhService.ownerView(rhProjectId) : null,
      proofUrl: order.proofUrl ? `/api/orders/${order.id}/proof` : null,
      offlineLicenseCode: license?.offlineLicenseCode || null,
      payment: order.status === 'WAITING_PAYMENT' ? await this.currentPayment(orderId) : null,
    };
  },

  /**
   * Marks an order paid and issues its license exactly once, however many times it is called
   * (webhook retries, reconciler, admin approval, GoPay poller racing each other).
   */
  async markPaidAndIssue(orderId: string, source: { provider: string; providerRef?: string | null; actor?: string; notify?: boolean }) {
    const db = getDb();
    const outcome = await db.tx(async (tx) => {
      // Row lock on Postgres serializes concurrent webhook/reconciler calls; SQLite transactions are already exclusive.
      const order = await tx.get(`SELECT * FROM orders WHERE id = ?${tx.dialect === 'postgres' ? ' FOR UPDATE' : ''}`, [orderId]);
      if (!order) return { ok: false as const, status: 404, error: 'Order not found' };
      if (['CANCELLED', 'REFUNDED'].includes(order.status)) return { ok: false as const, status: 409, error: `Order ${order.status}` };

      const now = new Date().toISOString();
      const firstPayment = order.status !== 'PAID';
      if (firstPayment) {
        await tx.run('UPDATE orders SET status = ?, paidAt = ?, paymentProvider = ?, paymentTransactionId = ?, paymentMatchedAt = ?, updatedAt = ? WHERE id = ?',
          ['PAID', now, source.provider, source.providerRef || null, now, now, orderId]);
      }
      if (source.providerRef) {
        await tx.run("UPDATE payments SET status = 'PAID', paidAt = ?, updatedAt = ? WHERE orderId = ? AND provider = ? AND providerRef = ?",
          [now, now, orderId, source.provider, source.providerRef]);
      }

      const productRow = await tx.get('SELECT * FROM products WHERE id = ?', [order.productId]);
      if (productRow?.slug === 'license-manager') {
        // License Manager subscription: provision (or extend) the API account instead of a DonasiX3 license.
        const plan = plansForProduct(productRow).find((p) => p.id === order.plan);
        const account = order.lmAccountId
          ? await tx.get('SELECT * FROM lm_accounts WHERE accountId = ?', [order.lmAccountId])
          : await lmService.provision({ orderId, customerId: order.customerId, waNumber: order.waNumber, name: order.title, days: Number(order.grantDays) || plan?.days || 30 }, tx);
        await tx.run('UPDATE orders SET lmAccountId = ?, licenseCode = ?, licenseExpiresAt = ?, updatedAt = ? WHERE id = ?',
          [account.accountId, account.accountId, account.expiresAt, now, orderId]);
        await tx.run('INSERT INTO audit_logs (id, actor, action, entity, entityId, timestamp, metadata) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [randomUUID(), source.actor || source.provider, 'PAYMENT_APPROVED', 'order', orderId, now, JSON.stringify({ provider: source.provider, providerRef: source.providerRef || null, firstPayment, product: 'license-manager' })]);
        return { ok: true as const, firstPayment, order, license: { compactCode: account.accountId, expiresAt: account.expiresAt }, kind: 'license-manager' as const };
      }

      if (productRow?.slug === 'releasehub') {
        // ReleaseHub subscription: one purchase = one project (renewal orders extend the referenced project).
        const plan = plansForProduct(productRow).find((p) => p.id === order.plan);
        const project = order.rhProjectId
          ? await tx.get('SELECT * FROM rh_projects WHERE projectId = ?', [order.rhProjectId])
          : await rhService.provision({ orderId, customerId: order.customerId, waNumber: order.waNumber, name: order.title, days: Number(order.grantDays) || plan?.days || 30, renewRef: order.renewRef }, tx);
        await tx.run('UPDATE orders SET rhProjectId = ?, licenseCode = ?, licenseExpiresAt = ?, updatedAt = ? WHERE id = ?',
          [project.projectId, project.projectId, project.expiresAt, now, orderId]);
        await tx.run('INSERT INTO audit_logs (id, actor, action, entity, entityId, timestamp, metadata) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [randomUUID(), source.actor || source.provider, 'PAYMENT_APPROVED', 'order', orderId, now, JSON.stringify({ provider: source.provider, providerRef: source.providerRef || null, firstPayment, product: 'releasehub', renewRef: order.renewRef || null })]);
        return { ok: true as const, firstPayment, order, license: { compactCode: project.projectId, expiresAt: project.expiresAt }, kind: 'releasehub' as const };
      }

      let license = await licenseService.getByOrderId(orderId, tx);
      if (!license) {
        const product = productRow;
        const plan = plansForProduct(product || { price: order.total, testModeEnabled: 1 }).find((p) => p.id === order.plan);
        const days = Number(order.grantDays) || plan?.days || (String(order.licenseType || '').toLowerCase().includes('year') ? 360 : 31);
        const expiresAt = new Date(Date.now() + days * 86_400_000).toISOString();
        license = await licenseService.createLicense({
          productId: order.productId,
          customerId: order.customerId,
          orderId,
          title: order.title || 'DonasiX3 Event',
          organizer: order.organizer || 'LeonXLab',
          year: Number(order.year) || new Date().getFullYear(),
          licenseType: order.licenseType || 'Event License',
          environment: 'production',
          expiresAt,
          maxActivations: 3,
          features: ['*'],
        }, tx);
      }
      await tx.run('UPDATE orders SET licenseCode = ?, licenseRowId = ?, licenseExpiresAt = ?, updatedAt = ? WHERE id = ?',
        [license.compactCode, license.id, license.expiresAt || null, now, orderId]);
      await tx.run('INSERT INTO audit_logs (id, actor, action, entity, entityId, timestamp, metadata) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [randomUUID(), source.actor || source.provider, 'PAYMENT_APPROVED', 'order', orderId, now, JSON.stringify({ provider: source.provider, providerRef: source.providerRef || null, firstPayment })]);
      return { ok: true as const, firstPayment, order, license, kind: 'donasix3' as const };
    });

    if (outcome.ok && outcome.firstPayment && source.notify !== false) {
      const product = await db.get('SELECT name FROM products WHERE id = ?', [outcome.order.productId]);
      void notifyLicenseIssued({
        orderId,
        waNumber: outcome.order.waNumber,
        customerName: outcome.order.title || 'Customer',
        productName: product?.name || 'DonasiX3',
        compactCode: outcome.license.compactCode,
        expiresAt: outcome.license.expiresAt || null,
        amount: Number(outcome.order.paymentAmount || outcome.order.total || 0),
        provider: source.provider,
        kind: outcome.kind,
      });
      // Payment receipt by email (best-effort; legacy orders without an address get WhatsApp only).
      if (outcome.order.email && !isPlaceholderEmail(outcome.order.email)) {
        void sendPaymentReceiptEmail({
          to: String(outcome.order.email),
          customerName: outcome.order.title || 'Customer',
          orderId,
          productName: product?.name || 'DonasiX3',
          amount: Number(outcome.order.paymentAmount || outcome.order.total || 0),
          compactCode: outcome.license.compactCode,
          expiresAt: outcome.license.expiresAt || null,
        }).catch(() => { });
      }
    }
    if (!outcome.ok) return outcome;
    return { ok: true as const, alreadyPaid: !outcome.firstPayment, compactCode: outcome.license.compactCode, expiresAt: outcome.license.expiresAt || null };
  },

  /**
   * Admin: assign a product to any user (including the admin) without payment.
   * Licensed products create one order per unit (Project 1, Project 2, …) and go through the same
   * issuing path as a paid order; free apps create an access grant instead.
   */
  async grant(input: { phone: string; name?: string; productId: string; quantity: number; days: number; title?: string; organizer?: string; notify: boolean; actor: string }) {
    const db = getDb();
    const waNumber = normalizeWa(input.phone);
    if (!/^62\d{8,13}$/.test(waNumber)) return { ok: false as const, status: 400, error: 'Nomor WhatsApp tidak valid' };
    const product = await db.get('SELECT * FROM products WHERE id = ? OR slug = ?', [input.productId, input.productId]);
    if (!product) return { ok: false as const, status: 404, error: 'Produk tidak ditemukan' };
    const customer = await ensureCustomer(db, waNumber, input.name || 'Pelanggan', input.organizer || null);
    const now = new Date().toISOString();

    if (Number(product.price || 0) <= 0) {
      const existing = await db.get('SELECT id FROM app_grants WHERE productId = ? AND phone = ? AND revokedAt IS NULL', [product.id, waNumber]);
      if (!existing) {
        await db.run('INSERT INTO app_grants (id, productId, customerId, phone, note, grantedBy, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [randomUUID(), product.id, customer.id, waNumber, input.title || null, input.actor, now]);
      }
      await db.run('INSERT INTO audit_logs (id, actor, action, entity, entityId, timestamp, metadata) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [randomUUID(), input.actor, 'APP_GRANTED', 'product', product.id, now, JSON.stringify({ phone: waNumber })]);
      return { ok: true as const, issued: [{ kind: 'app', productName: product.name, identifier: 'Akses unduhan' }] };
    }

    const issued: { kind: string; productName: string; identifier: string; orderId: string; expiresAt: string | null }[] = [];
    const baseTitle = (input.title || (product.slug === 'releasehub' ? 'Project' : product.name)).trim();
    for (let i = 1; i <= input.quantity; i += 1) {
      const orderId = randomUUID();
      const title = input.quantity > 1 ? `${baseTitle} ${i}` : baseTitle;
      await db.run(
        `INSERT INTO orders (id, customerId, productId, status, total, currency, dx3Code, title, organizer, waNumber, year, licenseType, plan, grantedBy, grantDays, createdAt, updatedAt)
         VALUES (?, ?, ?, 'WAITING_PAYMENT', 0, 'IDR', ?, ?, ?, ?, ?, 'Admin Grant', 'monthly', ?, ?, ?, ?)`,
        [orderId, customer.id, product.id, newOrderCode(), title, input.organizer || input.name || 'LeonXLab', waNumber, new Date().getFullYear(), input.actor, input.days, now, now],
      );
      const result = await this.markPaidAndIssue(orderId, { provider: 'admin-grant', actor: input.actor, notify: input.notify });
      if (!result.ok) return { ok: false as const, status: result.status, error: result.error };
      issued.push({ kind: product.slug, productName: product.name, identifier: result.compactCode, orderId, expiresAt: result.expiresAt });
    }
    return { ok: true as const, issued };
  },

  async expireStaleOrders() {
    const now = new Date().toISOString();
    const db = getDb();
    await db.run("UPDATE payments SET status = 'EXPIRED', updatedAt = ? WHERE status = 'PENDING' AND expiresAt IS NOT NULL AND expiresAt <= ?", [now, now]);
    // An order expires only when none of its payments can still complete.
    await db.run(
      `UPDATE orders SET status = 'EXPIRED', updatedAt = ?
       WHERE status = 'WAITING_PAYMENT' AND paymentExpiresAt IS NOT NULL AND paymentExpiresAt <= ?
         AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.orderId = orders.id AND p.status = 'PENDING')`,
      [now, now],
    );
  },

  /** Safety net for missed webhooks: asks Pakasir about pending transactions. */
  async reconcilePakasir(limit = 15) {
    if (!isPakasirConfigured()) return;
    const db = getDb();
    const threshold = new Date(Date.now() - 20_000).toISOString();
    const pending = await db.all(
      "SELECT * FROM payments WHERE provider = 'pakasir' AND status = 'PENDING' AND createdAt <= ? ORDER BY updatedAt ASC LIMIT ?",
      [threshold, limit],
    );
    for (const payment of pending) {
      try {
        const status = await getPakasirStatus(payment.providerRef);
        await db.run('UPDATE payments SET updatedAt = ? WHERE id = ?', [new Date().toISOString(), payment.id]);
        if (status.status === 'completed') {
          if (status.isSandbox && !config.pakasirAllowSandbox) continue;
          if (Math.round(status.amount) !== Math.round(Number(payment.amount)) && Math.round(status.amount) !== Math.round(Number(payment.totalPayment))) {
            console.error(`[pakasir] amount mismatch for ${payment.providerRef}: ${status.amount} vs ${payment.amount}`);
            continue;
          }
          await this.markPaidAndIssue(payment.orderId, { provider: 'pakasir', providerRef: payment.providerRef, actor: 'pakasir-reconcile' });
        } else if (status.status === 'canceled' || status.status === 'cancelled') {
          await db.run("UPDATE payments SET status = 'CANCELLED', updatedAt = ? WHERE id = ?", [new Date().toISOString(), payment.id]);
        }
      } catch (error) {
        console.error('[pakasir] reconcile failed:', error instanceof Error ? error.message : error);
      }
    }
  },
};
