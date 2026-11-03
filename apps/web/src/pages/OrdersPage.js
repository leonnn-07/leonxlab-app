import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useCallback, useEffect, useState } from 'react';
import { SiteLayout, rupiah } from '../components/site';
import { OtpLogin } from '../components/OtpLogin';
const STATUS = {
    WAITING_PAYMENT: { text: 'Menunggu pembayaran', cls: 'bg-amber-50 text-amber-700' },
    PAYMENT_SUBMITTED: { text: 'Diverifikasi', cls: 'bg-blue-50 text-blue-700' },
    PAID: { text: 'Lunas', cls: 'bg-emerald-50 text-emerald-700' },
    EXPIRED: { text: 'Kedaluwarsa', cls: 'bg-slate-100 text-slate-500' },
    CANCELLED: { text: 'Dibatalkan', cls: 'bg-slate-100 text-slate-500' },
};
/** Order history needs a WhatsApp OTP login: listing by phone alone would expose license codes. */
export function OrdersPage() {
    const [state, setState] = useState('checking');
    const [orders, setOrders] = useState([]);
    const load = useCallback(async () => {
        const response = await fetch('/api/orders/mine', { credentials: 'include' });
        if (response.status === 401)
            return setState('login');
        setOrders(response.ok ? await response.json() : []);
        setState('ready');
    }, []);
    useEffect(() => { void load(); }, [load]);
    return (_jsx(SiteLayout, { children: _jsxs("div", { className: "container-page max-w-4xl py-10", children: [state === 'checking' && _jsx("div", { className: "card h-40 animate-pulse bg-slate-100" }), state === 'login' && _jsx(OtpLogin, { title: "Lihat pesanan Anda", onDone: () => void load() }), state === 'ready' && (_jsxs(_Fragment, { children: [_jsx("h1", { className: "text-2xl font-semibold", children: "Pesanan saya" }), orders.length === 0 ? (_jsxs("div", { className: "card mt-6 p-10 text-center", children: [_jsx("p", { className: "mt-3 text-slate-600", children: "Belum ada pesanan untuk nomor ini." }), _jsx("a", { href: "/store", className: "btn-primary mt-5", children: "Lihat produk" })] })) : (_jsx("div", { className: "card mt-6 divide-y divide-slate-100", children: orders.map((order) => (_jsxs("a", { href: `/orders/${order.id}`, className: "flex items-center gap-4 p-5 transition hover:bg-slate-50", children: [_jsxs("div", { className: "min-w-0 flex-1", children: [_jsxs("div", { className: "flex flex-wrap items-center gap-2", children: [_jsx("span", { className: "font-semibold", children: order.productName || 'Produk' }), _jsx("span", { className: `badge ${STATUS[order.status]?.cls || 'bg-slate-100 text-slate-600'}`, children: STATUS[order.status]?.text || order.status })] }), _jsxs("div", { className: "mt-0.5 truncate text-sm text-slate-500", children: [order.title, " \u00B7 ", new Date(order.createdAt).toLocaleDateString('id-ID')] }), order.licenseCode && _jsx("div", { className: "mt-1 font-mono text-sm text-slate-700", children: order.licenseCode })] }), _jsx("div", { className: "text-right font-bold", children: rupiah(order.total) }), _jsx("span", { className: "text-[13px] text-[color:var(--ink-3)]", children: "Detail" })] }, order.id))) }))] }))] }) }));
}
