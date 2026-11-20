import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { SiteLayout } from './site';
/** Shared layout and building blocks for the public API documentation pages. */
const DOC_PAGES = [
    { href: '/docs/license-manager', label: 'API Lisensi', product: 'License Manager' },
    { href: '/docs/releasehub', label: 'API Update & Installer', product: 'ReleaseHub' },
    { href: '/docs/otp', label: 'API OTP', product: 'LxOTP' },
    { href: '/docs/otp/panduan', label: 'Panduan OTP', product: 'LxOTP' },
];
export function Code({ children, title }) {
    return (_jsxs("div", { className: "mt-3 overflow-hidden rounded-lg", children: [title && _jsx("div", { className: "bg-[#2d2d2d] px-4 py-1.5 font-mono text-xs text-[#a0a0a0]", children: title }), _jsx("pre", { className: "code overflow-x-auto whitespace-pre rounded-none", children: children })] }));
}
export function Endpoint({ method, path, auth }) {
    const color = method === 'GET' ? 'text-[#0f7b0f]' : method === 'DELETE' ? 'text-[#a4262c]' : method === 'PATCH' || method === 'PUT' ? 'text-[#8a5a00]' : 'text-[color:var(--accent)]';
    return (_jsxs("div", { className: "mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded border border-[color:var(--line)] bg-[#f9f9f9] px-3 py-2 font-mono text-[13px]", children: [_jsx("span", { className: `font-bold ${color}`, children: method }), _jsx("span", { className: "break-all", children: path }), _jsx("span", { className: "ml-auto font-sans text-xs text-[color:var(--ink-2)]", children: auth === 'secret' ? 'API key · server' : 'Publik · aplikasi' })] }));
}
export function Section({ id, title, children }) {
    return (_jsxs("section", { id: id, className: "scroll-mt-20 border-b border-[color:var(--line)] py-8 first:pt-0 last:border-0", children: [_jsx("h2", { className: "text-xl font-semibold", children: title }), _jsx("div", { className: "mt-3 space-y-3 leading-relaxed", children: children })] }));
}
export function Table({ head, rows }) {
    return (_jsx("div", { className: "overflow-x-auto rounded border border-[color:var(--line)]", children: _jsxs("table", { className: "w-full text-left text-[13px]", children: [_jsx("thead", { className: "bg-[#f9f9f9]", children: _jsx("tr", { children: head.map((h) => _jsx("th", { className: "px-3 py-2 font-semibold", children: h }, h)) }) }), _jsx("tbody", { children: rows.map((row, i) => _jsx("tr", { className: "border-t border-[color:var(--line)] align-top", children: row.map((cell, j) => _jsx("td", { className: "px-3 py-2", children: cell }, j)) }, i)) })] }) }));
}
export function DocsShell({ current, title, intro, actions, sections, eyebrow = 'Dokumentasi API · v1 · publik', children }) {
    return (_jsxs(SiteLayout, { children: [_jsxs("div", { className: "border-b border-[color:var(--line)] bg-white", children: [_jsx("div", { className: "container-page pt-6", children: _jsx("div", { className: "flex flex-wrap gap-1", children: DOC_PAGES.map((page) => (_jsxs("a", { href: page.href, className: `relative rounded px-3 py-1.5 text-sm hover:bg-black/[0.04] ${page.href === current ? 'font-semibold' : 'text-[color:var(--ink-2)]'}`, children: [page.label, page.href === current && _jsx("span", { className: "absolute inset-x-3 -bottom-[1px] h-[3px] rounded-full bg-[color:var(--accent)]" })] }, page.href))) }) }), _jsxs("div", { className: "container-page py-8", children: [_jsx("div", { className: "eyebrow", children: eyebrow }), _jsx("h1", { className: "mt-1 text-3xl font-semibold", children: title }), _jsx("p", { className: "mt-3 max-w-3xl text-[15px] text-[color:var(--ink-2)]", children: intro }), _jsx("div", { className: "mt-5 flex flex-wrap gap-2", children: actions })] })] }), _jsxs("div", { className: "container-page grid gap-10 py-8 lg:grid-cols-[220px_1fr]", children: [_jsx("aside", { className: "hidden lg:block", children: _jsxs("nav", { className: "sticky top-20 space-y-0.5 text-[13px]", children: [_jsx("div", { className: "mb-2 px-3 text-xs font-semibold uppercase tracking-[0.08em] text-[color:var(--ink-2)]", children: "Di halaman ini" }), sections.map(([id, label]) => _jsx("a", { href: `#${id}`, className: "block rounded px-3 py-1.5 hover:bg-black/[0.04]", children: label }, id)), _jsx("a", { href: "/status", className: "mt-4 block rounded px-3 py-1.5 text-[color:var(--ink-2)] hover:bg-black/[0.04]", children: "Status layanan" })] }) }), _jsx("article", { className: "card min-w-0 p-6 sm:p-8", children: children })] })] }));
}
