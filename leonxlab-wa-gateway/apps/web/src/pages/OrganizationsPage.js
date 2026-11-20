import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useCallback, useEffect, useState } from 'react';
import { OtpLogin } from '../components/OtpLogin';
import { AppIcon, CopyButton, SiteLayout, fileSizeLabel } from '../components/site';
const TYPES = [
    { value: 'company', label: 'Perusahaan' },
    { value: 'institution', label: 'Institusi' },
    { value: 'organization', label: 'Organisasi' },
    { value: 'group', label: 'Grup' },
];
async function request(url, init) {
    const response = await fetch(url, {
        credentials: 'include',
        ...init,
        headers: { ...(init?.json !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(init?.headers || {}) },
        body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
    });
    const text = await response.text();
    let body = {};
    try {
        body = text ? JSON.parse(text) : {};
    }
    catch {
        body = {};
    }
    if (!response.ok)
        throw new Error(body.error || body.message || `HTTP ${response.status}`);
    return body;
}
function shortDateTime(iso) {
    return new Date(iso).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
}
function feedback(error) {
    return error instanceof Error ? error.message : 'Permintaan gagal diproses.';
}
export function OrganizationsPage() {
    const [user, setUser] = useState(undefined);
    const [organizations, setOrganizations] = useState([]);
    const [invitations, setInvitations] = useState([]);
    const [selectedId, setSelectedId] = useState('');
    const [detail, setDetail] = useState(null);
    const [name, setName] = useState('');
    const [type, setType] = useState('company');
    const [invitePhone, setInvitePhone] = useState('');
    const [inviteRole, setInviteRole] = useState('member');
    const [expiresInHours, setExpiresInHours] = useState(24);
    const [generatedUrl, setGeneratedUrl] = useState('');
    const [busy, setBusy] = useState('');
    const [message, setMessage] = useState('');
    const load = useCallback(async () => {
        try {
            const sessionResponse = await fetch('/api/auth/me', { credentials: 'include' });
            if (!sessionResponse.ok) {
                if (sessionResponse.status === 401 || sessionResponse.status === 404) {
                    setUser(null);
                    setOrganizations([]);
                    setInvitations([]);
                    return;
                }
                throw new Error(`Gagal memuat akun (HTTP ${sessionResponse.status})`);
            }
            const session = await sessionResponse.json();
            if (!session.user) {
                setUser(null);
                return;
            }
            setUser(session.user);
            const data = await request('/api/organizations');
            setOrganizations(data.organizations);
            setInvitations(data.invitations);
            setSelectedId((id) => data.organizations.some((organization) => organization.id === id) ? id : data.organizations[0]?.id || '');
        }
        catch (error) {
            setMessage(feedback(error));
        }
    }, []);
    useEffect(() => { void load(); }, [load]);
    useEffect(() => {
        if (!selectedId) {
            setDetail(null);
            return;
        }
        let active = true;
        void request(`/api/organizations/${selectedId}`)
            .then((data) => { if (active)
            setDetail(data); })
            .catch((error) => { if (active)
            setMessage(feedback(error)); });
        return () => { active = false; };
    }, [selectedId]);
    async function createOrganization(event) {
        event.preventDefault();
        setBusy('create');
        setMessage('');
        try {
            const result = await request('/api/organizations', { method: 'POST', json: { name, type } });
            setName('');
            await load();
            setSelectedId(result.id);
            setMessage('Organisasi berhasil dibuat. Minta admin menetapkan produk yang akan digunakan.');
        }
        catch (error) {
            setMessage(feedback(error));
        }
        finally {
            setBusy('');
        }
    }
    async function acceptInvitation(id) {
        setBusy(id);
        setMessage('');
        try {
            await request(`/api/organizations/invitations/${id}/accept`, { method: 'POST' });
            await load();
            setMessage('Undangan diterima.');
        }
        catch (error) {
            setMessage(feedback(error));
        }
        finally {
            setBusy('');
        }
    }
    async function inviteMember(event) {
        event.preventDefault();
        if (!detail)
            return;
        setBusy('invite');
        setMessage('');
        try {
            await request(`/api/organizations/${detail.organization.id}/invitations`, {
                method: 'POST',
                json: { phone: invitePhone, role: inviteRole },
            });
            setInvitePhone('');
            const fresh = await request(`/api/organizations/${detail.organization.id}`);
            setDetail(fresh);
            setMessage('Undangan tersimpan. Anggota dapat menerimanya setelah masuk menggunakan nomor telepon tersebut.');
        }
        catch (error) {
            setMessage(feedback(error));
        }
        finally {
            setBusy('');
        }
    }
    async function removeMember(member) {
        if (!detail || !window.confirm(`Hapus ${member.name || member.phone} dari organisasi?`))
            return;
        setBusy(member.id);
        setMessage('');
        try {
            await request(`/api/organizations/${detail.organization.id}/members/${member.id}`, { method: 'DELETE' });
            setDetail(await request(`/api/organizations/${detail.organization.id}`));
        }
        catch (error) {
            setMessage(feedback(error));
        }
        finally {
            setBusy('');
        }
    }
    async function generateLink(product) {
        if (!detail)
            return;
        setBusy(product.id);
        setGeneratedUrl('');
        setMessage('');
        try {
            const result = await request(`/api/organizations/${detail.organization.id}/guest-links`, {
                method: 'POST',
                json: { productId: product.id, expiresInHours },
            });
            setGeneratedUrl(result.url);
            setMessage(`Tautan untuk ${product.name} berlaku sampai ${shortDateTime(result.expiresAt)}.`);
            setDetail(await request(`/api/organizations/${detail.organization.id}`));
        }
        catch (error) {
            setMessage(feedback(error));
        }
        finally {
            setBusy('');
        }
    }
    async function revokeLink(link) {
        if (!detail || !window.confirm('Cabut tautan unduhan ini sekarang?'))
            return;
        setBusy(link.id);
        setMessage('');
        try {
            await request(`/api/organizations/${detail.organization.id}/guest-links/${link.id}`, { method: 'DELETE' });
            setDetail(await request(`/api/organizations/${detail.organization.id}`));
        }
        catch (error) {
            setMessage(feedback(error));
        }
        finally {
            setBusy('');
        }
    }
    return (_jsx(SiteLayout, { children: _jsxs("main", { className: "container-page max-w-5xl py-8", children: [_jsxs("div", { className: "mb-6 flex flex-wrap items-end justify-between gap-3", children: [_jsxs("div", { children: [_jsx("h1", { className: "text-2xl font-semibold", children: "Organisasi" }), _jsx("p", { className: "mt-1 text-[13px] text-[color:var(--ink-2)]", children: "Kelola akses produk bersama, undangan anggota, dan tautan unduhan tamu." })] }), user?.isAdmin && _jsx("a", { className: "btn-outline", href: "/admin#organizations", children: "Atur produk organisasi" })] }), user === undefined && _jsx("div", { className: "h-40 animate-pulse rounded-lg bg-[#e6e6e6]" }), user === null && _jsx(OtpLogin, { title: "Masuk untuk mengelola organisasi", onDone: () => void load() }), user && (_jsxs(_Fragment, { children: [message && _jsx("p", { className: "mb-4 rounded border border-[color:var(--line)] bg-white px-3 py-2 text-sm", children: message }), invitations.length > 0 && _jsxs("section", { className: "card mb-5 overflow-hidden", children: [_jsx("h2", { className: "border-b border-[color:var(--line)] px-5 py-4 font-semibold", children: "Undangan organisasi" }), _jsx("ul", { children: invitations.map((invitation) => (_jsxs("li", { className: "flex flex-wrap items-center gap-3 border-t border-[color:var(--line)] px-5 py-3 first:border-t-0", children: [_jsxs("span", { className: "min-w-0 flex-1", children: [_jsx("strong", { children: invitation.organizationName }), " \u00B7 ", TYPES.find((item) => item.value === invitation.organizationType)?.label || invitation.organizationType, " \u00B7 ", invitation.role === 'manager' ? 'Pengelola' : 'Anggota'] }), _jsx("button", { className: "btn-primary", disabled: busy === invitation.id, onClick: () => void acceptInvitation(invitation.id), children: busy === invitation.id ? 'Memproses…' : 'Terima undangan' })] }, invitation.id))) })] }), _jsxs("div", { className: "grid gap-5 lg:grid-cols-[280px_1fr]", children: [_jsxs("aside", { className: "space-y-4", children: [_jsxs("section", { className: "card overflow-hidden", children: [_jsx("h2", { className: "border-b border-[color:var(--line)] px-5 py-4 font-semibold", children: "Organisasi saya" }), organizations.length === 0
                                                    ? _jsx("p", { className: "px-5 py-4 text-sm text-[color:var(--ink-2)]", children: "Belum tergabung dalam organisasi." })
                                                    : _jsx("ul", { children: organizations.map((organization) => (_jsx("li", { className: "border-t border-[color:var(--line)] first:border-t-0", children: _jsxs("button", { className: `w-full px-5 py-3 text-left hover:bg-[#f9f9f9] ${selectedId === organization.id ? 'bg-[#f0f6fc]' : ''}`, onClick: () => { setSelectedId(organization.id); setGeneratedUrl(''); }, children: [_jsx("span", { className: "block font-semibold", children: organization.name }), _jsxs("span", { className: "text-xs text-[color:var(--ink-2)]", children: [TYPES.find((item) => item.value === organization.type)?.label || organization.type, " \u00B7 ", organization.role === 'manager' ? 'Pengelola' : 'Anggota'] })] }) }, organization.id))) })] }), _jsxs("section", { className: "card p-5", children: [_jsx("h2", { className: "font-semibold", children: "Buat organisasi" }), _jsxs("form", { className: "mt-3 space-y-3", onSubmit: (event) => void createOrganization(event), children: [_jsxs("label", { className: "block", children: [_jsx("span", { className: "label", children: "Nama" }), _jsx("input", { className: "input", value: name, onChange: (event) => setName(event.target.value), minLength: 2, maxLength: 120, required: true })] }), _jsxs("label", { className: "block", children: [_jsx("span", { className: "label", children: "Jenis" }), _jsx("select", { className: "input", value: type, onChange: (event) => setType(event.target.value), children: TYPES.map((item) => _jsx("option", { value: item.value, children: item.label }, item.value)) })] }), _jsx("button", { className: "btn-primary w-full", disabled: busy === 'create', children: busy === 'create' ? 'Membuat…' : 'Buat organisasi' })] })] })] }), detail && (_jsxs("div", { className: "space-y-5", children: [_jsxs("section", { className: "card overflow-hidden", children: [_jsxs("div", { className: "border-b border-[color:var(--line)] px-5 py-4", children: [_jsx("h2", { className: "text-lg font-semibold", children: detail.organization.name }), _jsxs("p", { className: "text-[13px] text-[color:var(--ink-2)]", children: [detail.membership.role === 'manager' ? 'Pengelola organisasi' : 'Anggota organisasi', " \u00B7 Produk hanya tersedia setelah ditetapkan admin."] })] }), detail.products.length === 0
                                                    ? _jsx("p", { className: "px-5 py-5 text-sm text-[color:var(--ink-2)]", children: "Belum ada produk unduhan yang ditetapkan. Hubungi admin LeonXLab." })
                                                    : _jsxs("div", { className: "divide-y divide-[color:var(--line)]", children: [_jsxs("div", { className: "flex flex-wrap items-center gap-3 px-5 py-3", children: [_jsxs("label", { className: "flex items-center gap-2 text-sm", children: [_jsx("span", { children: "Masa berlaku tautan" }), _jsxs("select", { className: "input w-auto", value: expiresInHours, onChange: (event) => setExpiresInHours(Number(event.target.value)), children: [_jsx("option", { value: 1, children: "1 jam" }), _jsx("option", { value: 24, children: "24 jam" }), _jsx("option", { value: 72, children: "3 hari" }), _jsx("option", { value: 168, children: "7 hari" }), _jsx("option", { value: 720, children: "30 hari" })] })] }), _jsx("span", { className: "text-xs text-[color:var(--ink-2)]", children: "Tautan dapat dipakai berulang sampai kedaluwarsa atau dicabut." })] }), detail.products.map((product) => (_jsxs("div", { className: "flex flex-wrap items-center gap-3 px-5 py-4", children: [_jsx(AppIcon, { product: product, size: 40 }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("div", { className: "font-semibold", children: product.name }), _jsx("div", { className: "text-[13px] text-[color:var(--ink-2)]", children: [product.version && `Versi ${product.version}`, fileSizeLabel(product.fileSize), product.requiresPassword && 'dilindungi password'].filter(Boolean).join(' · ') })] }), _jsx("button", { className: "btn-primary", disabled: Boolean(busy), onClick: () => void generateLink(product), children: busy === product.id ? 'Membuat…' : 'Buat link tamu' })] }, product.id)))] }), generatedUrl && _jsxs("div", { className: "border-t border-[color:var(--line)] bg-[#f9f9f9] px-5 py-3", children: [_jsx("p", { className: "mb-2 text-xs text-[color:var(--ink-2)]", children: "Simpan atau bagikan tautan ini sekarang. Token penuh tidak ditampilkan lagi setelah halaman dimuat ulang." }), _jsxs("div", { className: "flex gap-2", children: [_jsx("input", { className: "input min-w-0 font-mono text-xs", readOnly: true, value: generatedUrl }), _jsx(CopyButton, { value: generatedUrl })] })] })] }), detail.membership.role === 'manager' && _jsxs("section", { className: "card overflow-hidden", children: [_jsx("div", { className: "border-b border-[color:var(--line)] px-5 py-4", children: _jsx("h2", { className: "font-semibold", children: "Anggota" }) }), _jsxs("form", { className: "grid gap-2 border-b border-[color:var(--line)] bg-[#fafafa] p-4 sm:grid-cols-[1fr_150px_auto]", onSubmit: (event) => void inviteMember(event), children: [_jsx("input", { className: "input", value: invitePhone, onChange: (event) => setInvitePhone(event.target.value), placeholder: "Nomor WhatsApp, contoh 0812\u2026", minLength: 8, required: true }), _jsxs("select", { className: "input", value: inviteRole, onChange: (event) => setInviteRole(event.target.value), children: [_jsx("option", { value: "member", children: "Anggota" }), _jsx("option", { value: "manager", children: "Pengelola" })] }), _jsx("button", { className: "btn-outline", disabled: busy === 'invite', children: busy === 'invite' ? 'Mengundang…' : 'Undang' })] }), _jsx("ul", { children: detail.members.map((member) => (_jsxs("li", { className: "flex flex-wrap items-center gap-3 border-t border-[color:var(--line)] px-5 py-3 first:border-t-0", children: [_jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("span", { className: "font-medium", children: member.name || member.phone }), _jsxs("span", { className: "ml-2 text-xs text-[color:var(--ink-2)]", children: [member.role === 'manager' ? 'Pengelola' : 'Anggota', " \u00B7 ", member.status === 'active' ? 'Aktif' : 'Menunggu undangan'] })] }), _jsx("button", { className: "btn-ghost text-red-700", disabled: busy === member.id, onClick: () => void removeMember(member), children: "Hapus" })] }, member.id))) })] }), _jsxs("section", { className: "card overflow-hidden", children: [_jsx("div", { className: "border-b border-[color:var(--line)] px-5 py-4", children: _jsx("h2", { className: "font-semibold", children: "Tautan unduhan tamu" }) }), detail.links.length === 0
                                                    ? _jsx("p", { className: "px-5 py-4 text-sm text-[color:var(--ink-2)]", children: "Belum ada tautan yang dibuat." })
                                                    : _jsx("ul", { children: detail.links.map((link) => {
                                                            const expired = Date.parse(link.expiresAt) <= Date.now();
                                                            const inactive = Boolean(link.revokedAt) || expired;
                                                            return _jsxs("li", { className: "flex flex-wrap items-center gap-3 border-t border-[color:var(--line)] px-5 py-3 first:border-t-0", children: [_jsxs("span", { className: "min-w-0 flex-1", children: [_jsx("strong", { children: link.productName }), _jsx("span", { className: "ml-2 text-xs text-[color:var(--ink-2)]", children: inactive ? (link.revokedAt ? 'Dicabut' : 'Kedaluwarsa') : `Berlaku sampai ${shortDateTime(link.expiresAt)}` })] }), !inactive && _jsx("button", { className: "btn-ghost text-red-700", disabled: busy === link.id, onClick: () => void revokeLink(link), children: "Cabut" })] }, link.id);
                                                        }) })] })] }))] })] }))] }) }));
}
