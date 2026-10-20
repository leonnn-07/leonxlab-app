import { getDb } from '@database/connection';
import { publicDownloadInfo } from './appDownloadService.js';

/**
 * Everything a user owns across products, in one shape: DonasiX3-style license codes, License
 * Manager accounts, ReleaseHub projects and app access. Used by the account page ("Lisensi saya")
 * and the admin "User App License" table.
 */

export type Entitlement = {
  id: string;
  kind: 'license' | 'license-manager' | 'releasehub' | 'app';
  productName: string;
  productSlug: string | null;
  productIcon: string | null;
  title: string | null;
  identifier: string;
  status: 'active' | 'expired' | 'revoked';
  expiresAt: string | null;
  orderId: string | null;
  source: 'order' | 'admin';
  phone: string | null;
  customerName: string | null;
  createdAt: string;
};

const expired = (iso: string | null) => Boolean(iso && Date.parse(iso) < Date.now());

function licenseStatus(status: string, expiresAt: string | null): Entitlement['status'] {
  if (status === 'revoked') return 'revoked';
  return status !== 'active' || expired(expiresAt) ? 'expired' : 'active';
}

async function collect(where: { phone?: string }, limit = 500): Promise<Entitlement[]> {
  const db = getDb();
  const byPhone = where.phone !== undefined;
  const items: Entitlement[] = [];

  const licenses = await db.all(
    `SELECT l.id, l.compactCode, l.licenseId, l.title, l.status, l.expiresAt, l.orderId, l.createdAt, p.name AS productName, p.slug AS productSlug, p.icon AS productIcon,
            c.phone AS customerPhone, c.name AS customerName, o.grantedBy AS orderGrantedBy
     FROM licenses l LEFT JOIN products p ON p.id = l.productId LEFT JOIN customers c ON c.id = l.customerId LEFT JOIN orders o ON o.id = l.orderId
     ${byPhone ? 'WHERE c.phone = ?' : ''} ORDER BY l.createdAt DESC LIMIT ?`,
    byPhone ? [where.phone, limit] : [limit],
  );
  for (const row of licenses) {
    items.push({
      id: `license:${row.id}`, kind: 'license', productName: row.productName || 'Lisensi', productSlug: row.productSlug, productIcon: row.productIcon,
      title: row.title, identifier: row.compactCode || row.licenseId, status: licenseStatus(row.status, row.expiresAt), expiresAt: row.expiresAt,
      orderId: row.orderId, source: row.orderId && !row.orderGrantedBy ? 'order' : 'admin', phone: row.customerPhone, customerName: row.customerName, createdAt: row.createdAt,
    });
  }

  const accounts = await db.all(
    `SELECT a.accountId, a.name, a.status, a.expiresAt, a.lastOrderId, a.waNumber, a.createdAt, o.grantedBy AS orderGrantedBy, c.name AS customerName,
            p.name AS productName, p.icon AS productIcon
     FROM lm_accounts a LEFT JOIN orders o ON o.id = a.lastOrderId LEFT JOIN customers c ON c.id = a.customerId LEFT JOIN products p ON p.slug = 'license-manager'
     ${byPhone ? 'WHERE a.waNumber = ?' : ''} ORDER BY a.createdAt DESC LIMIT ?`,
    byPhone ? [where.phone, limit] : [limit],
  );
  for (const row of accounts) {
    items.push({
      id: `lm:${row.accountId}`, kind: 'license-manager', productName: row.productName || 'License Manager', productSlug: 'license-manager', productIcon: row.productIcon,
      title: row.name, identifier: row.accountId, status: licenseStatus(row.status, row.expiresAt), expiresAt: row.expiresAt,
      orderId: row.lastOrderId, source: row.orderGrantedBy ? 'admin' : 'order', phone: row.waNumber, customerName: row.customerName, createdAt: row.createdAt,
    });
  }

  const projects = await db.all(
    `SELECT r.projectId, r.name, r.status, r.expiresAt, r.lastOrderId, r.waNumber, r.createdAt, o.grantedBy AS orderGrantedBy, c.name AS customerName,
            p.name AS productName, p.icon AS productIcon
     FROM rh_projects r LEFT JOIN orders o ON o.id = r.lastOrderId LEFT JOIN customers c ON c.id = r.customerId LEFT JOIN products p ON p.slug = 'releasehub'
     ${byPhone ? 'WHERE r.waNumber = ?' : ''} ORDER BY r.createdAt DESC LIMIT ?`,
    byPhone ? [where.phone, limit] : [limit],
  );
  for (const row of projects) {
    items.push({
      id: `rh:${row.projectId}`, kind: 'releasehub', productName: row.productName || 'ReleaseHub', productSlug: 'releasehub', productIcon: row.productIcon,
      title: row.name, identifier: row.projectId, status: licenseStatus(row.status, row.expiresAt), expiresAt: row.expiresAt,
      orderId: row.lastOrderId, source: row.orderGrantedBy ? 'admin' : 'order', phone: row.waNumber, customerName: row.customerName, createdAt: row.createdAt,
    });
  }

  const grants = await db.all(
    `SELECT g.id, g.phone, g.note, g.createdAt, p.name AS productName, p.slug AS productSlug, p.icon AS productIcon, c.name AS customerName
     FROM app_grants g LEFT JOIN products p ON p.id = g.productId LEFT JOIN customers c ON c.id = g.customerId
     WHERE g.revokedAt IS NULL${byPhone ? ' AND g.phone = ?' : ''} ORDER BY g.createdAt DESC LIMIT ?`,
    byPhone ? [where.phone, limit] : [limit],
  );
  for (const row of grants) {
    items.push({
      id: `app:${row.id}`, kind: 'app', productName: row.productName || 'Aplikasi', productSlug: row.productSlug, productIcon: row.productIcon,
      title: row.note, identifier: 'Akses unduhan', status: 'active', expiresAt: null, orderId: null, source: 'admin',
      phone: row.phone, customerName: row.customerName, createdAt: row.createdAt,
    });
  }

  return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

const TABLES = {
  license: { table: 'licenses', key: 'id' },
  lm: { table: 'lm_accounts', key: 'accountId' },
  rh: { table: 'rh_projects', key: 'projectId' },
} as const;

export const entitlementService = {
  /** Admin: revoke, re-activate or extend any entitlement by its combined id (e.g. "rh:rh_abc…"). */
  async adminUpdate(id: string, action: 'revoke' | 'activate' | 'extend', days = 30) {
    const db = getDb();
    const [prefix, ...rest] = id.split(':');
    const key = rest.join(':');
    const now = new Date().toISOString();
    if (prefix === 'app') {
      if (action === 'revoke') await db.run('UPDATE app_grants SET revokedAt = ? WHERE id = ?', [now, key]);
      return true;
    }
    const target = TABLES[prefix as keyof typeof TABLES];
    if (!target || !key) return false;
    const row = await db.get<{ expiresAt: string | null }>(`SELECT expiresAt FROM ${target.table} WHERE ${target.key} = ?`, [key]);
    if (!row) return false;
    if (action === 'extend') {
      const base = Math.max(row.expiresAt ? Date.parse(row.expiresAt) : Date.now(), Date.now());
      await db.run(`UPDATE ${target.table} SET expiresAt = ?, status = 'active' WHERE ${target.key} = ?`, [new Date(base + days * 86_400_000).toISOString(), key]);
    } else {
      await db.run(`UPDATE ${target.table} SET status = ? WHERE ${target.key} = ?`, [action === 'revoke' ? 'revoked' : 'active', key]);
    }
    return true;
  },

  forPhone(phoneDigits: string) {
    return collect({ phone: phoneDigits }, 200);
  },

  all() {
    return collect({});
  },

  /** Store apps with a downloadable installer the user may download (open to all signed-in users or granted). */
  async downloadsFor(phoneDigits: string) {
    const db = getDb();
    const rows = await db.all(
      `SELECT p.id, p.slug, p.name, p.icon, d.* FROM product_downloads d JOIN products p ON p.id = d.productId
       WHERE p.status = 'published' AND d.sourceType IS NOT NULL
         AND (d.access = 'login' OR EXISTS (SELECT 1 FROM app_grants g WHERE g.productId = p.id AND g.phone = ? AND g.revokedAt IS NULL))
       ORDER BY p.sortOrder ASC, p.name ASC`,
      [phoneDigits],
    );
    return rows.map((row) => ({ slug: row.slug, name: row.name, icon: row.icon, ...publicDownloadInfo(row) }));
  },
};
