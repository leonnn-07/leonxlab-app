import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Notice, PageHeader, Panel, Table, adminFetch, dateTime, idr, localWa, statusBadge } from './shared';
const FILTERS = [
    { id: 'all', label: 'Semua' },
    { id: 'action', label: 'Perlu tindakan' },
    { id: 'PAID', label: 'Lunas' },
    { id: 'grant', label: 'Assign admin' },
    { id: 'closed', label: 'Batal / kedaluwarsa' },
];
export function OrdersSection() {
    const [orders, setOrders] = useState(null);
    const [filter, setFilter] = useState('all');
    const [query, setQuery] = useState('');
    const [message, setMessage] = useState({ text: '', tone: 'info' });
    const load = useCallback(() => adminFetch('/api/orders').then(setOrders).catch((e) => setMessage({ text: e.message, tone: 'error' })), []);
    useEffect(() => { void load(); }, [load]);
    const shown = useMemo(() => (orders || []).filter((o) => {
        if (filter === 'action' && !['WAITING_PAYMENT', 'PAYMENT_SUBMITTED'].includes(o.status))
            return false;
        if (filter === 'PAID' && (o.status !== 'PAID' || o.grantedBy))
            return false;
        if (filter === 'grant' && !o.grantedBy)
            return false;
        if (filter === 'closed' && !['CANCELLED', 'EXPIRED', 'REFUNDED'].includes(o.status))
            return false;
        const q = query.trim().toLowerCase();
        return !q || `${o.dx3Code} ${o.title} ${o.organizer} ${o.waNumber} ${o.productName} ${o.licenseCode || ''}`.toLowerCase().includes(q);
    }), [orders, filter, query]);
    async function act(order, action) {
        if (action === 'cancel' && !window.confirm(`Batalkan pesanan ${order.dx3Code}?`))
            return;
        if (action === 'approve' && !window.confirm(`Tandai ${order.dx3Code} lunas dan terbitkan lisensinya?`))
            return;
        try {
            if (action === 'approve') {
                const result = await adminFetch(`/api/orders/${order.id}/approve`, { method: 'POST' });
                setMessage({ text: `Lunas. Kode: ${result.compactCode}`, tone: 'success' });
            }
            else {
                await adminFetch(`/api/orders/${order.id}/status`, { method: 'POST', json: { status: 'CANCELLED' } });
                setMessage({ text: 'Pesanan dibatalkan.', tone: 'info' });
            }
            await load();
        }
        catch (error) {
            setMessage({ text: error instanceof Error ? error.message : 'Gagal', tone: 'error' });
        }
    }
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: "Pesanan", description: "Semua pembelian dan assign dari admin.", actions: _jsx("button", { className: "btn-outline", onClick: () => void load(), children: "Muat ulang" }) }), _jsxs("div", { className: "mb-3 flex flex-wrap items-center gap-2", children: [FILTERS.map((f) => (_jsx("button", { onClick: () => setFilter(f.id), className: `rounded-full border px-3 py-1 text-[13px] ${filter === f.id ? 'border-[color:var(--accent)] bg-[color:var(--accent)] text-white' : 'border-[color:var(--line-strong)] bg-white hover:bg-[#f9f9f9]'}`, children: f.label }, f.id))), _jsx("input", { value: query, onChange: (e) => setQuery(e.target.value), placeholder: "Cari kode, nama, nomor, lisensi", className: "input ml-auto w-full max-w-xs" })] }), _jsx("div", { className: "mb-3", children: _jsx(Notice, { text: message.text, tone: message.tone }) }), _jsx(Panel, { flush: true, children: _jsx(Table, { head: ['Kode', 'Produk', 'Pelanggan', 'Total', 'Status', 'Lisensi', 'Dibuat', ''], empty: orders && !shown.length ? 'Tidak ada pesanan' : false, children: shown.map((o) => (_jsxs("tr", { children: [_jsx("td", { children: _jsx("a", { href: `/orders/${o.id}`, target: "_blank", rel: "noreferrer", className: "link font-mono text-xs", children: o.dx3Code }) }), _jsx("td", { children: o.productName }), _jsxs("td", { children: [_jsx("div", { children: o.title }), _jsxs("div", { className: "text-xs text-[color:var(--ink-2)]", children: [o.organizer, " \u00B7 ", localWa(o.waNumber)] })] }), _jsxs("td", { className: "tabular-nums", children: [o.grantedBy ? _jsx("span", { className: "text-[color:var(--ink-2)]", children: "Assign" }) : idr(o.total), _jsx("div", { className: "text-xs text-[color:var(--ink-2)]", children: o.paymentProvider || '' })] }), _jsx("td", { children: statusBadge(o.status) }), _jsx("td", { className: "font-mono text-xs", children: o.licenseCode || '—' }), _jsx("td", { className: "whitespace-nowrap text-[color:var(--ink-2)]", children: dateTime(o.createdAt) }), _jsxs("td", { className: "whitespace-nowrap text-right", children: [o.proofUrl && _jsx("a", { href: `/api/orders/${o.id}/proof`, target: "_blank", rel: "noreferrer", className: "btn-ghost px-2", children: "Bukti" }), ['WAITING_PAYMENT', 'PAYMENT_SUBMITTED'].includes(o.status) && (_jsxs(_Fragment, { children: [_jsx("button", { className: "btn-ghost px-2 text-[#0f7b0f]", onClick: () => void act(o, 'approve'), children: "Tandai lunas" }), _jsx("button", { className: "btn-ghost px-2 text-[#a4262c]", onClick: () => void act(o, 'cancel'), children: "Batalkan" })] }))] })] }, o.id))) }) })] }));
}
