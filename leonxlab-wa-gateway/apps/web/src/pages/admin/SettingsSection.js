import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useEffect, useState } from 'react';
import { Badge, Field, Notice, PageHeader, Panel, adminFetch, dateTime } from './shared';
export function PaymentsSection() {
    const [info, setInfo] = useState(null);
    const [form, setForm] = useState({ merchantId: '', browserId: '', bearerToken: '', refreshCookie: '', amountScale: '100' });
    const [message, setMessage] = useState({ text: '', tone: 'info' });
    useEffect(() => { void adminFetch('/api/admin/payment-integration').then(setInfo).catch(() => undefined); }, []);
    async function save(event) {
        event.preventDefault();
        try {
            await adminFetch('/api/admin/payment-integration', { method: 'PUT', json: { ...form, amountScale: Number(form.amountScale || 100) } });
            setForm((f) => ({ ...f, bearerToken: '', refreshCookie: '' }));
            setMessage({ text: 'Tersimpan. Poller GoPay mengecek setiap 15 detik.', tone: 'success' });
        }
        catch (error) {
            setMessage({ text: error instanceof Error ? error.message : 'Gagal', tone: 'error' });
        }
    }
    const p = info?.pakasir;
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: "Pembayaran", description: "Pakasir sebagai gateway utama, GoPay QRIS sebagai cadangan." }), _jsxs("div", { className: "grid gap-4 xl:grid-cols-2", children: [_jsxs(Panel, { title: "Pakasir (utama)", children: [p ? (_jsxs("dl", { className: "grid grid-cols-[140px_1fr] gap-y-2.5 text-[13px]", children: [_jsx("dt", { className: "text-[color:var(--ink-2)]", children: "Status" }), _jsx("dd", { children: p.configured ? _jsxs(Badge, { tone: "green", children: ["Aktif \u00B7 ", p.slug] }) : _jsx(Badge, { tone: "amber", children: "Belum dikonfigurasi" }) }), _jsx("dt", { className: "text-[color:var(--ink-2)]", children: "Webhook secret" }), _jsx("dd", { children: p.webhookSecretConfigured ? 'Terpasang' : 'Belum diisi' }), _jsx("dt", { className: "text-[color:var(--ink-2)]", children: "Webhook URL" }), _jsx("dd", { children: _jsx("code", { className: "select-all break-all rounded bg-[#f3f3f3] px-1.5 py-0.5 text-xs", children: p.webhookUrl }) })] })) : _jsx("p", { className: "text-[13px] text-[color:var(--ink-2)]", children: "Memuat\u2026" }), _jsx("p", { className: "mt-4 text-xs text-[color:var(--ink-2)]", children: "Kunci Pakasir diatur lewat Config Vars Heroku (PAKASIR_SLUG, PAKASIR_API_KEY, PAKASIR_WEBHOOK_SECRET)." })] }), _jsx(Panel, { title: `GoPay QRIS (cadangan)${info?.status ? ` · ${info.status}` : ''}`, children: _jsxs("form", { onSubmit: (e) => void save(e), className: "grid gap-3 sm:grid-cols-2", children: [_jsx(Field, { label: "Merchant ID", children: _jsx("input", { className: "input", value: form.merchantId, onChange: (e) => setForm({ ...form, merchantId: e.target.value }) }) }), _jsx(Field, { label: "Browser ID", children: _jsx("input", { className: "input", value: form.browserId, onChange: (e) => setForm({ ...form, browserId: e.target.value }) }) }), _jsx("div", { className: "sm:col-span-2", children: _jsx(Field, { label: "Bearer token baru", children: _jsx("textarea", { className: "input min-h-20 font-mono text-xs", value: form.bearerToken, onChange: (e) => setForm({ ...form, bearerToken: e.target.value }) }) }) }), _jsx("div", { className: "sm:col-span-2", children: _jsx(Field, { label: "refresh_token baru", hint: "Tanpa awalan Cookie:.", children: _jsx("textarea", { className: "input min-h-20 font-mono text-xs", value: form.refreshCookie, onChange: (e) => setForm({ ...form, refreshCookie: e.target.value }) }) }) }), _jsx(Field, { label: "Amount scale", children: _jsx("input", { className: "input", inputMode: "numeric", value: form.amountScale, onChange: (e) => setForm({ ...form, amountScale: e.target.value }) }) }), _jsx("div", { className: "flex items-end", children: _jsx("button", { type: "submit", className: "btn-primary", children: "Simpan" }) }), _jsx("div", { className: "sm:col-span-2", children: _jsx(Notice, { text: message.text, tone: message.tone }) }), _jsx("p", { className: "text-xs text-[color:var(--ink-2)] sm:col-span-2", children: "Token hanya disimpan di server. Jangan menempelkan token aktif di chat atau repository." })] }) })] })] }));
}
export function SystemSection() {
    const [system, setSystem] = useState(null);
    const [bot, setBot] = useState(null);
    const [message, setMessage] = useState('');
    useEffect(() => {
        void adminFetch('/api/admin/system').then(setSystem).catch(() => undefined);
        void fetch('/bot/status')
            .then(async (response) => {
            const body = await response.json().catch(() => ({}));
            if (!response.ok)
                return { ...body, message: 'WhatsApp sedang tidak tersedia.' };
            return body;
        })
            .then(setBot)
            .catch(() => setBot({ message: 'WhatsApp sedang tidak tersedia.' }));
    }, []);
    async function keepAlive() {
        try {
            const result = await adminFetch('/api/admin/keepalive', { method: 'POST' });
            setMessage(result.database ? 'Database merespons. Supabase tetap aktif.' : 'Database tidak merespons.');
        }
        catch (error) {
            setMessage(error instanceof Error ? error.message : 'Gagal');
        }
    }
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: "Sistem", description: "WhatsApp bot, database, dan pemeliharaan." }), _jsxs("div", { className: "grid gap-4 xl:grid-cols-2", children: [_jsx(Panel, { title: "WhatsApp bot", actions: _jsx("a", { href: "/whatsapp-setup", className: "btn-outline", children: "Hubungkan / scan QR" }), children: _jsxs("div", { className: "text-[13px]", children: [bot?.ready ? _jsx(Badge, { tone: "green", children: "Terhubung" }) : bot?.message ? _jsxs(_Fragment, { children: [_jsx(Badge, { tone: "red", children: "Tidak tersedia" }), _jsx("p", { className: "mt-2 text-[color:var(--ink-2)]", children: bot.message })] }) : _jsx(Badge, { tone: "amber", children: bot?.pairing ? 'Menunggu scan QR' : 'Menyambung ulang' }), _jsxs("p", { className: "mt-3 text-[color:var(--ink-2)]", children: ["Bot mengirim OTP, notifikasi lisensi, dan meneruskan gambar/video dari pelanggan ke nomor owner dengan ID tiket. Balas dengan ", _jsx("code", { children: "#ID pesan" }), "."] })] }) }), _jsxs(Panel, { title: "Infrastruktur", actions: _jsx("button", { className: "btn-outline", onClick: () => void keepAlive(), children: "Ping database" }), children: [system ? (_jsxs("dl", { className: "grid grid-cols-[140px_1fr] gap-y-2.5 text-[13px]", children: [_jsx("dt", { className: "text-[color:var(--ink-2)]", children: "Database" }), _jsx("dd", { children: system.database }), _jsx("dt", { className: "text-[color:var(--ink-2)]", children: "Storage" }), _jsx("dd", { children: system.storage }), _jsx("dt", { className: "text-[color:var(--ink-2)]", children: "Realtime" }), _jsx("dd", { children: system.realtime }), _jsx("dt", { className: "text-[color:var(--ink-2)]", children: "Keep-alive terakhir" }), _jsx("dd", { children: system.keepAlive?.at ? `${dateTime(system.keepAlive.at)} · ${system.keepAlive.database ? 'OK' : 'gagal'}` : 'belum berjalan' })] })) : _jsx("p", { className: "text-[13px] text-[color:var(--ink-2)]", children: "Memuat\u2026" }), message && _jsx("div", { className: "mt-3", children: _jsx(Notice, { text: message }) })] })] })] }));
}
