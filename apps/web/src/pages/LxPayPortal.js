import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useEffect, useState } from 'react';
import { PageHeader, Panel, Field, Notice, Badge, Table, idr, shortDate } from './admin/shared';
export function LxPayPortal() {
    const [merchant, setMerchant] = useState(null);
    const [loading, setLoading] = useState(true);
    const [message, setMessage] = useState({ text: '', tone: 'info' });
    const [tab, setTab] = useState('overview');
    const [txs, setTxs] = useState([]);
    const [wds, setWds] = useState([]);
    const [payForm, setPayForm] = useState({ amount: '', reference: '' });
    const [wdForm, setWdForm] = useState({ amount: '', bankCode: '', accountIdentifier: '', accountName: '' });
    async function load() {
        setLoading(true);
        try {
            const me = await fetch('/api/lxpay/portal/me', { credentials: 'include' }).then((r) => r.ok ? r.json() : null);
            setMerchant(me?.merchant ?? null);
            if (me?.merchant) {
                const data = await fetch('/api/lxpay/portal/transactions', { credentials: 'include' }).then((r) => r.ok ? r.json() : null);
                setTxs((data?.transactions || []).map((t) => ({
                    reference: t.reference, status: t.status, amount: t.amount, amountWithCode: t.amountWithCode,
                    feeAmount: t.feeAmount, netAmount: t.netAmount, channel: t.channel, createdAt: t.createdAt, expiresAt: t.expiresAt,
                })));
                setWds((data?.withdrawals || []).map((w) => ({
                    reference: w.reference, status: w.status, amount: w.amount, feeAmount: w.feeAmount,
                    netAmount: w.netAmount, bankCode: w.bankCode, accountIdentifier: w.accountIdentifier, createdAt: w.createdAt,
                })));
            }
        }
        catch { /* keep message empty */ }
        setLoading(false);
    }
    useEffect(() => { void load(); }, []);
    async function createTransaction(event) {
        event.preventDefault();
        if (!merchant)
            return;
        const amount = Number(payForm.amount);
        if (!amount || amount < 500)
            return setMessage({ text: 'Masukkan nominal minimal Rp500.', tone: 'error' });
        try {
            const res = await fetch('/api/lxpay/portal/transactions', {
                method: 'POST', credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ amount, reference: payForm.reference || undefined }),
            });
            const body = await res.json();
            if (!res.ok)
                throw new Error(body.message || 'Gagal membuat transaksi');
            setMessage({ text: `Transaksi dibuat. Bayar ${idr(body.pay.amountWithCode)} via QRIS.`, tone: 'success' });
            setPayForm({ amount: '', reference: '' });
            void load();
        }
        catch (error) {
            setMessage({ text: error instanceof Error ? error.message : 'Gagal membuat transaksi.', tone: 'error' });
        }
    }
    async function requestWithdrawal(event) {
        event.preventDefault();
        if (!merchant)
            return;
        const amount = Number(wdForm.amount);
        if (!amount || amount < 10_000)
            return setMessage({ text: 'Minimal penarikan Rp10.000.', tone: 'error' });
        try {
            const res = await fetch('/api/lxpay/portal/withdrawals', {
                method: 'POST', credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ amount, bankCode: wdForm.bankCode, accountIdentifier: wdForm.accountIdentifier, accountName: wdForm.accountName || undefined }),
            });
            const body = await res.json();
            if (!res.ok)
                throw new Error(body.message || 'Gagal menarik dana');
            setMessage({ text: `Penarikan ${idr(body.withdrawal.netAmount)} diajukan (referensi ${body.withdrawal.reference}).`, tone: 'success' });
            setWdForm({ amount: '', bankCode: '', accountIdentifier: '', accountName: '' });
            void load();
        }
        catch (error) {
            setMessage({ text: error instanceof Error ? error.message : 'Gagal menarik dana.', tone: 'error' });
        }
    }
    async function saveSettings() {
        if (!merchant)
            return;
        try {
            const res = await fetch('/api/lxpay/portal/settings', {
                method: 'POST', credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    feeMode: merchant.feeMode,
                    feePercent: Number(merchant.feePercent) || 0,
                    qrisPayload: merchant.qrisPayload || undefined,
                    apiWebhookUrl: merchant.apiWebhookUrl || undefined,
                }),
            });
            const body = await res.json();
            if (!res.ok)
                throw new Error(body.message || 'Gagal menyimpan pengaturan');
            setMessage({ text: 'Pengaturan merchant tersimpan.', tone: 'success' });
            void load();
        }
        catch (error) {
            setMessage({ text: error instanceof Error ? error.message : 'Gagal menyimpan pengaturan.', tone: 'error' });
        }
    }
    async function cancelWithdrawal(reference) {
        try {
            const res = await fetch(`/api/lxpay/portal/withdrawals/${encodeURIComponent(reference)}/cancel`, { method: 'POST', credentials: 'include' });
            const body = await res.json();
            if (!res.ok)
                throw new Error(body.message || 'Gagal membatalkan');
            setMessage({ text: 'Penarikan dibatalkan, saldo dikembalikan.', tone: 'success' });
            void load();
        }
        catch (error) {
            setMessage({ text: error instanceof Error ? error.message : 'Gagal membatalkan penarikan.', tone: 'error' });
        }
    }
    if (loading)
        return _jsx(PageHeader, { title: "LxPay Merchant", description: "Memuat\u2026" });
    if (!merchant) {
        return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: "LxPay Merchant", description: "Daftar sebagai merchant untuk menerima pembayaran lewat LxPay." }), message.text && _jsx(Notice, { text: message.text, tone: message.tone }), _jsx(Panel, { title: "Daftar sebagai merchant", children: _jsxs("form", { onSubmit: (e) => {
                            e.preventDefault();
                            const form = new FormData(e.currentTarget);
                            void fetch('/api/lxpay/portal/register', {
                                method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ name: form.get('name'), businessName: form.get('businessName') || undefined, waNumber: form.get('waNumber'), feeMode: form.get('feeMode') }),
                            }).then(async (r) => {
                                const body = await r.json();
                                if (!r.ok)
                                    throw new Error(body.message || 'Pendaftaran gagal');
                                setMessage({ text: body.apiKey ? `Daftar berhasil. API key (tampilkan sekali): ${body.apiKey}` : 'Sudah terdaftar.', tone: 'success' });
                                void load();
                            }).catch((error) => setMessage({ text: error instanceof Error ? error.message : 'Pendaftaran gagal.', tone: 'error' }));
                        }, className: "grid gap-3 sm:grid-cols-2", children: [_jsx(Field, { label: "Nama toko / merchant", children: _jsx("input", { className: "input", name: "name", required: true }) }), _jsx(Field, { label: "Nama usaha (opsional)", children: _jsx("input", { className: "input", name: "businessName" }) }), _jsx(Field, { label: "Nomor WhatsApp (628\u2026)", children: _jsx("input", { className: "input", name: "waNumber", required: true }) }), _jsx(Field, { label: "Siapa yang membayar pajak 1%", children: _jsxs("select", { className: "input", name: "feeMode", children: [_jsx("option", { value: "customer", children: "Pelanggan (nominal ditambah)" }), _jsx("option", { value: "platform", children: "Platform (dikurangi dari saldo)" })] }) }), _jsx("div", { className: "sm:col-span-2 flex items-end gap-2", children: _jsx("button", { type: "submit", className: "btn-primary", children: "Daftar" }) })] }) })] }));
    }
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: "LxPay Merchant", description: `Selamat datang, ${merchant.name}. Kelola pembayaran dan penarikan Anda.`, actions: merchant.apiKeyLast4 ? _jsxs("span", { className: "text-xs text-[color:var(--ink-3)]", children: ["API key: \u2026", merchant.apiKeyLast4] }) : undefined }), message.text && _jsx(Notice, { text: message.text, tone: message.tone }), _jsxs("div", { className: "grid gap-4 xl:grid-cols-4 mb-4", children: [_jsxs(Panel, { flush: true, children: [_jsx("div", { className: "text-[13px] text-[color:var(--ink-2)]", children: "Saldo Anda" }), _jsx("div", { className: "mt-1 text-2xl font-semibold tabular-nums", children: idr(merchant.balance) })] }), _jsxs(Panel, { flush: true, children: [_jsx("div", { className: "text-[13px] text-[color:var(--ink-2)]", children: "Status" }), _jsx("div", { className: "mt-1", children: merchant.status === 'active' ? _jsx(Badge, { tone: "green", children: "Aktif" }) : _jsx(Badge, { tone: "red", children: "Nonaktif" }) })] }), _jsxs(Panel, { flush: true, children: [_jsx("div", { className: "text-[13px] text-[color:var(--ink-2)]", children: "Mode biaya" }), _jsx("div", { className: "mt-1", children: merchant.feeMode === 'customer' ? 'Pelanggan membayar pajak' : 'Platform memikik pajak' })] }), _jsxs(Panel, { flush: true, children: [_jsx("div", { className: "text-[13px] text-[color:var(--ink-2)]", children: "QRIS" }), _jsx("div", { className: "mt-1", children: merchant.qrisConfigured ? _jsx(Badge, { tone: "green", children: "Tersedia" }) : _jsx(Badge, { tone: "red", children: "Belum diisi" }) })] })] }), _jsx("nav", { className: "flex gap-2 overflow-x-auto pb-2 mb-4", children: [
                    { id: 'overview', label: 'Ringkasan' },
                    { id: 'pay', label: 'Buat Pembayaran' },
                    { id: 'transactions', label: 'Transaksi' },
                    { id: 'withdraw', label: 'Penarikan' },
                    { id: 'settings', label: 'Pengaturan' },
                ].map((item) => (_jsx("button", { type: "button", onClick: () => setTab(item.id), className: `px-3 py-1.5 text-sm rounded border border-[color:var(--line)] transition-colors ${tab === item.id ? 'bg-black/[0.05] font-semibold' : 'hover:bg-black/[0.03]'}`, children: item.label }, item.id))) }), tab === 'overview' && (_jsx(Panel, { title: "Ringkasan", children: _jsx("p", { className: "text-[13px] text-[color:var(--ink-2)]", children: "Gunakan LxPay untuk menerima pembayaran pelanggan lewat QRIS statis. Setiap transaksi dikenai pajak 1% (bebas sesuai aturan toko) dan menambahkan kode unik ke nominal pembeli sehingga satu rekening bisa melayani banyak merchant." }) })), tab === 'pay' && (_jsxs(Panel, { title: "Buat Transaksi Pembayaran", children: [_jsx("p", { className: "text-[13px] text-[color:var(--ink-2)]", children: "Buat transaksi PENDING untuk pelanggan. Nominal yang dibeli dibulatkan sesuai aturan pajak dan mendapat kode unik yang dicantumkan pada QRIS pembayaran." }), _jsxs("form", { onSubmit: createTransaction, className: "mt-4 grid gap-3 sm:grid-cols-2", children: [_jsx(Field, { label: "Nominal (Rp)", children: _jsx("input", { className: "input", type: "number", min: "500", value: payForm.amount, onChange: (e) => setPayForm({ ...payForm, amount: e.target.value }), required: true }) }), _jsx(Field, { label: "Referensi merchant (opsional)", children: _jsx("input", { className: "input", value: payForm.reference, onChange: (e) => setPayForm({ ...payForm, reference: e.target.value }) }) }), _jsx("div", { className: "sm:col-span-2 flex items-end gap-2", children: _jsx("button", { type: "submit", className: "btn-primary", children: "Buat Transaksi" }) })] })] })), tab === 'transactions' && (_jsx(Panel, { title: "Transaksi", children: _jsxs(Table, { head: ['Referensi', 'Status', 'Nominal', 'Kode unik', 'Biaya', 'Terima', 'Dibuat'], children: [txs.map((t) => (_jsxs("tr", { children: [_jsx("td", { children: _jsx("code", { className: "font-mono text-xs truncate block", children: t.reference }) }), _jsx("td", { children: t.status === 'PAID' ? _jsx(Badge, { tone: "green", children: "Lunas" }) : _jsx(Badge, { tone: "blue", children: "Menunggu" }) }), _jsx("td", { children: idr(t.amount) }), _jsx("td", { className: "font-mono text-xs", children: String(t.amountWithCode).slice(-4) }), _jsx("td", { children: idr(t.feeAmount) }), _jsx("td", { children: idr(t.netAmount) }), _jsx("td", { children: shortDate(t.createdAt) })] }, t.reference))), txs.length === 0 && _jsx("tr", { children: _jsx("td", { colSpan: 7, className: "text-center text-[color:var(--ink-3)]", children: "Belum ada transaksi." }) })] }) })), tab === 'withdraw' && (_jsxs(_Fragment, { children: [_jsxs(Panel, { title: "Ajukan Penarikan", children: [_jsx("p", { className: "text-[13px] text-[color:var(--ink-2)]", children: "Biaya penarikan Rp1.000 ditambah pajak 1% dikurangi dari saldo. Saldo sudah dikurangi saat ajukan; admin menyelesaikan transfer." }), _jsxs("form", { onSubmit: requestWithdrawal, className: "mt-4 grid gap-3 sm:grid-cols-2", children: [_jsx(Field, { label: "Jumlah (Rp)", children: _jsx("input", { className: "input", type: "number", min: "10000", value: wdForm.amount, onChange: (e) => setWdForm({ ...wdForm, amount: e.target.value }), required: true }) }), _jsx(Field, { label: "Kode bank (mis. BCA)", children: _jsx("input", { className: "input", value: wdForm.bankCode, onChange: (e) => setWdForm({ ...wdForm, bankCode: e.target.value }), required: true }) }), _jsx(Field, { label: "No. rekening", children: _jsx("input", { className: "input", value: wdForm.accountIdentifier, onChange: (e) => setWdForm({ ...wdForm, accountIdentifier: e.target.value }), required: true }) }), _jsx(Field, { label: "Nama rekening (opsional)", children: _jsx("input", { className: "input", value: wdForm.accountName, onChange: (e) => setWdForm({ ...wdForm, accountName: e.target.value }) }) }), _jsx("div", { className: "sm:col-span-2 flex items-end gap-2", children: _jsx("button", { type: "submit", className: "btn-primary", children: "Ajukan Penarikan" }) })] })] }), _jsx(Panel, { title: "Penarikan Anda", children: _jsxs(Table, { head: ['Referensi', 'Status', 'Jumlah', 'Biaya+Pajak', 'Terima', 'Rekening', 'Dibuat', 'Aksi'], children: [wds.map((w) => (_jsxs("tr", { children: [_jsx("td", { children: _jsx("code", { className: "font-mono text-xs truncate block", children: w.reference }) }), _jsx("td", { children: w.status === 'COMPLETED' ? _jsx(Badge, { tone: "green", children: "Selesai" }) : w.status === 'CANCELLED' ? _jsx(Badge, { tone: "red", children: "Dibatalkan" }) : _jsx(Badge, { tone: "blue", children: "Menunggu" }) }), _jsx("td", { children: idr(w.amount) }), _jsx("td", { children: idr(w.feeAmount) }), _jsx("td", { children: idr(w.netAmount) }), _jsxs("td", { children: [w.bankCode, " ", w.accountIdentifier] }), _jsx("td", { children: shortDate(w.createdAt) }), _jsx("td", { className: "flex gap-1", children: w.status === 'PENDING' && _jsx("button", { type: "button", className: "btn-outline text-[11px] px-2 py-1", onClick: () => void cancelWithdrawal(w.reference), children: "Batal" }) })] }, w.reference))), wds.length === 0 && _jsx("tr", { children: _jsx("td", { colSpan: 8, className: "text-center text-[color:var(--ink-3)]", children: "Belum ada penarikan." }) })] }) })] })), tab === 'settings' && (_jsxs(Panel, { title: "Pengaturan Merchant", children: [_jsx("p", { className: "text-[13px] text-[color:var(--ink-2)]", children: "Ubah aturan toko, QRIS milik Anda, dan URL webhook notifikasi." }), _jsxs("form", { className: "mt-4 grid gap-3 sm:grid-cols-2", children: [_jsx(Field, { label: "Mode biaya", children: _jsxs("select", { className: "input", value: merchant.feeMode, onChange: (e) => setMerchant({ ...merchant, feeMode: e.target.value }), children: [_jsx("option", { value: "customer", children: "Pelanggan (nominal ditambah)" }), _jsx("option", { value: "platform", children: "Platform (dikurangi dari saldo)" })] }) }), _jsx(Field, { label: "Pajak (%)", children: _jsx("input", { className: "input", type: "number", min: "0", max: "10", value: merchant.feePercent, onChange: (e) => setMerchant({ ...merchant, feePercent: Number(e.target.value) || 0 }) }) }), _jsx(Field, { label: "QRIS payload milik toko (kosongkan = pakai QRIS LxPay)", children: _jsx("textarea", { className: "input min-h-24 font-mono text-xs", value: merchant.qrisPayload || '', onChange: (e) => setMerchant({ ...merchant, qrisPayload: e.target.value }) }) }), _jsx(Field, { label: "Webhook URL (opsional)", children: _jsx("input", { className: "input", value: merchant.apiWebhookUrl || '', onChange: (e) => setMerchant({ ...merchant, apiWebhookUrl: e.target.value }) }) }), _jsx("div", { className: "sm:col-span-2 flex items-end gap-2", children: _jsx("button", { type: "button", className: "btn-primary", onClick: () => void saveSettings(), children: "Simpan" }) })] })] }))] }));
}
