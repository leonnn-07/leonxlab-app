import { Router, type Request } from 'express';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { z } from 'zod';
import { getDb } from '@database/connection';
import { asyncRoute, readSession, requireUser } from '../middleware/auth.js';
import { config } from '../config.js';
import { createOrganization, normalizeOrganizationPhone } from '../services/organizationService.js';

export const organizationRoutes = Router();

const OrganizationType = z.enum(['group', 'institution', 'organization', 'company']);
const Phone = z.string().trim().min(8).max(24).refine(
  (value) => /^[1-9]\d{7,14}$/.test(normalizeOrganizationPhone(value)),
  'Nomor telepon tidak valid',
);

organizationRoutes.use(requireUser);

async function viewer(req: Request) {
  const session = readSession(req);
  if (!session) return null;
  return getDb().get<{ id: string; name: string; phone: string | null; role: string }>(
    'SELECT id, name, phone, role FROM users WHERE id = ?',
    [session.sub],
  );
}

async function membership(organizationId: string, userId: string) {
  return getDb().get<{ id: string; role: 'manager' | 'member'; status: string }>(
    `SELECT id, role, status FROM organization_members
     WHERE organizationId = ? AND userId = ? AND status = 'active'`,
    [organizationId, userId],
  );
}

async function canManage(organizationId: string, userId: string) {
  const member = await membership(organizationId, userId);
  return member?.role === 'manager';
}

organizationRoutes.get('/', asyncRoute(async (req, res) => {
  const user = await viewer(req);
  if (!user) return res.status(401).json({ ok: false, error: 'user_not_found' });
  const phone = normalizeOrganizationPhone(user.phone);
  const db = getDb();
  const organizations = await db.all(
    `SELECT o.id, o.name, o.type, o.createdAt, m.role
     FROM organizations o JOIN organization_members m ON m.organizationId = o.id
     WHERE m.userId = ? AND m.status = 'active' AND o.status = 'active'
     ORDER BY o.name`,
    [user.id],
  );
  const invitations = await db.all(
    `SELECT m.id, m.organizationId, m.role, m.createdAt, o.name AS organizationName, o.type AS organizationType
     FROM organization_members m JOIN organizations o ON o.id = m.organizationId
     WHERE m.phone = ? AND m.status = 'invited' AND o.status = 'active'
     ORDER BY m.createdAt DESC`,
    [phone],
  );
  return res.json({ organizations, invitations });
}));

organizationRoutes.post('/', asyncRoute(async (req, res) => {
  const parsed = z.object({
    name: z.string().trim().min(2).max(120),
    type: OrganizationType.default('company'),
  }).safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ ok: false, error: 'Data organisasi tidak valid' });
  const user = await viewer(req);
  if (!user?.phone) return res.status(400).json({ ok: false, error: 'Akun harus memiliki nomor telepon' });
  const id = await createOrganization(getDb(), {
    name: parsed.data.name,
    type: parsed.data.type,
    creatorUserId: user.id,
    managerPhone: user.phone,
  });
  return res.status(201).json({ ok: true, id });
}));

organizationRoutes.post('/invitations/:membershipId/accept', asyncRoute(async (req, res) => {
  const user = await viewer(req);
  if (!user?.phone) return res.status(401).json({ ok: false, error: 'Akun tidak ditemukan' });
  const row = await getDb().get<{ id: string; phone: string; status: string }>(
    `SELECT m.id, m.phone, m.status FROM organization_members m
     JOIN organizations o ON o.id = m.organizationId
     WHERE m.id = ? AND o.status = 'active'`,
    [String(req.params.membershipId)],
  );
  if (!row || row.status !== 'invited' || normalizeOrganizationPhone(row.phone) !== normalizeOrganizationPhone(user.phone)) {
    return res.status(404).json({ ok: false, error: 'Undangan tidak ditemukan' });
  }
  await getDb().run(
    "UPDATE organization_members SET userId = ?, status = 'active', joinedAt = ? WHERE id = ? AND status = 'invited'",
    [user.id, new Date().toISOString(), row.id],
  );
  return res.json({ ok: true });
}));

