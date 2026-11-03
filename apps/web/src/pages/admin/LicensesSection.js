import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppIcon } from '../../components/site';
import { Badge, Field, Notice, PageHeader, Panel, Table, adminFetch, localWa, shortDate, statusBadge } from './shared';
const KIND = { license: 'Kode lisensi', 'license-manager': 'Akun API', releasehub: 'Project', app: 'Akses unduhan' };
function EditLicense({ license, onClose, onSaved }) {
    const [form, setForm] = useState({ title: license.title || '', organizer: license.organizer || '', year: String(license.year || ''), expiresAt: license.expiresAt?.slice(0, 10) || '', status: license.status });
    const [error, setError] = useState('');
    async function save(event) {
        event.preventDefault();
        try {
            await adminFetch(`/api/licenses/${license.id}`, { method: 'PATCH', json: {
                    title: form.title, organizer: form.organizer, ...(form.year ? { year: Number(form.year) } : {}),
                    expiresAt: form.expiresAt ? new Date(`${form.expiresAt}T23:59:59Z`).toISOString() : null, status: form.status,
                } });
            onSaved();
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Gagal menyimpan');
        }
    }
    return (_jsx("div", { className: "fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4", onMouseDown: (e) => { if (e.target === e.currentTarget)
            onClose(); }, children: _jsxs("form", { onSubmit: (e) => void save(e), className: "w-full max-w-lg rounded-lg bg-white shadow-[0_32px_64px_rgba(0,0,0,0.24)]", children: [_jsxs("div", { className: "border-b border-[color:var(--line)] px-5 py-4", children: [_jsx("div", { className: "text-[13px] text-[color:var(--ink-2)]", children: license.productName || 'Lisensi' }), _jsx("h3", { className: "font-mono text-base font-semibold", children: license.compactCode || license.licenseId })] }), _jsxs("div", { className: "grid gap-4 p-5 sm:grid-cols-2", children: [_jsx(Field, { label: "Judul / acara", children: _jsx("input", { className: "input", value: form.title, onChange: (e) => setForm({ ...form, title: e.target.value }) }) }), _jsx(Field, { label: "Penyelenggara", children: _jsx("input", { className: "input", value: form.organizer, onChange: (e) => setForm({ ...form, organizer: e.target.value }) }) }), _jsx(Field, { label: "Tahun", children: _jsx("input", { className: "input", type: "number", value: form.year, onChange: (e) => setForm({ ...form, year: e.target.value }) }) }), _jsx(Field, { label: "Berlaku sampai", hint: "Kosongkan untuk tanpa batas", children: _jsx("input", { className: "input", type: "date", value: form.expiresAt, onChange: (e) => setForm({ ...form, expiresAt: e.target.value }) }) }), _jsx(Field, { label: "Status", children: _jsxs("select", { className: "input", value: form.status, onChange: (e) => setForm({ ...form, status: e.target.value }), children: [_jsx("option", { value: "active", children: "Aktif" }), _jsx("option", { value: "revoked", children: "Dicabut" }), _jsx("option", { value: "expired", children: "Berakhir" })] }) })] }), error && _jsx("div", { className: "px-5 pb-3", children: _jsx(Notice, { text: error, tone: "error" }) }), _jsxs("div", { className: "flex justify-end gap-2 border-t border-[color:var(--line)] bg-[#f9f9f9] px-5 py-3", children: [_jsx("button", { type: "button", className: "btn-outline", onClick: onClose, children: "Batal" }), _jsx("button", { type: "submit", className: "btn-primary", children: "Simpan" })] })] }) }));
}
export function LicensesSection({ go }) {
    const [licenses, setLicenses] = useState(null);
    const [items, setItems] = useState(null);
    const [editing, setEditing] = useState(null);
    const [query, setQuery] = useState('');
    const [message, setMessage] = useState({ text: '', tone: 'info' });
    const load = useCallback(async () => {
        try {
            const [l, e] = await Promise.all([adminFetch('/api/licenses'), adminFetch('/api/admin/entitlements')]);
            setLicenses(l);
            setItems(e);
        }
        catch (error) {
            setMessage({ text: error instanceof Error ? error.message : 'Gagal memuat', tone: 'error' });
        }
    }, []);
    useEffect(() => { void load(); }, [load]);
    const q = query.trim().toLowerCase();
    const shownLicenses = useMemo(() => (licenses || []).filter((l) => !q || `${l.productName} ${l.compactCode} ${l.licenseId} ${l.title} ${l.organizer} ${l.customerName} ${l.customerPhone}`.toLowerCase().includes(q)), [licenses, q]);
    // Licence codes already have their own table above; this one covers subscriptions, projects and app access.
    const shownItems = useMemo(() => (items || []).filter((i) => i.kind !== 'license' && (!q || `${i.productName} ${i.identifier} ${i.title} ${i.customerName} ${i.phone}`.toLowerCase().includes(q))), [items, q]);
    async function removeLicense(license) {
        if (!window.confirm(`Hapus lisensi ${license.compactCode || license.licenseId}? Aplikasi yang memakainya akan berhenti.`))
            return;
        try {
            await adminFetch(`/api/licenses/${license.id}`, { method: 'DELETE' });
            await load();
        }
        catch (error) {
            setMessage({ text: error instanceof Error ? error.message : 'Gagal', tone: 'error' });
        }
    }
    async function act(item, action, days) {
        if (action === 'revoke' && !window.confirm(`Cabut ${item.productName} (${item.identifier}) milik ${item.customerName || localWa(item.phone)}?`))
            return;
        try {
            await adminFetch('/api/admin/entitlements/action', { method: 'POST', json: { id: item.id, action, ...(days ? { days } : {}) } });
            setMessage({ text: action === 'extend' ? `Diperpanjang ${days} hari.` : action === 'revoke' ? 'Dicabut.' : 'Diaktifkan kembali.', tone: 'success' });
            await load();
        }
        catch (error) {
            setMessage({ text: error instanceof Error ? error.message : 'Gagal', tone: 'error' });
        }
    }
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: "Lisensi", description: "Kode lisensi per aplikasi, serta lisensi aplikasi yang dimiliki setiap pengguna.", actions: _jsxs(_Fragment, { children: [_jsx("input", { value: query, onChange: (e) => setQuery(e.target.value), placeholder: "Cari aplikasi, kode, pengguna", className: "input w-64" }), _jsx("button", { className: "btn-primary", onClick: () => go('assign'), children: "Assign produk" })] }) }), _jsx("div", { className: "mb-3", children: _jsx(Notice, { text: message.text, tone: message.tone }) }), _jsx(Panel, { title: `Kode lisensi (${shownLicenses.length})`, flush: true, children: _jsx(Table, { head: ['Aplikasi', 'Kode', 'Acara / judul', 'Pengguna', 'Env', 'Status', 'Berlaku s.d.', ''], empty: licenses && !shownLicenses.length ? 'Tidak ada lisensi' : false, children: shownLicenses.map((l) => (_jsxs("tr", { children: [_jsx("td", { children: _jsxs("div", { className: "flex items-center gap-2", children: [_jsx(AppIcon, { product: { name: l.productName || '?', icon: l.productIcon }, size: 24 }), _jsx("span", { className: "font-semibold", children: l.productName || '—' })] }) }), _jsxs("td", { children: [_jsx("div", { className: "font-mono text-xs", children: l.compactCode || '—' }), _jsx("div", { className: "font-mono text-[11px] text-[color:var(--ink-3)]", children: l.licenseId })] }), _jsxs("td", { children: [_jsx("div", { children: l.title || '—' }), _jsx("div", { className: "text-xs text-[color:var(--ink-2)]", children: [l.organizer, l.year].filter(Boolean).join(' · ') })] }), _jsx("td", { children: l.customerName || l.customerPhone ? _jsxs(_Fragment, { children: [_jsx("div", { children: l.customerName }), _jsx("div", { className: "text-xs text-[color:var(--ink-2)]", children: localWa(l.customerPhone) })] }) : _jsx("span", { className: "text-[color:var(--ink-3)]", children: "\u2014" }) }), _jsx("td", { children: l.environment === 'development' ? _jsx(Badge, { tone: "blue", children: "DEV" }) : _jsx(Badge, { tone: "grey", children: "PROD" }) }), _jsx("td", { children: statusBadge(l.effectiveStatus || l.status) }), _jsx("td", { className: "whitespace-nowrap", children: l.expiresAt ? shortDate(l.expiresAt) : 'Tanpa batas' }), _jsxs("td", { className: "whitespace-nowrap text-right", children: [_jsx("button", { className: "btn-ghost px-2", onClick: () => setEditing(l), children: "Ubah" }), _jsx("button", { className: "btn-ghost px-2 text-[#a4262c]", onClick: () => void removeLicense(l), children: "Hapus" })] })] }, l.id))) }) }), _jsx("div", { className: "mt-4", children: _jsx(Panel, { title: `User App License (${shownItems.length})`, actions: _jsx("span", { className: "text-xs text-[color:var(--ink-2)]", children: "Langganan, project, dan akses aplikasi per pengguna" }), flush: true, children: _jsx(Table, { head: ['Pengguna', 'Aplikasi', 'Jenis', 'ID', 'Status', 'Berlaku s.d.', 'Sumber', ''], empty: items && !shownItems.length ? 'Belum ada' : false, children: shownItems.map((i) => (_jsxs("tr", { children: [_jsxs("td", { children: [_jsx("div", { children: i.customerName || '—' }), _jsx("div", { className: "text-xs text-[color:var(--ink-2)]", children: localWa(i.phone) })] }), _jsx("td", { children: _jsxs("div", { className: "flex items-center gap-2", children: [_jsx(AppIcon, { product: { name: i.productName, icon: i.productIcon }, size: 24 }), _jsxs("div", { children: [_jsx("div", { className: "font-semibold", children: i.productName }), i.title && _jsx("div", { className: "text-xs text-[color:var(--ink-2)]", children: i.title })] })] }) }), _jsx("td", { children: KIND[i.kind] }), _jsx("td", { className: "font-mono text-xs", children: i.kind === 'app' ? '—' : i.identifier }), _jsx("td", { children: statusBadge(i.status) }), _jsx("td", { className: "whitespace-nowrap", children: i.expiresAt ? shortDate(i.expiresAt) : 'Tanpa batas' }), _jsx("td", { children: i.source === 'admin' ? _jsx(Badge, { tone: "blue", children: "Assign admin" }) : i.orderId ? _jsx("a", { href: `/orders/${i.orderId}`, target: "_blank", rel: "noreferrer", className: "link", children: "Pesanan" }) : 'Pesanan' }), _jsxs("td", { className: "whitespace-nowrap text-right", children: [i.kind !== 'app' && _jsx("button", { className: "btn-ghost px-2", onClick: () => void act(i, 'extend', 30), children: "+30 hari" }), i.status === 'revoked'
                                            ? _jsx("button", { className: "btn-ghost px-2", onClick: () => void act(i, 'activate'), children: "Aktifkan" })
                                            : _jsx("button", { className: "btn-ghost px-2 text-[#a4262c]", onClick: () => void act(i, 'revoke'), children: "Cabut" })] })] }, i.id))) }) }) }), editing && _jsx(EditLicense, { license: editing, onClose: () => setEditing(null), onSaved: () => { setEditing(null); void load(); } })] }));
}
