import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { AppIcon, CopyButton, SiteLayout, rupiah } from '../components/site';
const longDate = (iso) => new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
function useCountdown(target) {
    const [now, setNow] = useState(Date.now());
    useEffect(() => {
        if (!target)
            return;
        const timer = window.setInterval(() => setNow(Date.now()), 1000);
        return () => window.clearInterval(timer);
    }, [target]);
    if (!target)
        return null;
    const ms = Math.max(0, Date.parse(target) - now);
    return { ms, text: `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}` };
}
function Secret({ label, value, children }) {
    return (_jsxs("div", { children: [_jsx("div", { className: "label", children: label }), _jsxs("div", { className: "flex items-center gap-2", children: [_jsx("div", { className: "min-w-0 flex-1 truncate rounded border border-[color:var(--line)] bg-[#f9f9f9] px-3 py-[7px] font-mono text-[13px]", children: value }), _jsx(CopyButton, { value: value })] }), children] }));
}
function Panel({ title, tone = 'default', children }) {
    return (_jsxs("section", { className: `card mt-4 p-6 ${tone === 'success' ? 'border-l-4 border-l-[#0f7b0f]' : ''}`, children: [_jsx("h2", { className: "text-base font-semibold", children: title }), _jsx("div", { className: "mt-3", children: children })] }));
}
const STEPS = ['Pesanan dibuat', 'Pembayaran', 'Aktif'];
export function OrderDetailPage() {
    const { id } = useParams();
    const [order, setOrder] = useState(null);
    const [loading, setLoading] = useState(true);
    const [notice, setNotice] = useState('');
    const [busy, setBusy] = useState(false);
    const [proofFile, setProofFile] = useState(null);
    const load = useCallback(async () => {
        if (!id)
            return;
        try {
            const response = await fetch(`/api/orders/${id}`);
            setOrder(response.ok ? await response.json() : null);
        }
        finally {
            setLoading(false);
        }
    }, [id]);
    useEffect(() => { void load(); }, [load]);
    const waiting = order?.status === 'WAITING_PAYMENT' || order?.status === 'PAYMENT_SUBMITTED';
    useEffect(() => {
        if (!waiting)
            return;
        const timer = window.setInterval(() => { if (document.visibilityState === 'visible')
            void load(); }, 4000);
        return () => window.clearInterval(timer);
    }, [waiting, load]);
    const countdown = useCountdown(order?.status === 'WAITING_PAYMENT' ? order.payment?.expiresAt : null);
    async function switchBackup() {
        if (!order)
            return;
        setBusy(true);
        const response = await fetch(`/api/orders/${order.id}/payment/fallback`, { method: 'POST' });
        const body = await response.json().catch(() => ({}));
        if (!response.ok)
            setNotice(body.error || 'Gagal beralih ke GoPay');
        await load();
        setBusy(false);
    }
    async function sendProof() {
        if (!order || !proofFile)
            return;
        if (proofFile.size > 5 * 1024 * 1024)
            return setNotice('Ukuran gambar maksimal 5 MB.');
        setBusy(true);
        try {
            const proofData = await new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(String(reader.result));
                reader.onerror = () => reject(new Error('Gagal membaca file'));
                reader.readAsDataURL(proofFile);
            });
            const response = await fetch(`/api/orders/${order.id}/payment-proof`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ proofData }) });
            const body = await response.json();
            setNotice(response.ok ? 'Bukti terkirim. Admin akan memverifikasi.' : body.error || 'Gagal mengirim bukti');
            await load();
        }
        finally {
            setBusy(false);
        }
    }
    if (loading)
        return _jsx(SiteLayout, { children: _jsx("div", { className: "container-page max-w-3xl py-8", children: _jsx("div", { className: "h-80 animate-pulse rounded-lg bg-[#e6e6e6]" }) }) });
    if (!order) {
        return _jsx(SiteLayout, { children: _jsxs("div", { className: "container-page py-20 text-center", children: [_jsx("h1", { className: "text-2xl font-semibold", children: "Pesanan tidak ditemukan" }), _jsx("a", { href: "/orders", className: "btn-primary mt-6", children: "Pesanan saya" })] }) });
    }
    const paid = order.status === 'PAID';
    const step = paid ? 3 : order.status === 'WAITING_PAYMENT' || order.status === 'PAYMENT_SUBMITTED' ? 1 : 0;
    const payment = order.payment;
    const slug = order.productSlug || 'donasix3';
    return (_jsx(SiteLayout, { children: _jsxs("div", { className: "container-page max-w-3xl py-8", children: [_jsxs("div", { className: "card p-6", children: [_jsxs("div", { className: "flex flex-wrap items-start justify-between gap-4", children: [_jsxs("div", { className: "flex items-center gap-4", children: [_jsx(AppIcon, { product: { name: order.productName || 'LeonXLab', icon: order.productIcon || null }, size: 56 }), _jsxs("div", { children: [_jsxs("div", { className: "text-[13px] text-[color:var(--ink-2)]", children: ["Pesanan ", order.dx3Code] }), _jsxs("h1", { className: "text-xl font-semibold", children: [order.productName, " \u00B7 ", order.licenseType || 'Lisensi'] }), _jsxs("div", { className: "text-[13px] text-[color:var(--ink-2)]", children: [order.title, " \u00B7 ", order.organizer] })] })] }), _jsxs("div", { className: "text-right", children: [_jsx("div", { className: "text-[13px] text-[color:var(--ink-2)]", children: "Total" }), _jsx("div", { className: "text-xl font-semibold", children: rupiah(order.total) })] })] }), order.status !== 'EXPIRED' && order.status !== 'CANCELLED' && (_jsx("ol", { className: "mt-6 grid grid-cols-3 gap-1", children: STEPS.map((label, index) => (_jsxs("li", { children: [_jsx("div", { className: `h-1 rounded-full ${index < step ? 'bg-[#0f7b0f]' : index === step ? 'bg-[color:var(--accent)]' : 'bg-[#e0e0e0]'}` }), _jsx("div", { className: `mt-2 text-xs ${index <= step ? 'font-semibold' : 'text-[color:var(--ink-3)]'}`, children: label })] }, label))) }))] }), paid && slug === 'donasix3' && order.licenseCode && (_jsxs(Panel, { title: "Pembayaran berhasil, lisensi aktif", tone: "success", children: [_jsx("p", { className: "text-[13px] text-[color:var(--ink-2)]", children: "Buka DonasiX3 lalu masukkan kode di bawah. Kode juga dikirim ke WhatsApp Anda." }), _jsxs("div", { className: "mt-4 flex flex-wrap items-center justify-between gap-3 rounded border border-[color:var(--line)] bg-[#f9f9f9] px-4 py-3", children: [_jsx("span", { className: "font-mono text-xl font-semibold tracking-[0.1em]", children: order.licenseCode }), _jsx(CopyButton, { value: order.licenseCode, label: "Salin kode" })] }), order.licenseExpiresAt && _jsxs("p", { className: "mt-3 text-[13px]", children: ["Berlaku hingga ", _jsx("b", { children: longDate(order.licenseExpiresAt) })] }), order.offlineLicenseCode && (_jsxs("details", { className: "mt-4 text-[13px]", children: [_jsx("summary", { className: "cursor-pointer link", children: "Kode offline untuk PC tanpa internet" }), _jsx("div", { className: "mt-2 break-all rounded bg-[#f9f9f9] p-3 font-mono text-xs text-[color:var(--ink-2)]", children: order.offlineLicenseCode }), _jsx("div", { className: "mt-2", children: _jsx(CopyButton, { value: order.offlineLicenseCode, label: "Salin kode offline" }) })] }))] })), paid && order.licenseManager && (_jsxs(Panel, { title: `License Manager aktif hingga ${longDate(order.licenseManager.expiresAt)}`, tone: "success", children: [_jsx("p", { className: "text-[13px] text-[color:var(--ink-2)]", children: "Simpan API key di server Anda, jangan di aplikasi klien. Account ID dan public key aman dipakai di aplikasi." }), _jsxs("div", { className: "mt-4 space-y-4", children: [_jsx(Secret, { label: "Account ID (publik)", value: order.licenseManager.accountId }), _jsx(Secret, { label: "API key (rahasia, untuk server)", value: order.licenseManager.apiKey }), _jsxs("div", { children: [_jsx("div", { className: "label", children: "Public key Ed25519 (verifikasi respons secara offline)" }), _jsx("pre", { className: "code overflow-x-auto text-xs", children: order.licenseManager.publicKey }), _jsx("div", { className: "mt-2", children: _jsx(CopyButton, { value: order.licenseManager.publicKey, label: "Salin public key" }) })] })] }), _jsx("a", { href: "/docs/license-manager", className: "btn-primary mt-5", children: "Buka dokumentasi API" })] })), paid && order.releaseHub && (_jsxs(Panel, { title: `ReleaseHub aktif hingga ${longDate(order.releaseHub.expiresAt)}`, tone: "success", children: [_jsx("p", { className: "text-[13px] text-[color:var(--ink-2)]", children: "Project ID dipakai aplikasi Anda untuk cek update (publik). API key dan webhook secret bersifat rahasia." }), _jsxs("div", { className: "mt-4 space-y-4", children: [_jsx(Secret, { label: "Project ID (publik)", value: order.releaseHub.projectId }), _jsx(Secret, { label: "API key (rahasia, untuk konsol & CI)", value: order.releaseHub.apiKey }), _jsx(Secret, { label: "Webhook secret (verifikasi tanda tangan webhook)", value: order.releaseHub.webhookSecret }), _jsx(Secret, { label: "Endpoint cek update", value: `${window.location.origin}/api/rh/v1/projects/${order.releaseHub.projectId}/latest?current=1.0.0` })] }), _jsxs("div", { className: "mt-5 flex flex-wrap gap-2", children: [_jsx("button", { type: "button", className: "btn-primary", onClick: () => {
                                        // Hand the API key to the console through this tab's session storage, never the URL.
                                        try {
                                            sessionStorage.setItem('releasehub_api_key', order.releaseHub.apiKey);
                                        }
                                        catch { /* private mode: console asks for the key */ }
                                        window.location.href = '/console/releasehub';
                                    }, children: "Buka konsol ReleaseHub" }), _jsx("a", { href: "/docs/releasehub", className: "btn-outline", children: "Dokumentasi API" })] })] })), order.status === 'WAITING_PAYMENT' && payment && (_jsxs("section", { className: "card mt-4 p-6", children: [_jsxs("div", { className: "flex flex-wrap items-center justify-between gap-3", children: [_jsx("h2", { className: "text-base font-semibold", children: "Scan QRIS untuk membayar" }), countdown && _jsxs("span", { className: `text-[13px] ${countdown.ms < 120000 ? 'font-semibold text-[#a4262c]' : 'text-[color:var(--ink-2)]'}`, children: ["Sisa waktu ", countdown.ms > 0 ? countdown.text : 'habis'] })] }), _jsxs("div", { className: "mt-5 grid items-center gap-8 md:grid-cols-[240px_1fr]", children: [_jsx("div", { className: "rounded border border-[color:var(--line)] bg-white p-3", children: payment.qrImage ? _jsx("img", { src: payment.qrImage, alt: "QRIS pembayaran", className: "w-full" }) : _jsx("div", { className: "aspect-square bg-[#f3f3f3]" }) }), _jsxs("div", { children: [_jsx("div", { className: "text-[13px] text-[color:var(--ink-2)]", children: "Total yang dibayar" }), _jsx("div", { className: "text-3xl font-semibold", children: rupiah(payment.totalPayment) }), _jsxs("dl", { className: "mt-4 space-y-1.5 text-[13px]", children: [_jsxs("div", { className: "flex justify-between", children: [_jsx("dt", { className: "text-[color:var(--ink-2)]", children: "Harga" }), _jsx("dd", { children: rupiah(payment.amount) })] }), payment.fee > 0 && _jsxs("div", { className: "flex justify-between", children: [_jsx("dt", { className: "text-[color:var(--ink-2)]", children: "Biaya layanan" }), _jsx("dd", { children: rupiah(payment.fee) })] }), _jsxs("div", { className: "flex justify-between", children: [_jsx("dt", { className: "text-[color:var(--ink-2)]", children: "Metode" }), _jsx("dd", { children: payment.provider === 'pakasir' ? 'QRIS' : 'GoPay QRIS (cadangan)' })] })] }), payment.provider === 'gopay' && _jsxs("p", { className: "mt-3 rounded bg-[#fff4ce] px-3 py-2 text-[13px]", children: ["Bayar tepat ", rupiah(payment.totalPayment), " agar terdeteksi."] }), payment.isSandbox && _jsx("p", { className: "mt-3 rounded bg-[#fff4ce] px-3 py-2 text-[13px]", children: "Mode sandbox: pembayaran uji coba." }), _jsx("p", { className: "mt-4 text-[13px] text-[color:var(--ink-2)]", children: "Halaman ini diperbarui sendiri setelah pembayaran masuk." }), _jsxs("div", { className: "mt-4 flex flex-wrap gap-2", children: [payment.paymentLink && _jsx("a", { href: payment.paymentLink, target: "_blank", rel: "noreferrer", className: "btn-primary", children: "Buka halaman pembayaran" }), payment.provider === 'pakasir' && _jsx("button", { className: "btn-outline", disabled: busy, onClick: () => void switchBackup(), children: "Pakai GoPay QRIS" })] })] })] }), payment.provider === 'lxpay' && (_jsxs("p", { className: "mt-3 rounded bg-[#e5f1fb] px-3 py-2 text-[13px]", children: ["Bayar tepat ", _jsx("b", { children: rupiah(payment.totalPayment) }), " (termasuk kode unik) ke QRIS di atas. Halaman ini diperbarui sendiri setelah pembayaran masuk."] })), payment.provider === 'gopay' && (_jsxs("div", { className: "mt-6 border-t border-[color:var(--line)] pt-5", children: [_jsx("p", { className: "text-[13px] text-[color:var(--ink-2)]", children: "Sudah bayar tapi belum terdeteksi? Kirim foto bukti pembayaran." }), _jsxs("div", { className: "mt-3 flex flex-wrap gap-2", children: [_jsx("input", { type: "file", accept: "image/png,image/jpeg,image/webp", onChange: (e) => setProofFile(e.target.files?.[0] || null), className: "input min-w-0 flex-1" }), _jsx("button", { className: "btn-dark", disabled: busy || !proofFile, onClick: () => void sendProof(), children: "Kirim bukti" })] })] }))] })), order.status === 'PAYMENT_SUBMITTED' && _jsx("section", { className: "card mt-4 p-6", children: "Bukti pembayaran sudah diterima dan sedang diverifikasi admin." }), order.status === 'EXPIRED' && _jsxs("section", { className: "card mt-4 p-6", children: ["Waktu pembayaran habis. ", _jsx("a", { href: `/products/${slug}`, className: "link", children: "Buat pesanan baru" }), "."] }), notice && _jsx("p", { className: "mt-4 rounded bg-[#ebebeb] px-4 py-3 text-[13px]", children: notice }), _jsxs("p", { className: "mt-6 text-center text-xs text-[color:var(--ink-3)]", children: ["Simpan tautan halaman ini untuk melihat status dan kode kapan saja. Dibuat ", new Date(order.createdAt).toLocaleString('id-ID'), "."] })] }) }));
}