organizationRoutes.get('/:organizationId', asyncRoute(async (req, res) => {
  const user = await viewer(req);
  if (!user) return res.status(401).json({ ok: false, error: 'Akun tidak ditemukan' });
  const db = getDb();
  const organization = await db.get(
    "SELECT id, name, type, createdAt FROM organizations WHERE id = ? AND status = 'active'",
    [String(req.params.organizationId)],
  );
  if (!organization) return res.status(404).json({ ok: false, error: 'Organisasi tidak ditemukan' });
  const admin = user.role === 'admin' || user.role === 'owner';
  const member = await membership(organization.id, user.id);
  if (!member && !admin) return res.status(403).json({ ok: false, error: 'Anda bukan anggota organisasi ini' });

  const products = await db.all(
    `SELECT p.id, p.slug, p.name, p.icon, d.version, d.fileName, d.fileSize,
            CASE WHEN d.passwordHash IS NULL THEN 0 ELSE 1 END AS requiresPassword
     FROM organization_products op
     JOIN products p ON p.id = op.productId
     JOIN product_downloads d ON d.productId = p.id
     WHERE op.organizationId = ? AND p.status = 'published' AND d.sourceType IS NOT NULL
     ORDER BY p.name`,
    [organization.id],
  );
  const isManager = admin || member?.role === 'manager';
  const members = isManager
    ? await db.all(
      `SELECT m.id, m.phone, m.role, m.status, m.createdAt, m.joinedAt, u.name
       FROM organization_members m LEFT JOIN users u ON u.id = m.userId
       WHERE m.organizationId = ? AND m.status != 'removed' ORDER BY m.createdAt`,
      [organization.id],
    )
    : [];
  const links = await db.all(
    `SELECT gl.id, gl.productId, p.name AS productName, gl.createdAt, gl.expiresAt, gl.revokedAt
     FROM guest_download_links gl JOIN products p ON p.id = gl.productId
     WHERE gl.organizationId = ?${isManager ? '' : ' AND gl.createdBy = ?'}
     ORDER BY gl.createdAt DESC LIMIT 100`,
    isManager ? [organization.id] : [organization.id, user.id],
  );
  return res.json({ organization, membership: member || { role: 'admin' }, products, members, links });
}));

organizationRoutes.post('/:organizationId/invitations', asyncRoute(async (req, res) => {
  const user = await viewer(req);
  if (!user || !(await canManage(String(req.params.organizationId), user.id))) {
    return res.status(403).json({ ok: false, error: 'Hanya pengelola organisasi yang dapat mengundang anggota' });
  }
  const parsed = z.object({
    phone: Phone,
    role: z.enum(['member', 'manager']).default('member'),
  }).safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ ok: false, error: parsed.error.issues[0]?.message || 'Data tidak valid' });

  const db = getDb();
  const phone = normalizeOrganizationPhone(parsed.data.phone);
  const existing = await db.get<{ id: string; status: string }>(
    'SELECT id, status FROM organization_members WHERE organizationId = ? AND phone = ?',
    [String(req.params.organizationId), phone],
  );
  if (existing?.status === 'active') return res.status(409).json({ ok: false, error: 'Nomor ini sudah menjadi anggota' });
  const invitedUser = await db.get<{ id: string }>(
    'SELECT id FROM users WHERE phone IN (?, ?, ?)',
    [phone, `+${phone}`, phone.startsWith('62') ? `0${phone.slice(2)}` : phone],
  );
  const now = new Date().toISOString();
  if (existing) {
    await db.run(
      `UPDATE organization_members SET userId = ?, role = ?, status = 'invited', invitedBy = ?, createdAt = ?, joinedAt = NULL
       WHERE id = ?`,
      [invitedUser?.id || null, parsed.data.role, user.id, now, existing.id],
    );
  } else {
    await db.run(
      `INSERT INTO organization_members (id, organizationId, userId, phone, role, status, invitedBy, createdAt, joinedAt)
       VALUES (?, ?, ?, ?, ?, 'invited', ?, ?, NULL)`,
      [randomUUID(), String(req.params.organizationId), invitedUser?.id || null, phone, parsed.data.role, user.id, now],
    );
  }
  return res.status(201).json({ ok: true });
}));

