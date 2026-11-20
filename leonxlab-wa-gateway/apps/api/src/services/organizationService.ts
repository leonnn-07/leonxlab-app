import { randomUUID } from 'node:crypto';
import type { Db } from '@database/connection';

export type OrganizationType = 'group' | 'institution' | 'organization' | 'company';

export function normalizeOrganizationPhone(value: unknown) {
  const digits = String(value || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

export async function findUserByPhone(db: Db, phone: string) {
  const digits = normalizeOrganizationPhone(phone);
  if (!digits) return undefined;
  const local = digits.startsWith('62') ? `0${digits.slice(2)}` : digits;
  const rows = await db.all<{ id: string; phone: string | null }>(
    'SELECT id, phone FROM users WHERE phone IN (?, ?, ?)',
    [digits, `+${digits}`, local],
  );
  return rows.find((row) => normalizeOrganizationPhone(row.phone) === digits);
}

export async function createOrganization(
  db: Db,
  input: { name: string; type: OrganizationType; creatorUserId: string; managerPhone: string },
) {
  const now = new Date().toISOString();
  const id = randomUUID();
  const phone = normalizeOrganizationPhone(input.managerPhone);
  await db.tx(async (tx) => {
    await tx.run(
      'INSERT INTO organizations (id, name, type, status, createdBy, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [id, input.name, input.type, 'active', input.creatorUserId, now, now],
    );
    const user = await findUserByPhone(tx, phone);
    await tx.run(
      `INSERT INTO organization_members (id, organizationId, userId, phone, role, status, invitedBy, createdAt, joinedAt)
       VALUES (?, ?, ?, ?, 'manager', ?, ?, ?, ?)`,
      [randomUUID(), id, user?.id || null, phone, user ? 'active' : 'invited', input.creatorUserId, now, user ? now : null],
    );
  });
  return id;
}
