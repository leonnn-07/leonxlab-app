import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useMemo, useState } from 'react';
import { SiteLayout, storeGroup, useProducts } from '../components/site';
import { ProductTile } from './HomePage';
const FILTERS = [
    { id: 'semua', label: 'Semua', group: null },
    { id: 'lisensi', label: 'Lisensi', group: 'license' },
    { id: 'aplikasi', label: 'Aplikasi', group: 'app' },
    { id: 'developer', label: 'Layanan developer', group: 'developer' },
];
export function StorePage() {
    const products = useProducts();
    const params = new URLSearchParams(window.location.search);
    const query = (params.get('q') || '').trim().toLowerCase();
    const [filter, setFilter] = useState(() => (FILTERS.find((f) => f.id === params.get('kategori'))?.id || 'semua'));
    const filtered = useMemo(() => (products || []).filter((p) => {
        const group = FILTERS.find((f) => f.id === filter)?.group;
        if (group && storeGroup(p) !== group)
            return false;
        return !query || `${p.name} ${p.tagline} ${p.description} ${p.category}`.toLowerCase().includes(query);
    }), [products, filter, query]);
    return (_jsx(SiteLayout, { children: _jsxs("div", { className: "container-page py-8", children: [_jsx("h1", { className: "text-2xl font-semibold", children: query ? `Hasil untuk "${params.get('q')}"` : 'Produk' }), _jsx("div", { className: "mt-4 flex flex-wrap gap-2", children: FILTERS.map((item) => (_jsx("button", { type: "button", onClick: () => setFilter(item.id), className: `rounded-full border px-3.5 py-1 text-[13px] transition-colors ${filter === item.id ? 'border-[color:var(--accent)] bg-[color:var(--accent)] text-white' : 'border-[color:var(--line-strong)] bg-white hover:bg-[#f9f9f9]'}`, children: item.label }, item.id))) }), _jsxs("div", { className: "mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5", children: [products === null && [0, 1, 2].map((i) => _jsx("div", { className: "h-60 animate-pulse rounded-lg bg-[#e6e6e6]" }, i)), filtered.map((product) => _jsx(ProductTile, { product: product }, product.id))] }), products && filtered.length === 0 && (_jsxs("div", { className: "card mt-2 p-10 text-center", children: [_jsx("div", { className: "font-semibold", children: "Tidak ada yang cocok" }), _jsxs("p", { className: "mt-1 text-[13px] text-[color:var(--ink-2)]", children: ["Coba kata kunci lain atau ", _jsx("a", { href: "/store", className: "link", children: "lihat semua aplikasi" }), "."] })] }))] }) }));
}
