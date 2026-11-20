import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useRef, useState } from 'react';
import { PromoVideoAd } from './PromoVideoAd';
/** Store label: free apps say "Available", paid products show their price. */
export function priceLabel(product) {
    if (product.price <= 0)
        return 'Available';
    return `${rupiah(product.price)}${isSubscription(product) ? ' /bulan' : ''}`;
}
export function fileSizeLabel(bytes) {
    if (!bytes)
        return '';
    return bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
export function rupiah(value) {
    return `Rp${Number(value || 0).toLocaleString('id-ID')}`;
}
/** 6285117571834 → 0851-1757-1834 */
export function localPhone(international) {
    const local = `0${String(international).replace(/\D/g, '').replace(/^62/, '')}`;
    return local.replace(/^(\d{4})(\d{4})(\d+)$/, '$1-$2-$3');
}
function parseList(raw) {
    if (Array.isArray(raw))
        return raw.map(String);
    try {
        const parsed = JSON.parse(String(raw || '[]'));
        return Array.isArray(parsed) ? parsed.map(String) : [];
    }
    catch {
        return [];
    }
}
const FALLBACK_TAGLINE = {
    donasix3: 'Tayangan donasi live untuk acara penggalangan dana',
    'license-manager': 'API lisensi dan aktivasi perangkat untuk aplikasi Anda',
    releasehub: 'Update otomatis dan distribusi installer aplikasi desktop',
};
export function normalizeProduct(raw) {
    return {
        ...raw,
        price: Number(raw.price || 0),
        features: parseList(raw.features),
        screenshots: parseList(raw.screenshots),
        icon: raw.icon || null,
        tagline: raw.tagline || FALLBACK_TAGLINE[raw.slug] || '',
        publisher: raw.publisher || 'LeonXLab',
        download: raw.download || null,
        testModeEnabled: Boolean(raw.testModeEnabled),
    };
}
export function storeGroup(product) {
    if (Number(product.price || 0) <= 0)
        return 'app';
    return isSubscription(product) ? 'developer' : 'license';
}
export function isSubscription(product) {
    return product.platform === 'API' || product.category === 'SaaS';
}
export function useProducts() {
    const [products, setProducts] = useState(null);
    useEffect(() => {
        fetch('/api/products')
            .then((r) => (r.ok ? r.json() : []))
            .then((rows) => setProducts(rows.filter((p) => p.status === 'published').map(normalizeProduct)))
            .catch(() => setProducts([]));
    }, []);
    return products;
}
let configPromise = null;
export function useSiteConfig() {
    const [value, setValue] = useState({ csWhatsapp: '6285117571834' });
    useEffect(() => {
        configPromise ??= fetch('/api/config').then((r) => (r.ok ? r.json() : value)).catch(() => value);
        let alive = true;
        void configPromise.then((cfg) => { if (alive && cfg?.csWhatsapp)
            setValue(cfg); });
        return () => { alive = false; };
    }, []);
    return value;
}
/** Product icon uploaded by the admin; falls back to a neutral monogram tile. */
export function AppIcon({ product, size = 64, className = '' }) {
    const radius = Math.max(6, Math.round(size * 0.18));
    if (product.icon) {
        return _jsx("img", { src: product.icon, alt: "", width: size, height: size, className: `shrink-0 object-cover ${className}`, style: { width: size, height: size, borderRadius: radius } });
    }
    const letters = product.name.replace(/[^A-Za-z0-9 ]/g, '').split(/\s+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || '?';
    return (_jsx("span", { className: `inline-flex shrink-0 select-none items-center justify-center bg-[color:var(--brand-navy)] font-semibold text-[color:var(--brand-cyan)] ${className}`, style: { width: size, height: size, borderRadius: radius, fontSize: Math.round(size * 0.36) }, children: letters }));
}
function useSession() {
    const [phone, setPhone] = useState(null);
    useEffect(() => {
        fetch('/api/auth/me', { credentials: 'include' })
            .then((r) => (r.ok ? r.json() : null))
            .then((data) => setPhone(data?.user?.phone || null))
            .catch(() => setPhone(null));
    }, []);
    return phone;
}
const NAV = [
    { href: '/', label: 'Beranda', match: (p) => p === '/' },
    { href: '/store', label: 'Produk', match: (p) => p.startsWith('/store') || p.startsWith('/products') },
    { href: '/docs', label: 'Dokumentasi', match: (p) => p.startsWith('/docs') || p.startsWith('/console') },
    { href: '/status', label: 'Status', match: (p) => p.startsWith('/status') },
];
const DOCS = [
    { href: '/docs/license-manager', label: 'API Lisensi', note: 'License Manager' },
    { href: '/docs/releasehub', label: 'API Update & Installer', note: 'ReleaseHub' },
    { href: '/docs/otp', label: 'API OTP WhatsApp', note: 'LxOTP' },
    { href: '/docs/otp/panduan', label: 'Panduan OTP', note: 'Tanya-jawab pemakaian' },
    { href: '/console/releasehub', label: 'Konsol ReleaseHub', note: 'Kelola versi & file' },
    { href: '/console/otp', label: 'Konsol LxOTP', note: 'Saldo & kirim OTP' },
    { href: '/lxpay', label: 'LxPay Pembayaran', note: 'Masuk sebagai merchant LxPay' },
];
function DocsMenu({ active }) {
    const [open, setOpen] = useState(false);
    const ref = useRef(null);
    useEffect(() => {
        if (!open)
            return;
        const close = (event) => { if (!ref.current?.contains(event.target))
            setOpen(false); };
        document.addEventListener('mousedown', close);
        return () => document.removeEventListener('mousedown', close);
    }, [open]);
    return (_jsxs("div", { ref: ref, className: "relative", children: [_jsxs("button", { type: "button", onClick: () => setOpen(!open), "aria-expanded": open, className: `rounded px-3 py-1.5 text-sm transition-colors hover:bg-black/[0.04] ${active ? 'font-semibold' : ''}`, children: ["Dokumentasi ", _jsx("span", { className: "ml-0.5 text-[10px] text-[color:var(--ink-3)]", children: "\u25BE" })] }), open && (_jsx("div", { className: "absolute left-0 top-full z-50 mt-1 w-64 rounded-lg border border-[color:var(--line)] bg-white p-1 shadow-[0_8px_16px_rgba(0,0,0,0.14)]", children: DOCS.map((item) => (_jsxs("a", { href: item.href, className: "block rounded px-3 py-2 hover:bg-black/[0.04]", children: [_jsx("div", { className: "text-sm", children: item.label }), _jsx("div", { className: "text-xs text-[color:var(--ink-2)]", children: item.note })] }, item.href))) }))] }));
}
export function SiteHeader() {
    const phone = useSession();
    const [open, setOpen] = useState(false);
    const path = window.location.pathname;
    const [query, setQuery] = useState(() => new URLSearchParams(window.location.search).get('q') || '');
    const search = (event) => {
        event.preventDefault();
        window.location.href = query.trim() ? `/store?q=${encodeURIComponent(query.trim())}` : '/store';
    };
    return (_jsxs("header", { className: "sticky top-0 z-40 border-b border-[color:var(--line)] bg-[#f3f3f3]/95 backdrop-blur", children: [_jsxs("div", { className: "container-page flex h-14 items-center gap-4", children: [_jsxs("a", { href: "/", className: "flex shrink-0 items-center gap-2.5", children: [_jsx("img", { src: "/logo.png", alt: "", width: 28, height: 28, className: "rounded-md" }), _jsx("span", { className: "text-[15px] font-semibold", children: "LeonXLab" })] }), _jsx("nav", { className: "ml-2 hidden items-center gap-0.5 lg:flex", children: NAV.map((item) => item.href === '/docs'
                            ? _jsx(DocsMenu, { active: item.match(path) }, item.href)
                            : (_jsxs("a", { href: item.href, className: `relative rounded px-3 py-1.5 text-sm transition-colors hover:bg-black/[0.04] ${item.match(path) ? 'font-semibold' : ''}`, children: [item.label, item.match(path) && _jsx("span", { className: "absolute inset-x-3 -bottom-[9px] h-[3px] rounded-full bg-[color:var(--accent)]" })] }, item.href))) }), _jsx("form", { onSubmit: search, className: "mx-auto hidden w-full max-w-md md:block", children: _jsx("input", { value: query, onChange: (e) => setQuery(e.target.value), type: "search", placeholder: "Cari aplikasi dan layanan", className: "w-full rounded border border-[color:var(--line-strong)] bg-white/80 px-3 py-[6px] text-sm outline-none placeholder:text-[color:var(--ink-3)] focus:border-b-2 focus:border-b-[color:var(--accent)] focus:bg-white" }) }), _jsxs("div", { className: "ml-auto hidden shrink-0 items-center gap-1 md:flex", children: [_jsx("a", { href: "/orders", className: "btn-ghost", children: "Pesanan" }), _jsx("a", { href: "/account", className: "btn-outline", children: phone ? `0${phone.replace(/\D/g, '').replace(/^62/, '')}` : 'Masuk' })] }), _jsx("button", { className: "ml-auto rounded px-3 py-1.5 text-sm hover:bg-black/[0.04] md:hidden", onClick: () => setOpen(!open), "aria-expanded": open, children: open ? 'Tutup' : 'Menu' })] }), open && (_jsxs("nav", { className: "border-t border-[color:var(--line)] bg-white px-4 py-2 md:hidden", children: [_jsx("form", { onSubmit: search, className: "py-2", children: _jsx("input", { value: query, onChange: (e) => setQuery(e.target.value), type: "search", placeholder: "Cari aplikasi", className: "input" }) }), [...NAV.filter((n) => n.href !== '/docs'), ...DOCS, { href: '/orders', label: 'Pesanan' }, { href: '/account', label: phone ? 'Akun saya' : 'Masuk' }].map((item) => (_jsx("a", { href: item.href, className: "block rounded px-3 py-2.5 text-sm hover:bg-black/[0.04]", children: item.label }, item.href)))] }))] }));
}
export function SiteFooter() {
    const { csWhatsapp } = useSiteConfig();
    const columns = [
        { title: 'Produk', links: [
                { href: '/store?kategori=aplikasi', label: 'Aplikasi' },
                { href: '/store?kategori=lisensi', label: 'Lisensi Fabiola' },
                { href: '/store?kategori=developer', label: 'Layanan developer' },
                { href: '/store', label: 'Semua produk' },
            ] },
        { title: 'Developer', links: [
                { href: '/docs/license-manager', label: 'API Lisensi' },
                { href: '/docs/releasehub', label: 'API Update & Installer' },
                { href: '/docs/otp', label: 'API OTP' },
                { href: '/docs/otp/panduan', label: 'Panduan OTP' },
                { href: '/console/releasehub', label: 'Konsol ReleaseHub' },
                { href: '/status', label: 'Status layanan' },
            ] },
        { title: 'Dukungan', links: [
                { href: '/orders', label: 'Lacak pesanan' },
                { href: '/account', label: 'Akun & lisensi' },
                { href: `https://wa.me/${csWhatsapp}`, label: `WhatsApp CS ${localPhone(csWhatsapp)}`, external: true },
                { href: '/input', label: 'Fabiola Input App' },
            ] },
    ];
    return (_jsxs("footer", { className: "mt-16 border-t border-[color:var(--line)] bg-[#ebebeb]", children: [_jsxs("div", { className: "container-page grid gap-10 py-12 md:grid-cols-[1.3fr_repeat(3,1fr)]", children: [_jsxs("div", { children: [_jsxs("a", { href: "/", className: "flex items-center gap-2.5", children: [_jsx("img", { src: "/logo.png", alt: "", width: 32, height: 32, className: "rounded-md" }), _jsx("span", { className: "text-base font-semibold", children: "LeonXLab" })] }), _jsx("p", { className: "mt-3 max-w-xs text-[13px] leading-relaxed text-[color:var(--ink-2)]", children: "Aplikasi untuk acara dan layanan developer: lisensi, update, dan distribusi installer." })] }), columns.map((column) => (_jsxs("div", { children: [_jsx("div", { className: "text-[13px] font-semibold", children: column.title }), _jsx("ul", { className: "mt-3 space-y-2 text-[13px] text-[color:var(--ink-2)]", children: column.links.map((link) => (_jsx("li", { children: _jsx("a", { href: link.href, className: "hover:text-[color:var(--ink)] hover:underline", ...(link.external ? { target: '_blank', rel: 'noreferrer' } : {}), children: link.label }) }, link.href))) })] }, column.title)))] }), _jsx("div", { className: "border-t border-[color:var(--line-strong)]/60", children: _jsxs("div", { className: "container-page flex flex-wrap items-center justify-between gap-2 py-4 text-xs text-[color:var(--ink-2)]", children: [_jsxs("span", { children: ["\u00A9 ", new Date().getFullYear(), " LeonXLab. Hak cipta dilindungi undang-undang."] }), _jsx("span", { children: "Indonesia \u00B7 Rupiah (IDR)" })] }) })] }));
}
export function SiteLayout({ children }) {
    return (_jsxs("div", { className: "flex min-h-screen flex-col", children: [_jsx(SiteHeader, {}), _jsx("main", { className: "flex-1", children: children }), _jsx(SiteFooter, {}), window.location.pathname === '/' && _jsx(PromoVideoAd, {})] }));
}
/** Small "copy" button used for codes, keys and URLs. */
export function CopyButton({ value, label = 'Salin' }) {
    const [done, setDone] = useState(false);
    return (_jsx("button", { type: "button", className: "btn-outline shrink-0 px-3", onClick: () => void navigator.clipboard.writeText(value).then(() => { setDone(true); window.setTimeout(() => setDone(false), 1500); }), children: done ? 'Tersalin' : label }));
}