organizationRoutes.delete('/:organizationId/members/:membershipId', asyncRoute(async (req, res) => {
  const user = await viewer(req);
  if (!user || !(await canManage(String(req.params.organizationId), user.id))) {
    return res.status(403).json({ ok: false, error: 'Hanya pengelola organisasi yang dapat menghapus anggota' });
  }
  const db = getDb();
  const result = await db.tx(async (tx) => {
    const activeManager = await tx.get(
      `SELECT id FROM organization_members
       WHERE organizationId = ? AND userId = ? AND role = 'manager' AND status = 'active'`,
      [String(req.params.organizationId), user.id],
    );
    if (!activeManager) return 'forbidden';
    const target = await tx.get<{ id: string; role: string; userId: string | null }>(
      'SELECT id, role, userId FROM organization_members WHERE id = ? AND organizationId = ? AND status != ?',
      [String(req.params.membershipId), String(req.params.organizationId), 'removed'],
    );
    if (!target) return 'not_found';
    if (target.role === 'manager') {
      const otherManagers = await tx.get<{ count: number }>(
        `SELECT COUNT(*) AS count FROM organization_members
         WHERE organizationId = ? AND role = 'manager' AND status = 'active' AND id != ?`,
        [String(req.params.organizationId), target.id],
      );
      if (!Number(otherManagers?.count)) return 'last_manager';
    }
    await tx.run("UPDATE organization_members SET status = 'removed' WHERE id = ?", [target.id]);
    return { status: 'ok', membershipId: target.id };
  });
  if (result === 'forbidden') return res.status(403).json({ ok: false, error: 'Hanya pengelola aktif yang dapat menghapus anggota' });
  if (result === 'not_found') return res.status(404).json({ ok: false, error: 'Anggota tidak ditemukan' });
  if (result === 'last_manager') return res.status(409).json({ ok: false, error: 'Tambahkan pengelola lain sebelum menghapus pengelola terakhir' });
  await db.run(
    `UPDATE guest_download_links SET revokedAt = ?
     WHERE organizationId = ? AND createdBy IN (
       SELECT userId FROM organization_members WHERE id = ? AND userId IS NOT NULL
     ) AND revokedAt IS NULL`,
    [new Date().toISOString(), String(req.params.organizationId), result.membershipId],
  );
  return res.json({ ok: true });
}));

organizationRoutes.post('/:organizationId/guest-links', asyncRoute(async (req, res) => {
  const user = await viewer(req);
  if (!user) return res.status(401).json({ ok: false, error: 'Akun tidak ditemukan' });
  const member = await membership(String(req.params.organizationId), user.id);
  if (!member) return res.status(403).json({ ok: false, error: 'Anda bukan anggota aktif organisasi ini' });
  const parsed = z.object({
    productId: z.string().min(1).max(80),
    expiresInHours: z.number().int().min(1).max(720).default(24),
  }).safeParse(req.body ?? {});
  if (!parsed.success) return res.status(400).json({ ok: false, error: 'Produk atau masa berlaku tidak valid' });

  const db = getDb();
  const product = await db.get<{ id: string }>(
    `SELECT p.id FROM organization_products op
     JOIN products p ON p.id = op.productId
     JOIN product_downloads d ON d.productId = p.id
     WHERE op.organizationId = ? AND p.id = ? AND p.status = 'published' AND d.sourceType IS NOT NULL`,
    [String(req.params.organizationId), parsed.data.productId],
  );
  if (!product) return res.status(404).json({ ok: false, error: 'Produk belum tersedia untuk organisasi ini' });

  const token = randomBytes(32).toString('base64url');
  const now = new Date();
  const expiresAt = new Date(now.getTime() + parsed.data.expiresInHours * 60 * 60 * 1000).toISOString();
  await db.run(
    `INSERT INTO guest_download_links (id, organizationId, productId, tokenHash, createdBy, createdAt, expiresAt)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [randomUUID(), String(req.params.organizationId), product.id, createHash('sha256').update(token).digest('hex'), user.id, now.toISOString(), expiresAt],
  );
  const url = new URL(`/api/downloads/guest/${token}`, config.appUrl).toString();
  return res.status(201).json({ ok: true, url, expiresAt });
}));

organizationRoutes.delete('/:organizationId/guest-links/:linkId', asyncRoute(async (req, res) => {
  const user = await viewer(req);
  if (!user) return res.status(401).json({ ok: false, error: 'Akun tidak ditemukan' });
  const db = getDb();
  const link = await db.get<{ id: string; createdBy: string }>(
    'SELECT id, createdBy FROM guest_download_links WHERE id = ? AND organizationId = ? AND revokedAt IS NULL',
    [String(req.params.linkId), String(req.params.organizationId)],
  );
  if (!link) return res.status(404).json({ ok: false, error: 'Tautan tidak ditemukan' });
  const isManager = await canManage(String(req.params.organizationId), user.id);
  if (!isManager && link.createdBy !== user.id) return res.status(403).json({ ok: false, error: 'Anda tidak dapat mencabut tautan ini' });
  await db.run('UPDATE guest_download_links SET revokedAt = ? WHERE id = ?', [new Date().toISOString(), link.id]);
  return res.json({ ok: true });
}));
