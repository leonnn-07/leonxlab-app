import { jsx as _jsx, Fragment as _Fragment, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useState } from 'react';
import { adminFetch, Badge, Field, Notice, Panel, PageHeader, Stat, Table, idr, dateTime, shortDate } from './shared';
export function OtpSection() {
    const [overview, setOverview] = useState(null);
    const [message, setMessage] = useState({ text: '', tone: 'info' });
    const [balanceFor, setBalanceFor] = useState(null);
    const [balanceForm, setBalanceForm] = useState({ amount: '', direction: 'credit', reason: '' });
    const [editing, setEditing] = useState(null);
    const [accountFor, setAccountFor] = useState(null);
    const [accountForm, setAccountForm] = useState({ discountPercent: '0', status: 'active' });
    async function load() {
        try {
            setOverview(await adminFetch('/api/otp/admin/overview'));
        }
        catch (error) {
            setMessage({ text: error instanceof Error ? error.message : 'Gagal memuat data LxOTP.', tone: 'error' });
            setOverview(null);
        }
    }
    useEffect(() => { void load(); }, []);
    async function adjustBalance(event) {
        event.preventDefault();
        if (!balanceFor)
            return;
        const amount = Math.round(Number(balanceForm.amount));
        if (!amount || amount <= 0)
            return setMessage({ text: 'Nominal harus lebih dari 0.', tone: 'error' });
        try {
            const result = await adminFetch(`/api/otp/admin/accounts/${encodeURIComponent(balanceFor)}/balance`, {
                method: 'POST', json: { amount, direction: balanceForm.direction, reason: balanceForm.reason || undefined },
            });
            setMessage({ text: `Saldo diperbarui menjadi ${idr(result.balanceAfter)}.`, tone: 'success' });
            setBalanceFor(null);
            setBalanceForm({ amount: '', direction: 'credit', reason: '' });
            await load();
        }
        catch (error) {
            setMessage({ text: error instanceof Error ? error.message : 'Gagal menyesuaikan saldo.', tone: 'error' });
        }
    }
    async function saveAccount(event) {
        event.preventDefault();
        if (!accountFor)
            return;
        try {
            await adminFetch(`/api/otp/admin/accounts/${encodeURIComponent(accountFor)}/settings`, {
                method: 'POST', json: { discountPercent: Number(accountForm.discountPercent) || 0, status: accountForm.status },
            });
            setMessage({ text: 'Pengaturan akun tersimpan.', tone: 'success' });
            setAccountFor(null);
            await load();
        }
        catch (error) {
            setMessage({ text: error instanceof Error ? error.message : 'Gagal menyimpan pengaturan akun.', tone: 'error' });
        }
    }
    async function rotateKey(accountId) {
        try {
            const { apiKey } = await adminFetch(`/api/otp/admin/accounts/${encodeURIComponent(accountId)}/rotate-api-key`, { method: 'POST' });
            setMessage({ text: `API key baru untuk ${accountId}: ${apiKey} (tampilkan sekali ke pemilik akun)`, tone: 'success' });
            await load();
        }
        catch (error) {
            setMessage({ text: error instanceof Error ? error.message : 'Gagal memutar API key.', tone: 'error' });
        }
    }
    async function confirmTopup(reference) {
        try {
            const result = await adminFetch(`/api/otp/admin/topups/${encodeURIComponent(reference)}/confirm`, { method: 'POST' });
            setMessage({ text: `Top-up dikonfirmasi, saldo akun menjadi ${idr(result.balanceAfter)}.`, tone: 'success' });
            await load();
        }
        catch (error) {
            setMessage({ text: error instanceof Error ? error.message : 'Gagal mengonfirmasi top-up.', tone: 'error' });
        }
    }
    async function cancelTopup(reference) {
        try {
            await adminFetch(`/api/otp/admin/topups/${encodeURIComponent(reference)}/cancel`, { method: 'POST' });
            setMessage({ text: 'Top-up dibatalkan.', tone: 'success' });
            await load();
        }
        catch (error) {
            setMessage({ text: error instanceof Error ? error.message : 'Gagal membatalkan top-up.', tone: 'error' });
        }
    }
    function startEdit(service) {
        setEditing({
            code: service.code,
            name: service.name,
            basePrice: String(service.basePrice),
            costPrice: String(service.costPrice),
            status: service.status,
            senderName: '',
            template: '',
            tiers: service.tiers.map((tier) => `${tier.minQty}:${tier.unitPrice}`).join(', '),
        });
    }
    async function saveService(event) {
        event.preventDefault();
        if (!editing)
            return;
        const tiers = editing.tiers
            .split(',')
            .map((chunk) => chunk.trim())
            .filter(Boolean)
            .map((chunk) => {
            const [minQty, unitPrice] = chunk.split(':').map((part) => Number(part.trim()));
            return { minQty: minQty || 1, unitPrice: unitPrice || 0 };
        });
        try {
            await adminFetch(`/api/otp/admin/services/${encodeURIComponent(editing.code)}`, {
                method: 'POST',
                json: {
                    name: editing.name,
                    basePrice: Math.round(Number(editing.basePrice)),
                    costPrice: Math.round(Number(editing.costPrice)),
                    status: editing.status,
                    ...(editing.senderName ? { senderName: editing.senderName } : {}),
                    ...(editing.template ? { template: editing.template } : {}),
                    ...(tiers.length ? { tiers } : {}),
                },
            });
            setMessage({ text: `Layanan ${editing.code} diperbarui.`, tone: 'success' });
            setEditing(null);
            await load();
        }
        catch (error) {
            setMessage({ text: error instanceof Error ? error.message : 'Gagal menyimpan layanan.', tone: 'error' });
        }
    }
    async function ensurePlatform() {
        try {
            const { account } = await adminFetch('/api/otp/admin/accounts/platform', { method: 'POST' });
            setMessage({ text: `Akun platform siap: ${account.accountId} (saldo ${idr(account.balance)}).`, tone: 'success' });
            await load();
        }
        catch (error) {
            setMessage({ text: error instanceof Error ? error.message : 'Gagal menyiapkan akun platform.', tone: 'error' });
        }
    }
    if (!overview)
        return _jsx(PageHeader, { title: "LxOTP", description: "Memuat\u2026" });
    const { accounts, services, pendingTopups, stats } = overview;
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: "LxOTP", description: "Layanan OTP WhatsApp prabayar: saldo akun, konfirmasi top-up, dan harga katalog.", actions: _jsxs(_Fragment, { children: [_jsx("button", { type: "button", className: "btn-outline", onClick: () => void ensurePlatform(), children: "Akun platform" }), _jsx("button", { type: "button", className: "btn-outline", onClick: () => void load(), children: "Muat ulang" })] }) }), message.text && _jsx(Notice, { text: message.text, tone: message.tone }), _jsxs("div", { className: "mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4", children: [_jsx(Stat, { label: `Pendapatan ${stats.windowDays} hari`, value: idr(stats.revenue), note: `margin ${idr(stats.margin)}` }), _jsx(Stat, { label: "OTP terkirim", value: stats.delivered.toLocaleString('id-ID'), note: `${stats.failed} gagal dari ${stats.orders} order` }), _jsx(Stat, { label: "Saldo mengendap", value: idr(stats.outstandingBalance), note: `${accounts.length} akun terdaftar` }), _jsx(Stat, { label: "Top-up masuk", value: idr(stats.topups), note: `${pendingTopups.length} menunggu konfirmasi` })] }), _jsxs("div", { className: "mt-4 grid gap-4", children: [_jsx(Panel, { title: "Top-up menunggu konfirmasi", children: _jsxs(Table, { head: ['Referensi', 'Akun', 'Nominal', 'Dibayar', 'Kode unik', 'Dibuat', 'Aksi'], children: [pendingTopups.map((topup) => (_jsxs("tr", { children: [_jsx("td", { children: _jsx("code", { className: "block truncate font-mono text-xs", children: topup.reference }) }), _jsx("td", { className: "font-mono text-xs", children: topup.accountId }), _jsx("td", { className: "tabular-nums", children: idr(topup.amount) }), _jsx("td", { className: "tabular-nums", children: idr(topup.totalAmount) }), _jsx("td", { className: "font-mono text-xs", children: topup.uniqueCode }), _jsx("td", { className: "text-xs", children: dateTime(topup.createdAt) }), _jsxs("td", { className: "flex gap-1", children: [_jsx("button", { type: "button", className: "btn-primary px-2 py-1 text-[11px]", onClick: () => void confirmTopup(topup.reference), children: "Konfirmasi" }), _jsx("button", { type: "button", className: "btn-outline px-2 py-1 text-[11px]", onClick: () => void cancelTopup(topup.reference), children: "Batal" })] })] }, topup.reference))), pendingTopups.length === 0 && _jsx("tr", { children: _jsx("td", { colSpan: 7, className: "text-center text-[color:var(--ink-3)]", children: "Tidak ada top-up menunggu." }) })] }) }), _jsxs(Panel, { title: "Akun OTP", children: [_jsxs(Table, { head: ['Akun', 'Kontak', 'Saldo', 'Diskon', 'Terkirim', 'Status', 'Aksi'], children: [accounts.map((account) => (_jsxs("tr", { children: [_jsxs("td", { children: [_jsx("div", { className: "font-medium", children: account.name }), _jsx("code", { className: "block truncate font-mono text-xs text-[color:var(--ink-2)]", children: account.accountId })] }), _jsxs("td", { className: "text-xs", children: [_jsx("div", { className: "font-mono", children: account.phone || '—' }), _jsx("div", { className: "text-[color:var(--ink-2)]", children: account.email || '—' })] }), _jsx("td", { className: "font-semibold tabular-nums", children: idr(account.balance) }), _jsxs("td", { className: "tabular-nums", children: [account.discountPercent, "%"] }), _jsx("td", { className: "tabular-nums", children: account.totalSent.toLocaleString('id-ID') }), _jsxs("td", { children: [account.status === 'active' ? _jsx(Badge, { tone: "green", children: "Aktif" }) : _jsx(Badge, { tone: "red", children: "Nonaktif" }), account.testMode && _jsx("div", { className: "mt-1", children: _jsx(Badge, { tone: "amber", children: "Uji" }) })] }), _jsxs("td", { className: "flex flex-wrap gap-1", children: [_jsx("button", { type: "button", className: "btn-outline px-2 py-1 text-[11px]", onClick: () => { setBalanceFor(account.accountId); setBalanceForm({ amount: '', direction: 'credit', reason: '' }); }, children: "Saldo" }), _jsx("button", { type: "button", className: "btn-outline px-2 py-1 text-[11px]", onClick: () => { setAccountFor(account.accountId); setAccountForm({ discountPercent: String(account.discountPercent), status: account.status }); }, children: "Atur" }), _jsx("button", { type: "button", className: "btn-outline px-2 py-1 text-[11px]", onClick: () => void rotateKey(account.accountId), children: "Key" })] })] }, account.accountId))), accounts.length === 0 && _jsx("tr", { children: _jsx("td", { colSpan: 7, className: "text-center text-[color:var(--ink-3)]", children: "Belum ada akun OTP." }) })] }), balanceFor && (_jsxs("form", { onSubmit: adjustBalance, className: "mt-4 grid gap-3 rounded border border-[color:var(--line)] p-4 sm:grid-cols-4", children: [_jsxs("div", { className: "text-[13px] sm:col-span-4", children: ["Atur saldo ", _jsx("code", { className: "font-mono", children: balanceFor })] }), _jsx(Field, { label: "Nominal (Rp)", children: _jsx("input", { className: "input", type: "number", min: 1, value: balanceForm.amount, onChange: (e) => setBalanceForm({ ...balanceForm, amount: e.target.value }), required: true }) }), _jsx(Field, { label: "Arah", children: _jsxs("select", { className: "input", value: balanceForm.direction, onChange: (e) => setBalanceForm({ ...balanceForm, direction: e.target.value }), children: [_jsx("option", { value: "credit", children: "Tambah (credit)" }), _jsx("option", { value: "debit", children: "Kurangi (debit)" })] }) }), _jsx(Field, { label: "Alasan", children: _jsx("input", { className: "input", value: balanceForm.reason, onChange: (e) => setBalanceForm({ ...balanceForm, reason: e.target.value }), placeholder: "promo / koreksi" }) }), _jsxs("div", { className: "flex items-end gap-2", children: [_jsx("button", { type: "submit", className: "btn-primary", children: "Simpan" }), _jsx("button", { type: "button", className: "btn-ghost", onClick: () => setBalanceFor(null), children: "Batal" })] })] })), accountFor && (_jsxs("form", { onSubmit: saveAccount, className: "mt-4 grid gap-3 rounded border border-[color:var(--line)] p-4 sm:grid-cols-3", children: [_jsxs("div", { className: "text-[13px] sm:col-span-3", children: ["Pengaturan akun ", _jsx("code", { className: "font-mono", children: accountFor })] }), _jsx(Field, { label: "Diskon (%)", hint: "0\u201360, berlaku di atas harga tier", children: _jsx("input", { className: "input", type: "number", min: 0, max: 60, value: accountForm.discountPercent, onChange: (e) => setAccountForm({ ...accountForm, discountPercent: e.target.value }) }) }), _jsx(Field, { label: "Status", children: _jsxs("select", { className: "input", value: accountForm.status, onChange: (e) => setAccountForm({ ...accountForm, status: e.target.value }), children: [_jsx("option", { value: "active", children: "Aktif" }), _jsx("option", { value: "suspended", children: "Nonaktif" })] }) }), _jsxs("div", { className: "flex items-end gap-2", children: [_jsx("button", { type: "submit", className: "btn-primary", children: "Simpan" }), _jsx("button", { type: "button", className: "btn-ghost", onClick: () => setAccountFor(null), children: "Batal" })] })] }))] }), _jsxs(Panel, { title: "Katalog & harga", children: [_jsxs(Table, { head: ['Layanan', 'Kode', 'Harga dasar', 'Modal', 'Mulai dari', 'Tier', 'Status', 'Aksi'], children: [services.map((service) => (_jsxs("tr", { children: [_jsx("td", { className: "font-medium", children: service.name }), _jsx("td", { children: _jsx("code", { className: "font-mono text-xs", children: service.code }) }), _jsx("td", { className: "tabular-nums", children: idr(service.basePrice) }), _jsx("td", { className: "tabular-nums", children: service.costPrice ? idr(service.costPrice) : _jsx("span", { className: "text-[color:var(--ink-3)]", children: "belum diisi" }) }), _jsx("td", { className: "tabular-nums", children: idr(service.priceFrom) }), _jsx("td", { className: "text-xs text-[color:var(--ink-2)]", children: service.tiers.map((tier) => `${tier.minQty.toLocaleString('id-ID')}+: ${idr(tier.unitPrice)}`).join(' · ') || '—' }), _jsx("td", { children: service.status === 'active' ? _jsx(Badge, { tone: "green", children: "Aktif" }) : _jsx(Badge, { tone: "grey", children: "Nonaktif" }) }), _jsx("td", { children: _jsx("button", { type: "button", className: "btn-outline px-2 py-1 text-[11px]", onClick: () => startEdit(service), children: "Ubah" }) })] }, service.code))), services.length === 0 && _jsx("tr", { children: _jsx("td", { colSpan: 8, className: "text-center text-[color:var(--ink-3)]", children: "Katalog kosong." }) })] }), editing && (_jsxs("form", { onSubmit: saveService, className: "mt-4 grid gap-3 rounded border border-[color:var(--line)] p-4 sm:grid-cols-3", children: [_jsxs("div", { className: "text-[13px] sm:col-span-3", children: ["Ubah layanan ", _jsx("code", { className: "font-mono", children: editing.code })] }), _jsx(Field, { label: "Nama", children: _jsx("input", { className: "input", value: editing.name, onChange: (e) => setEditing({ ...editing, name: e.target.value }), required: true }) }), _jsx(Field, { label: "Harga dasar (Rp)", children: _jsx("input", { className: "input", type: "number", min: 1, value: editing.basePrice, onChange: (e) => setEditing({ ...editing, basePrice: e.target.value }), required: true }) }), _jsx(Field, { label: "Harga modal (Rp)", hint: "Dasar lantai margin Rp50", children: _jsx("input", { className: "input", type: "number", min: 0, value: editing.costPrice, onChange: (e) => setEditing({ ...editing, costPrice: e.target.value }) }) }), _jsx(Field, { label: "Tier (qty:harga, pisah koma)", hint: "Contoh: 1:350, 100:300, 1000:265", children: _jsx("input", { className: "input font-mono text-xs", value: editing.tiers, onChange: (e) => setEditing({ ...editing, tiers: e.target.value }) }) }), _jsx(Field, { label: "Nama pengirim", children: _jsx("input", { className: "input", value: editing.senderName, onChange: (e) => setEditing({ ...editing, senderName: e.target.value }), placeholder: "LeonXLab" }) }), _jsx(Field, { label: "Status", children: _jsxs("select", { className: "input", value: editing.status, onChange: (e) => setEditing({ ...editing, status: e.target.value }), children: [_jsx("option", { value: "active", children: "Aktif" }), _jsx("option", { value: "inactive", children: "Nonaktif" })] }) }), _jsx(Field, { label: "Template pesan", hint: "Wajib memuat {{otp}}; {{minutes}} diisi otomatis", children: _jsx("input", { className: "input sm:col-span-3", value: editing.template, onChange: (e) => setEditing({ ...editing, template: e.target.value }), placeholder: "Kode OTP Anda: {{otp}}. Berlaku {{minutes}} menit." }) }), _jsxs("div", { className: "flex items-end gap-2 sm:col-span-3", children: [_jsx("button", { type: "submit", className: "btn-primary", children: "Simpan" }), _jsx("button", { type: "button", className: "btn-ghost", onClick: () => setEditing(null), children: "Batal" })] })] }))] }), _jsxs(Panel, { title: "Kesiapan layanan", children: [_jsxs("div", { className: "grid gap-3 text-[13px] sm:grid-cols-2", children: [_jsxs("div", { children: ["WhatsApp bot: ", overview.webhookReady ? _jsx(Badge, { tone: "green", children: "Siap" }) : _jsx(Badge, { tone: "amber", children: "Secret internal belum diset" }), _jsxs("p", { className: "mt-1 text-[color:var(--ink-2)]", children: ["Pengiriman memakai bot WhatsApp in-dyno lewat ", _jsx("code", { children: "POST /api/send-otp" }), "."] })] }), _jsxs("div", { children: ["Harga modal: ", _jsxs(Badge, { tone: stats.costPricesConfigured === services.length ? 'green' : 'amber', children: [stats.costPricesConfigured, "/", services.length, " terisi"] }), _jsx("p", { className: "mt-1 text-[color:var(--ink-2)]", children: "Layanan tanpa harga modal tidak punya lantai margin, jadi diskon 60% bisa menjual di bawah biaya." })] })] }), _jsxs("p", { className: "mt-3 text-[13px] text-[color:var(--ink-2)]", children: ["Pendaftaran terakhir: ", accounts[0] ? `${accounts[0].name} (${shortDate(accounts[0].createdAt)})` : '—'] })] })] })] }));
}
