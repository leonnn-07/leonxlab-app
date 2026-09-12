import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
function formatCurrency(value) {
    return `Rp ${Number(value || 0).toLocaleString('id-ID')}`;
}
export function OrderDetailPage() {
    const { id } = useParams();
    const [order, setOrder] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    useEffect(() => {
        async function loadOrder() {
            if (!id) {
                setError('Order tidak ditemukan');
                setLoading(false);
                return;
            }
            try {
                const response = await fetch(`/api/orders/${id}`);
                if (!response.ok)
                    throw new Error('Order not found');
                const json = await response.json();
                setOrder(json);
            }
            catch {
                setError('Order tidak ditemukan atau belum tersedia.');
            }
            finally {
                setLoading(false);
            }
        }
        void loadOrder();
    }, [id]);
    if (loading) {
        return _jsx("main", { className: "min-h-screen bg-slate-950 px-4 py-10 text-slate-100", children: _jsx("div", { className: "mx-auto max-w-2xl rounded-2xl border border-slate-800 bg-slate-900 p-8 text-slate-300", children: "Memuat order..." }) });
    }
    if (error || !order) {
        return _jsx("main", { className: "min-h-screen bg-slate-950 px-4 py-10 text-slate-100", children: _jsxs("div", { className: "mx-auto max-w-xl rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center", children: [_jsx("h1", { className: "text-2xl font-bold", children: "Tracking Order" }), _jsx("p", { className: "mt-3 text-slate-400", children: error || 'Order tidak ditemukan.' }), _jsx("a", { href: "/orders", className: "mt-6 inline-block rounded bg-cyan-500 px-4 py-2 font-semibold text-slate-950", children: "Kembali ke Orders" })] }) });
    }
    return (_jsx("main", { className: "min-h-screen bg-slate-950 px-4 py-10 text-slate-100", children: _jsxs("div", { className: "mx-auto max-w-3xl rounded-3xl border border-slate-800 bg-slate-900 p-8", children: [_jsxs("div", { className: "mb-6 flex items-center justify-between gap-3", children: [_jsxs("div", { children: [_jsx("p", { className: "text-xs uppercase tracking-[0.25em] text-cyan-400", children: "Order Tracking" }), _jsx("h1", { className: "mt-2 text-3xl font-bold", children: order.title || 'Pesanan' })] }), _jsx("a", { href: "/orders", className: "rounded border border-slate-700 px-3 py-2 text-sm text-slate-200", children: "\u2190 Kembali" })] }), _jsxs("div", { className: "grid gap-4 sm:grid-cols-2", children: [_jsxs("div", { className: "rounded-2xl border border-slate-800 bg-slate-950 p-4", children: [_jsx("p", { className: "text-xs uppercase tracking-[0.2em] text-slate-500", children: "Order ID" }), _jsx("p", { className: "mt-2 font-mono text-lg text-cyan-300", children: order.id })] }), _jsxs("div", { className: "rounded-2xl border border-slate-800 bg-slate-950 p-4", children: [_jsx("p", { className: "text-xs uppercase tracking-[0.2em] text-slate-500", children: "Status" }), _jsx("p", { className: "mt-2 font-semibold text-amber-300", children: order.status })] }), _jsxs("div", { className: "rounded-2xl border border-slate-800 bg-slate-950 p-4", children: [_jsx("p", { className: "text-xs uppercase tracking-[0.2em] text-slate-500", children: "Nominal" }), _jsx("p", { className: "mt-2 font-semibold", children: formatCurrency(Number(order.total || 0)) })] }), _jsxs("div", { className: "rounded-2xl border border-slate-800 bg-slate-950 p-4", children: [_jsx("p", { className: "text-xs uppercase tracking-[0.2em] text-slate-500", children: "DX3 Code" }), _jsx("p", { className: "mt-2 font-mono text-lg text-emerald-300", children: order.dx3Code || '-' })] })] }), _jsxs("div", { className: "mt-6 space-y-4 rounded-2xl border border-slate-800 bg-slate-950 p-5 text-sm text-slate-300", children: [_jsxs("p", { children: [_jsx("span", { className: "text-slate-500", children: "Penyelenggara:" }), " ", order.organizer || '-'] }), _jsxs("p", { children: [_jsx("span", { className: "text-slate-500", children: "Tahun:" }), " ", order.year || '-'] }), _jsxs("p", { children: [_jsx("span", { className: "text-slate-500", children: "Dibuat:" }), " ", new Date(order.createdAt).toLocaleString('id-ID')] })] }), order.status === 'PAID' && order.licenseCode && (_jsxs("section", { className: "mt-6 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-5", children: [_jsx("p", { className: "text-xs uppercase tracking-[0.24em] text-emerald-300", children: "License tersedia" }), _jsx("p", { className: "mt-2 text-sm text-emerald-100", children: "Pembayaran sudah dikonfirmasi. Gunakan kode ini untuk aktivasi DonasiX3." }), _jsx("p", { className: "mt-4 rounded-xl border border-emerald-400/30 bg-slate-950 px-4 py-3 text-center font-mono text-xl font-bold tracking-wider text-emerald-300", children: order.licenseCode }), order.licenseExpiresAt && _jsxs("p", { className: "mt-3 text-sm text-emerald-200", children: ["Berlaku hingga: ", new Date(order.licenseExpiresAt).toLocaleDateString('id-ID')] })] })), order.proofUrl && (_jsxs("div", { className: "mt-6 overflow-hidden rounded-2xl border border-slate-800 bg-slate-950 p-4", children: [_jsx("p", { className: "mb-3 text-sm uppercase tracking-[0.24em] text-slate-500", children: "Bukti Pembayaran" }), _jsx("img", { src: order.proofUrl.startsWith('http') ? order.proofUrl : `${window.location.origin}${order.proofUrl}`, alt: "Bukti pembayaran", className: "max-h-96 w-full rounded-xl object-contain" })] }))] }) }));
}
