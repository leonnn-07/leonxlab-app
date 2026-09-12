import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useState } from 'react';
function normalizeWA(raw) {
    const digits = String(raw || '').replace(/\D/g, '');
    if (!digits)
        return '';
    if (digits.startsWith('62'))
        return digits;
    if (digits.startsWith('0'))
        return `62${digits.slice(1)}`;
    return digits;
}
export function OrdersPage() {
    const [phone, setPhone] = useState(() => localStorage.getItem('leonxlab_phone') || '');
    const [orders, setOrders] = useState([]);
    const [loading, setLoading] = useState(false);
    async function loadOrders() {
        const normalized = normalizeWA(phone);
        if (!normalized)
            return;
        setLoading(true);
        try {
            const response = await fetch(`/api/orders/by-phone/${normalized}`);
            if (response.ok) {
                setOrders(await response.json());
            }
            else {
                setOrders([]);
            }
        }
        finally {
            setLoading(false);
        }
    }
    useEffect(() => { void loadOrders(); }, []);
    return (_jsx("main", { className: "min-h-screen bg-slate-950 px-4 py-10 text-slate-100", children: _jsxs("div", { className: "mx-auto max-w-5xl", children: [_jsxs("header", { className: "mb-8 flex items-center justify-between", children: [_jsxs("div", { children: [_jsx("p", { className: "text-xs uppercase tracking-[0.25em] text-cyan-400", children: "Orders" }), _jsx("h1", { className: "mt-2 text-3xl font-bold", children: "Pesanan Saya" })] }), _jsx("a", { href: "/", className: "rounded border border-slate-700 px-3 py-2 text-sm", children: "Home" })] }), _jsxs("form", { onSubmit: (event) => { event.preventDefault(); localStorage.setItem('leonxlab_phone', normalizeWA(phone)); void loadOrders(); }, className: "mb-6 flex gap-3", children: [_jsx("input", { value: phone, onChange: (event) => setPhone(event.target.value), placeholder: "Nomor WhatsApp", className: "flex-1 rounded border border-slate-700 bg-slate-900 px-3 py-2" }), _jsx("button", { className: "rounded bg-cyan-500 px-4 py-2 font-semibold text-slate-950", children: "Lacak" })] }), loading ? _jsx("p", { className: "text-slate-400", children: "Memuat pesanan..." }) : orders.length === 0 ? _jsx("p", { className: "rounded border border-slate-800 bg-slate-900 p-5 text-slate-400", children: "Belum ada pesanan untuk nomor ini." }) : (_jsx("div", { className: "space-y-4", children: orders.map((order) => _jsxs("article", { className: "rounded-2xl border border-slate-800 bg-slate-900 p-5", children: [_jsxs("div", { className: "flex flex-wrap justify-between gap-3", children: [_jsx("h2", { className: "text-lg font-semibold text-cyan-300", children: order.title || 'DonasiX3' }), _jsx("span", { className: "rounded bg-slate-800 px-2 py-1 text-xs", children: order.status })] }), _jsxs("div", { className: "mt-3 grid gap-3 text-sm text-slate-300 sm:grid-cols-2", children: [_jsxs("p", { children: ["Penyelenggara: ", order.organizer || '-'] }), _jsxs("p", { children: ["Tahun: ", order.year || '-'] }), _jsxs("p", { children: ["Nominal: Rp ", Number(order.total).toLocaleString('id-ID')] }), _jsxs("p", { children: ["Order ID: ", order.id] })] }), _jsxs("p", { className: "mt-4 border-t border-slate-800 pt-3 text-sm", children: ["License code: ", _jsx("strong", { className: "font-mono text-emerald-300", children: order.licenseCode || '-' })] })] }, order.id)) }))] }) }));
}
