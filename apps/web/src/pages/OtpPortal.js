import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useState } from 'react';
import { SiteLayout } from '../components/site';
import { Badge, Field, Notice, Panel, Table, idr, shortDate, dateTime } from './admin/shared';
const ORDER_TONE = {
    VERIFIED: 'green', SENT: 'blue', PENDING: 'amber', EXPIRED: 'amber', FAILED: 'red',
};
const ORDER_LABEL = {
    VERIFIED: 'Terverifikasi', SENT: 'Terkirim', PENDING: 'Diproses', EXPIRED: 'Kedaluwarsa', FAILED: 'Gagal',
};
const LEDGER_LABEL = {
    BONUS: 'Bonus', TOPUP: 'Top-up', OTP_SENT: 'Kirim OTP', OTP_REFUND: 'Refund', ADJUSTMENT: 'Penyesuaian',
};
const TABS = [
    { id: 'overview', label: 'Ringkasan' },
    { id: 'send', label: 'Kirim OTP' },
    { id: 'orders', label: 'Order' },
    { id: 'topup', label: 'Top-up' },
    { id: 'ledger', label: 'Mutasi saldo' },
    { id: 'settings', label: 'Pengaturan' },
];
export function OtpPortal() {
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [message, setMessage] = useState({ text: '', tone: 'info' });
    const [tab, setTab] = useState('overview');
    const [sendForm, setSendForm] = useState({ serviceCode: 'wa-otp', phone: '', qty: 1, metadata: '' });
    const [topupAmount, setTopupAmount] = useState('50000');
    const [revealedKey, setRevealedKey] = useState('');
    const [settings, setSettings] = useState({ name: '', email: '', webhookUrl: '' });
    async function load() {
        setLoading(true);
        try {
            const body = await fetch('/api/otp/portal/dashboard', { credentials: 'include' }).then((r) => r.ok ? r.json() : null);
            setData(body);
            if (body?.account) {
                setSettings({ name: body.account.name || '', email: body.account.email || '', webhookUrl: body.account.webhookUrl || '' });
            }
        }
        catch {
            setMessage({ text: 'Gagal memuat data akun OTP.', tone: 'error' });
        }
        setLoading(false);
    }
    useEffect(() => { void load(); }, []);
    async function register(event) {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        try {
            const response = await fetch('/api/otp/portal/register', {
                method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name: form.get('name'), phone: form.get('phone'), email: form.get('email') || undefined }),
            });
            const body = await response.json();
            if (!response.ok)
                throw new Error(body.message || 'Pendaftaran gagal');
            if (body.apiKey) {
                setRevealedKey(body.apiKey);
                setMessage({ text: 'Akun OTP dibuat. Simpan API key di bawah — hanya ditampilkan sekali.', tone: 'success' });
            }
            else {
                setMessage({ text: 'Nomor ini sudah terdaftar sebagai akun OTP.', tone: 'info' });
            }
            await load();
        }
        catch (error) {
            setMessage({ text: error instanceof Error ? error.message : 'Pendaftaran gagal.', tone: 'error' });
        }
    }
    async function sendOtp(event) {
        event.preventDefault();
        if (!sendForm.phone.trim())
            return setMessage({ text: 'Masukkan nomor tujuan.', tone: 'error' });
        try {
            let metadata = undefined;
            if (sendForm.metadata.trim()) {
                try {
                    metadata = JSON.parse(sendForm.metadata);
                }
                catch {
                    return setMessage({ text: 'Metadata harus JSON yang valid.', tone: 'error' });
                }
            }
            const response = await fetch('/api/otp/portal/send-otp', {
                method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ serviceCode: sendForm.serviceCode, phone: sendForm.phone, qty: Number(sendForm.qty) || 1, metadata }),
            });
            const body = await response.json();
            if (!response.ok)
                throw new Error(body.message || 'Gagal mengirim OTP');
            setMessage({ text: `OTP terkirim ke ${body.order.phone}. Biaya ${idr(body.charged.total)}, sisa saldo ${idr(body.balance)}.`, tone: 'success' });
            setSendForm({ ...sendForm, phone: '', metadata: '' });
            await load();
        }
        catch (error) {
            setMessage({ text: error instanceof Error ? error.message : 'Gagal mengirim OTP.', tone: 'error' });
        }
    }
    async function createTopup(event) {
        event.preventDefault();
        const amount = Number(topupAmount);
        if (!amount || amount < 10_000)
            return setMessage({ text: 'Minimal top-up Rp10.000.', tone: 'error' });
        try {
            const response = await fetch('/api/otp/portal/topups', {
                method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ amount }),
            });
            const body = await response.json();
            if (!response.ok)
                throw new Error(body.message || 'Gagal membuat top-up');
            setMessage({ text: `Bayar ${idr(body.pay.amount)} (termasuk kode unik ${body.pay.uniqueCode}) lewat QRIS. Saldo masuk ${idr(body.topup.amount)} setelah dikonfirmasi.`, tone: 'success' });
            await load();
        }
        catch (error) {
            setMessage({ text: error instanceof Error ? error.message : 'Gagal membuat top-up.', tone: 'error' });
        }
    }
    async function cancelTopup(reference) {
        try {
            const response = await fetch(`/api/otp/portal/topups/${encodeURIComponent(reference)}/cancel`, { method: 'POST', credentials: 'include' });
            const body = await response.json();
            if (!response.ok)
                throw new Error(body.message || 'Gagal membatalkan top-up');
            setMessage({ text: 'Top-up dibatalkan.', tone: 'success' });
            await load();
        }
        catch (error) {
            setMessage({ text: error instanceof Error ? error.message : 'Gagal membatalkan top-up.', tone: 'error' });
        }
    }
    async function rotateKey() {
        try {
            const response = await fetch('/api/otp/portal/rotate-api-key', { method: 'POST', credentials: 'include' });
            const body = await response.json();
            if (!response.ok)
                throw new Error(body.message || 'Gagal memutar API key');
            setRevealedKey(body.apiKey);
            setMessage({ text: 'API key baru dibuat. Key lama langsung tidak berlaku.', tone: 'success' });
            await load();
        }
        catch (error) {
            setMessage({ text: error instanceof Error ? error.message : 'Gagal memutar API key.', tone: 'error' });
        }
    }
    async function saveSettings(event) {
        event.preventDefault();
        try {
            const response = await fetch('/api/otp/portal/settings', {
                method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(settings),
            });
            const body = await response.json();
            if (!response.ok)
                throw new Error(body.message || 'Gagal menyimpan pengaturan');
            setMessage({ text: 'Pengaturan tersimpan.', tone: 'success' });
            await load();
        }
        catch (error) {
            setMessage({ text: error instanceof Error ? error.message : 'Gagal menyimpan pengaturan.', tone: 'error' });
        }
    }
    if (loading) {
        return _jsx(SiteLayout, { children: _jsx("div", { className: "container-page py-8", children: _jsx("div", { className: "h-64 animate-pulse rounded-lg bg-[#e6e6e6]" }) }) });
    }
    if (!data?.account) {
        return (_jsx(SiteLayout, { children: _jsxs("div", { className: "container-page max-w-2xl py-10", children: [_jsx("div", { className: "eyebrow", children: "LxOTP" }), _jsx("h1", { className: "mt-1 text-2xl font-semibold", children: "Kirim OTP lewat WhatsApp" }), _jsx("p", { className: "mt-2 text-[15px] text-[color:var(--ink-2)]", children: "Daftar sekali, dapatkan API key, lalu kirim kode OTP dari server Anda. Saldo prabayar, harga per OTP turun mengikuti volume, dan kode tidak pernah disimpan dalam bentuk aslinya." }), message.text && _jsx("div", { className: "mt-4", children: _jsx(Notice, { text: message.text, tone: message.tone }) }), _jsxs("form", { onSubmit: register, className: "card mt-5 grid gap-3 p-5 sm:grid-cols-2", children: [_jsx(Field, { label: "Nama akun / usaha", children: _jsx("input", { className: "input", name: "name", minLength: 2, required: true }) }), _jsx(Field, { label: "Nomor WhatsApp", hint: "Format 08\u2026 atau 628\u2026", children: _jsx("input", { className: "input", name: "phone", placeholder: "081234567890", required: true }) }), _jsx(Field, { label: "Email (opsional)", children: _jsx("input", { className: "input", name: "email", type: "email" }) }), _jsx("div", { className: "flex items-end sm:col-span-2", children: _jsx("button", { type: "submit", className: "btn-primary", children: "Daftar akun OTP" }) })] }), _jsxs("p", { className: "mt-4 text-[13px] text-[color:var(--ink-2)]", children: ["Butuh detail teknis? ", _jsx("a", { href: "/docs/otp", className: "link", children: "Baca dokumentasi API LxOTP" }), "."] })] }) }));
    }
    const { account, services, orders, topups, ledger } = data;
    const pending = topups.filter((row) => row.status === 'PENDING');
    return (_jsx(SiteLayout, { children: _jsxs("div", { className: "container-page py-8", children: [_jsxs("div", { className: "flex flex-wrap items-start justify-between gap-4", children: [_jsxs("div", { children: [_jsx("div", { className: "eyebrow", children: "LxOTP" }), _jsx("h1", { className: "text-2xl font-semibold", children: account.name }), _jsxs("div", { className: "mt-1 text-[13px] text-[color:var(--ink-2)]", children: [_jsx("span", { className: "font-mono", children: account.accountId }), " \u00B7 ", account.phone, " \u00B7 ", account.status === 'active' ? 'Aktif' : 'Dinonaktifkan', account.discountPercent > 0 && ` · diskon ${account.discountPercent}%`] })] }), _jsxs("div", { className: "flex gap-2", children: [_jsx("a", { href: "/docs/otp", className: "btn-outline", children: "Dokumentasi" }), _jsx("button", { type: "button", onClick: () => void rotateKey(), className: "btn-ghost", children: "Putar API key" })] })] }), message.text && _jsx("div", { className: "mt-4", children: _jsx(Notice, { text: message.text, tone: message.tone }) }), revealedKey && (_jsxs("div", { className: "mt-4 rounded border border-[#c6e9c3] bg-[#dff6dd] p-4", children: [_jsx("div", { className: "text-[13px] font-semibold text-[#0f5d0f]", children: "API key Anda \u2014 simpan sekarang, hanya tampil sekali" }), _jsx("code", { className: "mt-2 block break-all rounded bg-white/70 px-3 py-2 font-mono text-[13px]", children: revealedKey }), _jsx("button", { type: "button", className: "btn-outline mt-2 text-[12px]", onClick: () => setRevealedKey(''), children: "Sudah saya simpan" })] })), _jsxs("div", { className: "mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4", children: [_jsxs("div", { className: "card p-4", children: [_jsx("div", { className: "text-[13px] text-[color:var(--ink-2)]", children: "Saldo" }), _jsx("div", { className: "mt-1.5 text-2xl font-semibold tabular-nums", children: idr(account.balance) }), _jsxs("div", { className: "mt-0.5 text-xs text-[color:var(--ink-3)]", children: ["\u00B1 ", Math.floor(account.balance / Math.max(1, services[0]?.price || 1)).toLocaleString('id-ID'), " OTP tersisa"] })] }), _jsxs("div", { className: "card p-4", children: [_jsx("div", { className: "text-[13px] text-[color:var(--ink-2)]", children: "OTP terkirim" }), _jsx("div", { className: "mt-1.5 text-2xl font-semibold tabular-nums", children: account.totalSent.toLocaleString('id-ID') }), _jsxs("div", { className: "mt-0.5 text-xs text-[color:var(--ink-3)]", children: ["sejak ", shortDate(account.createdAt)] })] }), _jsxs("div", { className: "card p-4", children: [_jsx("div", { className: "text-[13px] text-[color:var(--ink-2)]", children: "Diskon akun" }), _jsxs("div", { className: "mt-1.5 text-2xl font-semibold tabular-nums", children: [account.discountPercent, "%"] }), _jsx("div", { className: "mt-0.5 text-xs text-[color:var(--ink-3)]", children: "berlaku di atas harga tier" })] }), _jsxs("div", { className: "card p-4", children: [_jsx("div", { className: "text-[13px] text-[color:var(--ink-2)]", children: "Top-up menunggu" }), _jsx("div", { className: "mt-1.5 text-2xl font-semibold tabular-nums", children: pending.length }), _jsx("div", { className: "mt-0.5 text-xs text-[color:var(--ink-3)]", children: pending.length ? 'selesaikan pembayaran QRIS' : 'tidak ada tagihan aktif' })] })] }), _jsx("nav", { className: "mt-5 mb-4 flex gap-2 overflow-x-auto pb-2", children: TABS.map((item) => (_jsx("button", { type: "button", onClick: () => setTab(item.id), className: `rounded border border-[color:var(--line)] px-3 py-1.5 text-sm transition-colors ${tab === item.id ? 'bg-black/[0.05] font-semibold' : 'hover:bg-black/[0.03]'}`, children: item.label }, item.id))) }), tab === 'overview' && (_jsxs("div", { className: "grid gap-4", children: [_jsx(Panel, { title: "Harga layanan", children: _jsxs(Table, { head: ['Layanan', 'Kode', 'Harga Anda', 'Mulai dari', 'Tier volume'], children: [services.map((service) => (_jsxs("tr", { children: [_jsxs("td", { children: [_jsx("div", { className: "font-medium", children: service.name }), service.description && _jsx("div", { className: "text-xs text-[color:var(--ink-2)]", children: service.description })] }), _jsx("td", { children: _jsx("code", { className: "font-mono text-xs", children: service.code }) }), _jsx("td", { className: "font-semibold tabular-nums", children: idr(service.price) }), _jsx("td", { className: "tabular-nums", children: idr(service.priceFrom) }), _jsx("td", { className: "text-xs text-[color:var(--ink-2)]", children: service.tiers.map((tier) => `${tier.minQty.toLocaleString('id-ID')}+: ${idr(tier.priceAfterDiscount)}`).join(' · ') || '—' })] }, service.code))), services.length === 0 && _jsx("tr", { children: _jsx("td", { colSpan: 5, className: "text-center text-[color:var(--ink-3)]", children: "Belum ada layanan aktif." }) })] }) }), _jsx(Panel, { title: "Cara pakai", children: _jsxs("ol", { className: "list-decimal space-y-1.5 pl-5 text-[13px]", children: [_jsxs("li", { children: ["Isi saldo lewat menu ", _jsx("b", { children: "Top-up" }), " \u2014 bayar QRIS sebesar nominal + kode unik."] }), _jsxs("li", { children: ["Kirim OTP dari menu ", _jsx("b", { children: "Kirim OTP" }), ", atau dari server Anda lewat ", _jsx("code", { children: "POST /api/otp/v1/send-otp" }), " dengan header ", _jsx("code", { children: "Authorization: Bearer otpk_live_\u2026" }), "."] }), _jsxs("li", { children: ["Simpan ", _jsx("code", { children: "reference" }), " dari respons, lalu verifikasi kode pengguna lewat ", _jsxs("code", { children: ["POST /api/otp/v1/orders/", '{reference}', "/verify"] }), "."] }), _jsx("li", { children: "Kode tidak pernah dikembalikan oleh API dan tidak tersimpan dalam bentuk asli \u2014 hanya hash SHA-256." })] }) })] })), tab === 'send' && (_jsxs(Panel, { title: "Kirim OTP", children: [_jsxs("form", { onSubmit: sendOtp, className: "grid gap-3 sm:grid-cols-2", children: [_jsx(Field, { label: "Layanan", children: _jsx("select", { className: "input", value: sendForm.serviceCode, onChange: (e) => setSendForm({ ...sendForm, serviceCode: e.target.value }), children: services.map((service) => _jsxs("option", { value: service.code, children: [service.name, " \u2014 ", idr(service.price)] }, service.code)) }) }), _jsx(Field, { label: "Nomor tujuan", hint: "08\u2026, 8\u2026, atau 62\u2026", children: _jsx("input", { className: "input", value: sendForm.phone, onChange: (e) => setSendForm({ ...sendForm, phone: e.target.value }), placeholder: "081234567890", required: true }) }), _jsx(Field, { label: "Jumlah", hint: "Setiap OTP dipotong dari saldo", children: _jsx("input", { className: "input", type: "number", min: 1, max: 1000, value: sendForm.qty, onChange: (e) => setSendForm({ ...sendForm, qty: Number(e.target.value) || 1 }) }) }), _jsx(Field, { label: "Metadata JSON (opsional)", hint: "Dikembalikan apa adanya di order", children: _jsx("input", { className: "input font-mono text-xs", value: sendForm.metadata, onChange: (e) => setSendForm({ ...sendForm, metadata: e.target.value }), placeholder: `{"orderId":"INV-0042"}` }) }), _jsx("div", { className: "flex items-end sm:col-span-2", children: _jsx("button", { type: "submit", className: "btn-primary", children: "Kirim OTP" }) })] }), _jsx("p", { className: "mt-3 text-[13px] text-[color:var(--ink-2)]", children: "Saldo dipotong saat OTP dibuat. Bila pengiriman gagal, saldo dikembalikan penuh dan order ditutup sebagai gagal." })] })), tab === 'orders' && (_jsx(Panel, { title: "Order OTP", children: _jsxs(Table, { head: ['Referensi', 'Layanan', 'Nomor', 'Status', 'Biaya', 'Dikirim', 'Dibuat'], children: [orders.map((order) => (_jsxs("tr", { children: [_jsx("td", { children: _jsx("code", { className: "block truncate font-mono text-xs", children: order.reference }) }), _jsx("td", { className: "text-xs", children: order.serviceCode }), _jsx("td", { className: "font-mono text-xs", children: order.phone }), _jsx("td", { children: _jsx(Badge, { tone: ORDER_TONE[order.status] || 'grey', children: ORDER_LABEL[order.status] || order.status }) }), _jsx("td", { className: "tabular-nums", children: idr(order.price) }), _jsx("td", { className: "text-xs", children: dateTime(order.sentAt) }), _jsx("td", { className: "text-xs", children: shortDate(order.createdAt) })] }, order.reference))), orders.length === 0 && _jsx("tr", { children: _jsx("td", { colSpan: 7, className: "text-center text-[color:var(--ink-3)]", children: "Belum ada order." }) })] }) })), tab === 'topup' && (_jsxs("div", { className: "grid gap-4", children: [_jsxs(Panel, { title: "Isi saldo", children: [_jsxs("form", { onSubmit: createTopup, className: "grid gap-3 sm:grid-cols-2", children: [_jsx(Field, { label: "Nominal top-up (Rp)", hint: "Minimal Rp10.000, maksimal Rp20.000.000", children: _jsx("input", { className: "input", type: "number", min: 10_000, max: 20_000_000, step: 1000, value: topupAmount, onChange: (e) => setTopupAmount(e.target.value), required: true }) }), _jsx("div", { className: "flex items-end", children: _jsx("button", { type: "submit", className: "btn-primary", children: "Buat QRIS" }) })] }), _jsx("p", { className: "mt-3 text-[13px] text-[color:var(--ink-2)]", children: "Nominal yang dibayar = jumlah top-up + kode unik (1\u2013999). Kode unik bukan biaya: saldo yang masuk tetap sebesar nominal top-up." })] }), _jsx(Panel, { title: "Riwayat top-up", children: _jsxs(Table, { head: ['Referensi', 'Nominal', 'Dibayar', 'Kode unik', 'Status', 'Kedaluwarsa', 'Aksi'], children: [topups.map((topup) => (_jsxs("tr", { children: [_jsx("td", { children: _jsx("code", { className: "block truncate font-mono text-xs", children: topup.reference }) }), _jsx("td", { className: "tabular-nums", children: idr(topup.amount) }), _jsx("td", { className: "tabular-nums", children: idr(topup.totalAmount) }), _jsx("td", { className: "font-mono text-xs", children: topup.uniqueCode }), _jsx("td", { children: _jsx(Badge, { tone: topup.status === 'PAID' ? 'green' : topup.status === 'PENDING' ? 'blue' : 'red', children: topup.status === 'PAID' ? 'Lunas' : topup.status === 'PENDING' ? 'Menunggu' : 'Dibatalkan' }) }), _jsx("td", { className: "text-xs", children: dateTime(topup.expiresAt) }), _jsx("td", { children: topup.status === 'PENDING' && (_jsx("button", { type: "button", className: "btn-outline px-2 py-1 text-[11px]", onClick: () => void cancelTopup(topup.reference), children: "Batal" })) })] }, topup.reference))), topups.length === 0 && _jsx("tr", { children: _jsx("td", { colSpan: 7, className: "text-center text-[color:var(--ink-3)]", children: "Belum ada top-up." }) })] }) }), pending.length > 0 && (_jsx(Panel, { title: "QRIS aktif", children: pending.map((topup) => (_jsxs("div", { className: "mb-4 last:mb-0", children: [_jsxs("div", { className: "text-[13px]", children: ["Bayar ", _jsx("b", { children: idr(topup.totalAmount) }), " untuk top-up ", idr(topup.amount), " \u00B7 kode unik ", _jsx("b", { className: "font-mono", children: topup.uniqueCode }), " \u00B7 berlaku sampai ", dateTime(topup.expiresAt)] }), topup.qrisPayload && (_jsx("textarea", { readOnly: true, value: topup.qrisPayload, className: "input mt-2 min-h-24 font-mono text-[11px]", onFocus: (e) => e.currentTarget.select() }))] }, topup.reference))) }))] })), tab === 'ledger' && (_jsx(Panel, { title: "Mutasi saldo", children: _jsxs(Table, { head: ['Waktu', 'Jenis', 'Arah', 'Nominal', 'Saldo setelah', 'Referensi'], children: [ledger.map((entry, index) => (_jsxs("tr", { children: [_jsx("td", { className: "text-xs", children: dateTime(entry.createdAt) }), _jsx("td", { children: LEDGER_LABEL[entry.type] || entry.type }), _jsx("td", { className: "text-xs", children: entry.direction === 'credit' ? 'Masuk' : 'Keluar' }), _jsxs("td", { className: `tabular-nums ${entry.direction === 'credit' ? 'text-[#0f7b0f]' : 'text-[#a4262c]'}`, children: [entry.direction === 'credit' ? '+' : '−', idr(entry.amount)] }), _jsx("td", { className: "tabular-nums", children: idr(entry.balanceAfter) }), _jsx("td", { children: _jsx("code", { className: "block truncate font-mono text-xs", children: entry.reference || '—' }) })] }, `${entry.reference || entry.type}-${index}`))), ledger.length === 0 && _jsx("tr", { children: _jsx("td", { colSpan: 6, className: "text-center text-[color:var(--ink-3)]", children: "Belum ada mutasi." }) })] }) })), tab === 'settings' && (_jsxs(Panel, { title: "Pengaturan akun", children: [_jsxs("form", { onSubmit: saveSettings, className: "grid gap-3 sm:grid-cols-2", children: [_jsx(Field, { label: "Nama akun", children: _jsx("input", { className: "input", value: settings.name, onChange: (e) => setSettings({ ...settings, name: e.target.value }), minLength: 2, required: true }) }), _jsx(Field, { label: "Email", children: _jsx("input", { className: "input", type: "email", value: settings.email, onChange: (e) => setSettings({ ...settings, email: e.target.value }) }) }), _jsx(Field, { label: "URL webhook", hint: "Kami kirim otp.sent dan topup.paid ke URL ini, ditandatangani X-Otp-Signature", children: _jsx("input", { className: "input", value: settings.webhookUrl, onChange: (e) => setSettings({ ...settings, webhookUrl: e.target.value }), placeholder: "https://app-anda.com/webhook/otp" }) }), _jsx("div", { className: "flex items-end sm:col-span-2", children: _jsx("button", { type: "submit", className: "btn-primary", children: "Simpan" }) })] }), _jsxs("div", { className: "mt-4 border-t border-[color:var(--line)] pt-3 text-[13px] text-[color:var(--ink-2)]", children: ["API key aktif berakhiran ", _jsxs("code", { className: "font-mono", children: ["\u2026", account.apiKeyLast4 || '????'] }), " \u00B7 webhook ", account.webhookConfigured ? 'sudah punya secret' : 'belum punya secret', account.testMode && ' · mode uji aktif'] })] }))] }) }));
}
