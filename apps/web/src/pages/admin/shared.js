import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/** Small building blocks shared by the admin sections. */
export async function adminFetch(url, init = {}) {
    const response = await fetch(url, {
        credentials: 'include',
        ...init,
        headers: { ...(init.json !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(init.headers || {}) },
        body: init.json !== undefined ? JSON.stringify(init.json) : init.body,
    });
    const text = await response.text();
    let body = {};
    try {
        body = text ? JSON.parse(text) : {};
    }
    catch {
        body = { message: `Respons server tidak valid (HTTP ${response.status})` };
    }
    if (!response.ok)
        throw new Error(body.error || body.message || `HTTP ${response.status}`);
    return body;
}
export const idr = (value) => `Rp${Number(value || 0).toLocaleString('id-ID')}`;
export const shortDate = (iso) => (iso ? new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
export const dateTime = (iso) => (iso ? new Date(iso).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
export const localWa = (digits) => (digits ? `0${String(digits).replace(/\D/g, '').replace(/^62/, '')}` : '—');
export function PageHeader({ title, description, actions }) {
    return (_jsxs("div", { className: "mb-5 flex flex-wrap items-end justify-between gap-3", children: [_jsxs("div", { children: [_jsx("h1", { className: "text-[22px] font-semibold", children: title }), description && _jsx("p", { className: "mt-0.5 text-[13px] text-[color:var(--ink-2)]", children: description })] }), actions && _jsx("div", { className: "flex flex-wrap gap-2", children: actions })] }));
}
export function Panel({ title, actions, children, flush = false }) {
    return (_jsxs("section", { className: "card overflow-hidden", children: [(title || actions) && (_jsxs("div", { className: "flex flex-wrap items-center justify-between gap-2 border-b border-[color:var(--line)] px-5 py-3", children: [title && _jsx("h2", { className: "text-[15px] font-semibold", children: title }), actions && _jsx("div", { className: "flex flex-wrap gap-2", children: actions })] })), _jsx("div", { className: flush ? '' : 'p-5', children: children })] }));
}
export function Stat({ label, value, note }) {
    return (_jsxs("div", { className: "card p-4", children: [_jsx("div", { className: "text-[13px] text-[color:var(--ink-2)]", children: label }), _jsx("div", { className: "mt-1.5 text-2xl font-semibold tabular-nums", children: value }), note && _jsx("div", { className: "mt-0.5 text-xs text-[color:var(--ink-3)]", children: note })] }));
}
const TONES = {
    green: 'bg-[#dff6dd] text-[#0f7b0f]',
    amber: 'bg-[#fff4ce] text-[#8a5a00]',
    red: 'bg-[#fde7e9] text-[#a4262c]',
    blue: 'bg-[#e5f1fb] text-[#005fb8]',
    grey: 'bg-[#ebebeb] text-[color:var(--ink-2)]',
};
export function Badge({ tone, children }) {
    return _jsx("span", { className: `inline-flex whitespace-nowrap rounded px-2 py-0.5 text-xs font-semibold ${TONES[tone]}`, children: children });
}
export function statusBadge(status) {
    const s = status.toUpperCase();
    if (['ACTIVE', 'PAID'].includes(s))
        return _jsx(Badge, { tone: "green", children: s === 'PAID' ? 'Lunas' : 'Aktif' });
    if (['WAITING_PAYMENT', 'PENDING'].includes(s))
        return _jsx(Badge, { tone: "blue", children: "Menunggu bayar" });
    if (s === 'PAYMENT_SUBMITTED')
        return _jsx(Badge, { tone: "amber", children: "Cek bukti" });
    if (s === 'EXPIRED')
        return _jsx(Badge, { tone: "amber", children: "Berakhir" });
    if (['REVOKED', 'CANCELLED', 'REFUNDED'].includes(s))
        return _jsx(Badge, { tone: "red", children: s === 'REVOKED' ? 'Dicabut' : s === 'REFUNDED' ? 'Refund' : 'Batal' });
    return _jsx(Badge, { tone: "grey", children: status });
}
export function Table({ head, children, empty }) {
    return (_jsxs("div", { className: "overflow-x-auto", children: [_jsxs("table", { className: "w-full min-w-[720px] text-left text-[13px]", children: [_jsx("thead", { className: "bg-[#f9f9f9] text-[color:var(--ink-2)]", children: _jsx("tr", { children: head.map((h) => _jsx("th", { className: "whitespace-nowrap px-4 py-2 font-semibold", children: h }, h)) }) }), _jsx("tbody", { className: "[&>tr]:border-t [&>tr]:border-[color:var(--line)] [&>tr:hover]:bg-[#fafafa] [&_td]:px-4 [&_td]:py-2.5 [&_td]:align-middle", children: children })] }), empty && _jsx("p", { className: "px-4 py-6 text-center text-[13px] text-[color:var(--ink-2)]", children: empty })] }));
}
export function Field({ label, hint, children }) {
    return (_jsxs("label", { className: "block", children: [_jsx("span", { className: "label", children: label }), children, hint && _jsx("span", { className: "mt-1 block text-xs text-[color:var(--ink-2)]", children: hint })] }));
}
export function Notice({ text, tone = 'info' }) {
    if (!text)
        return null;
    const cls = tone === 'error' ? 'border-[#f1bbbc] bg-[#fde7e9] text-[#a4262c]' : tone === 'success' ? 'border-[#c6e9c3] bg-[#dff6dd] text-[#0f5d0f]' : 'border-[color:var(--line)] bg-[#f9f9f9]';
    return _jsx("p", { className: `rounded border px-3 py-2 text-[13px] ${cls}`, children: text });
}
