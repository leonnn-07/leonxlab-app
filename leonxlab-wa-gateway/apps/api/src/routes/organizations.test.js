import express from 'express';
import cookieParser from 'cookie-parser';
import jwt from 'jsonwebtoken';
import { createHash, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { openSqlite, setDb } from '@database/connection';
import { resetMigrationState, runMigrations } from '@database/migrations';
import { config } from '../config.js';
import { adminRoutes } from './admin.ts';
import { downloadRoutes } from './downloads.js';
import { organizationRoutes } from './organizations.js';
describe('organization access and guest download links', () => {
    let db;
    let port;
    let server;
    let managerId;
    let memberId;
    let adminId;
    let managerToken;
    let memberToken;
    let adminToken;
    beforeAll(async () => {
        db = openSqlite(':memory:');
        setDb(db);
        resetMigrationState();
        await runMigrations(db);
        const now = new Date().toISOString();
        managerId = await addUser('6281111111111', 'user');
        memberId = await addUser('6282222222222', 'user');
        adminId = await addUser('6283333333333', 'admin');
        managerToken = jwt.sign({ sub: managerId, role: 'user', phone: '+6281111111111' }, config.jwtSecret);
        memberToken = jwt.sign({ sub: memberId, role: 'user', phone: '+6282222222222' }, config.jwtSecret);
        adminToken = jwt.sign({ sub: adminId, role: 'admin', phone: '+6283333333333' }, config.jwtSecret);
        await db.run(`INSERT INTO products (id, slug, name, description, category, platform, version, price, currency, status, features, screenshots, testModeEnabled, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, ['downloadable-product', 'downloadable-product', 'Test App', 'Test downloadable product', 'Utilities', 'Windows', '1.0.0', 0, 'IDR', 'published', '[]', '[]', 0, now, now]);
        await db.run(`INSERT INTO product_downloads (productId, version, fileName, fileSize, sourceType, sourceRef, access, downloads, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, ['downloadable-product', '1.0.0', 'test-installer.exe', null, 'url', 'https://download.example.test/test-installer.exe', 'granted', 0, now]);
        const app = express();
        app.use(cookieParser());
        app.use(express.json());
        app.use('/api/organizations', organizationRoutes);
        app.use('/api/downloads', downloadRoutes);
        app.use('/api/admin', adminRoutes);
        server = app.listen(0);
        port = server.address().port;
    });
    afterAll(async () => {
        if (server)
            await new Promise((resolve) => server.close(() => resolve()));
        await db.close();
        setDb(null);
    });
    async function addUser(phone, role) {
        const id = randomUUID();
        await db.run('INSERT INTO users (id, email, phone, passwordHash, role, name, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)', [id, `${phone}@test.local`, `+${phone}`, 'test-hash', role, role === 'admin' ? 'Admin' : 'Test User', new Date().toISOString()]);
        return id;
    }
    async function call(path, token, init = {}) {
        return fetch(`http://127.0.0.1:${port}${path}`, {
            ...init,
            headers: { Authorization: `Bearer ${token}`, ...(init.headers || {}) },
        });
    }
    it('lets managers invite members and authorized users create revocable guest links', async () => {
        const createResponse = await call('/api/organizations', managerToken, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: 'Test Institution', type: 'institution' }),
        });
        expect(createResponse.status).toBe(201);
        const { id: organizationId } = await createResponse.json();
        const assignmentResponse = await call(`/api/admin/organizations/${organizationId}/products`, adminToken, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ productIds: ['downloadable-product'] }),
        });
        expect(assignmentResponse.status).toBe(200);
        const inviteResponse = await call(`/api/organizations/${organizationId}/invitations`, managerToken, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ phone: '082222222222', role: 'member' }),
        });
        expect(inviteResponse.status).toBe(201);
        const pending = await call(`/api/organizations/${organizationId}`, memberToken);
        expect(pending.status).toBe(403);
        const invitationsResponse = await call('/api/organizations', memberToken);
        const invitations = await invitationsResponse.json();
        expect(invitations.invitations).toHaveLength(1);
        const accepted = await call(`/api/organizations/invitations/${invitations.invitations[0].id}/accept`, memberToken, { method: 'POST' });
        expect(accepted.status).toBe(200);
        expect((await call(`/api/organizations/${organizationId}`, memberToken)).status).toBe(200);
        const linkResponse = await call(`/api/organizations/${organizationId}/guest-links`, memberToken, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ productId: 'downloadable-product', expiresInHours: 24 }),
        });
        expect(linkResponse.status).toBe(201);
        const link = await linkResponse.json();
        const token = new URL(link.url).pathname.split('/').pop();
        expect(new URL(link.url).pathname).toBe(`/productkey/${token}`);
        const guestUrl = `http://127.0.0.1:${port}/api/downloads/guest/${token}`;
        expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
        const saved = await db.get('SELECT tokenHash FROM guest_download_links WHERE productId = ?', ['downloadable-product']);
        expect(saved?.tokenHash).toBe(createHash('sha256').update(token).digest('hex'));
        expect(saved?.tokenHash).not.toContain(token);
        const savedLink = await db.get('SELECT createdBy FROM guest_download_links WHERE tokenHash = ?', [saved?.tokenHash]);
        expect(savedLink?.createdBy).toBe(memberId);
        const originalFetch = global.fetch;
        global.fetch = vi.fn(async (input, init) => {
            if (String(input).startsWith('https://download.example.test/'))
                return new Response('test installer file');
            return originalFetch(input, init);
        });
        try {
            const infoResponse = await fetch(`http://127.0.0.1:${port}/api/downloads/guest/${token}/info`);
            expect(infoResponse.status).toBe(200);
            expect(await infoResponse.json()).toMatchObject({
                slug: 'downloadable-product',
                organizationName: 'Test Institution',
                download: { fileName: 'test-installer.exe' },
            });
            const ticketResponse = await fetch(`http://127.0.0.1:${port}/api/downloads/guest/${token}/ticket`, { method: 'POST' });
            expect(ticketResponse.status).toBe(200);
            const ticket = await ticketResponse.json();
            expect(ticket.url).toMatch(/^\/api\/downloads\/t\/[\w-]{32}$/);
            const ticketDownload = await fetch(`http://127.0.0.1:${port}${ticket.url}`);
            expect(ticketDownload.status).toBe(200);
            expect(await ticketDownload.text()).toBe('test installer file');
            const legacyLink = await fetch(guestUrl, { redirect: 'manual' });
            expect(legacyLink.status).toBe(302);
            expect(legacyLink.headers.get('location')).toBe(`/productkey/${token}`);
        }
        finally {
            global.fetch = originalFetch;
        }
        const links = await call(`/api/organizations/${organizationId}`, managerToken);
        const details = await links.json();
        expect(details.links).toHaveLength(1);
        const memberList = await call(`/api/organizations/${organizationId}`, managerToken);
        const members = await memberList.json();
        const member = members.members.find((item) => item.role === 'member');
        expect(member).toBeTruthy();
        const storedMember = await db.get('SELECT userId, status FROM organization_members WHERE id = ?', [member.id]);
        expect(storedMember).toEqual({ userId: memberId, status: 'active' });
        const removeResponse = await call(`/api/organizations/${organizationId}/members/${member.id}`, managerToken, { method: 'DELETE' });
        expect(removeResponse.status).toBe(200);
        const removedMember = await db.get('SELECT id, userId, status FROM organization_members WHERE id = ?', [member.id]);
        expect(removedMember?.status).toBe('removed');
        expect(removedMember?.userId).toBe(memberId);
        const memberLinkState = await db.get('SELECT revokedAt FROM guest_download_links WHERE tokenHash = ?', [createHash('sha256').update(token).digest('hex')]);
        expect(memberLinkState?.revokedAt).toBeTruthy();
        const removedMemberLink = await fetch(guestUrl);
        expect(removedMemberLink.status, await removedMemberLink.text()).toBe(410);
        const managerLinkResponse = await call(`/api/organizations/${organizationId}/guest-links`, managerToken, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ productId: 'downloadable-product', expiresInHours: 1 }),
        });
        expect(managerLinkResponse.status).toBe(201);
        const managerLink = await managerLinkResponse.json();
        expect(new URL(managerLink.url).pathname).toMatch(/^\/productkey\/[A-Za-z0-9_-]{43}$/);
        const managerGuestToken = new URL(managerLink.url).pathname.split('/').pop();
        const managerGuestUrl = `http://127.0.0.1:${port}/api/downloads/guest/${managerGuestToken}`;
        const managerLinksResponse = await call(`/api/organizations/${organizationId}`, managerToken);
        const managerDetails = await managerLinksResponse.json();
        const activeManagerLink = managerDetails.links.find((item) => !item.revokedAt);
        const revokeResponse = await call(`/api/organizations/${organizationId}/guest-links/${activeManagerLink.id}`, managerToken, { method: 'DELETE' });
        expect(revokeResponse.status).toBe(200);
        const revoked = await fetch(managerGuestUrl);
        expect(revoked.status).toBe(410);
        const expiringResponse = await call(`/api/organizations/${organizationId}/guest-links`, managerToken, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ productId: 'downloadable-product', expiresInHours: 1 }),
        });
        const expiringLink = await expiringResponse.json();
        const expiringToken = new URL(expiringLink.url).pathname.split('/').pop();
        await db.run('UPDATE guest_download_links SET expiresAt = ? WHERE tokenHash = ?', ['2000-01-01T00:00:00.000Z', createHash('sha256').update(expiringToken).digest('hex')]);
        const expired = await fetch(`http://127.0.0.1:${port}/api/downloads/guest/${expiringToken}`);
        expect(expired.status).toBe(410);
        global.fetch = originalFetch;
    });
    it('revokes guest links when an administrator removes the product from an organization', async () => {
        const organization = await db.get('SELECT id FROM organizations LIMIT 1');
        expect(organization).toBeTruthy();
        await db.run(`INSERT INTO guest_download_links (id, organizationId, productId, tokenHash, createdBy, createdAt, expiresAt)
       VALUES (?, ?, ?, ?, ?, ?, ?)`, [randomUUID(), organization.id, 'downloadable-product', 'a'.repeat(64), managerId, new Date().toISOString(), new Date(Date.now() + 60_000).toISOString()]);
        const response = await call(`/api/admin/organizations/${organization.id}/products`, adminToken, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ productIds: [] }),
        });
        expect(response.status).toBe(200);
        const revoked = await db.get('SELECT revokedAt FROM guest_download_links WHERE tokenHash = ?', ['a'.repeat(64)]);
        expect(revoked?.revokedAt).toBeTruthy();
    });
    it('lets an administrator create an organization with an assigned manager', async () => {
        const response = await call('/api/admin/organizations', adminToken, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: 'Admin Created Company', type: 'company', managerPhone: '081111111111' }),
        });
        expect(response.status).toBe(201);
        const { id } = await response.json();
        const manager = await db.get('SELECT userId, role, status FROM organization_members WHERE organizationId = ?', [id]);
        expect(manager).toEqual({ userId: managerId, role: 'manager', status: 'active' });
    });
});
