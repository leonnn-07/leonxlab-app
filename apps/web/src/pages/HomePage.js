import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useState } from 'react';
import { AppIcon, SiteLayout, priceLabel, storeGroup, useProducts } from '../components/site';
export function ProductTile({ product }) {
    return (_jsxs("a", { href: `/products/${product.slug}`, className: "card card-hover flex flex-col p-4", children: [_jsx(AppIcon, { product: product, size: 64 }), _jsx("div", { className: "mt-4 line-clamp-1 font-semibold", children: product.name }), _jsx("div", { className: "line-clamp-1 text-[13px] text-[color:var(--ink-2)]", children: product.category }), _jsx("div", { className: "mt-3 line-clamp-2 min-h-[2.6em] text-[13px] text-[color:var(--ink-2)]", children: product.tagline }), _jsx("div", { className: "mt-4 text-[13px] font-semibold", children: priceLabel(product) })] }));
}
function Spotlight({ products }) {
    const [index, setIndex] = useState(0);
    useEffect(() => {
        if (products.length < 2)
            return;
        const timer = window.setInterval(() => setIndex((i) => (i + 1) % products.length), 8000);
        return () => window.clearInterval(timer);
    }, [products.length]);
    const product = products[index % products.length];
    if (!product)
        return null;
    const shot = product.screenshots[0];
    return (_jsxs("section", { className: "relative overflow-hidden rounded-lg bg-[color:var(--brand-navy)] text-white", children: [shot && _jsx("img", { src: shot, alt: "", className: "absolute inset-y-0 right-0 hidden h-full w-[62%] object-cover md:block" }), shot && _jsx("div", { className: "absolute inset-0 hidden bg-gradient-to-r from-[color:var(--brand-navy)] from-40% to-transparent md:block" }), _jsxs("div", { className: "relative flex min-h-[300px] flex-col justify-end p-6 sm:p-10 md:max-w-[50%]", children: [_jsx(AppIcon, { product: product, size: 56, className: "ring-1 ring-white/15" }), _jsx("h1", { className: "mt-5 text-3xl font-semibold leading-tight sm:text-4xl", children: product.name }), _jsx("p", { className: "mt-2 text-[15px] text-white/80", children: product.tagline }), _jsxs("div", { className: "mt-6 flex flex-wrap items-center gap-3", children: [_jsx("a", { href: `/products/${product.slug}`, className: "btn rounded bg-white px-5 text-[#1b1b1b] hover:bg-white/90", children: "Lihat detail" }), _jsx("span", { className: "text-sm text-white/80", children: priceLabel(product) })] })] }), products.length > 1 && (_jsx("div", { className: "absolute bottom-4 right-4 flex gap-1.5", children: products.map((p, i) => (_jsx("button", { type: "button", "aria-label": p.name, onClick: () => setIndex(i), className: `h-1.5 rounded-full transition-all ${i === index % products.length ? 'w-6 bg-white' : 'w-1.5 bg-white/40 hover:bg-white/70'}` }, p.id))) }))] }));
}
function Row({ title, href, products }) {
    if (!products.length)
        return null;
    return (_jsxs("section", { className: "mt-10", children: [_jsxs("div", { className: "mb-3 flex items-baseline justify-between", children: [_jsx("h2", { className: "section-title", children: title }), href && _jsx("a", { href: href, className: "link text-sm", children: "Lihat semua" })] }), _jsx("div", { className: "grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5", children: products.map((product) => _jsx(ProductTile, { product: product }, product.id)) })] }));
}
export function HomePage() {
    const products = useProducts();
    const of = (group) => (products || []).filter((p) => storeGroup(p) === group);
    return (_jsx(SiteLayout, { children: _jsxs("div", { className: "container-page pt-6", children: [products === null
                    ? _jsx("div", { className: "h-[300px] animate-pulse rounded-lg bg-[#e6e6e6]" })
                    : _jsx(Spotlight, { products: products }), _jsx(Row, { title: "Lisensi", href: "/store?kategori=lisensi", products: of('license') }), _jsx(Row, { title: "Aplikasi", href: "/store?kategori=aplikasi", products: of('app') }), _jsx(Row, { title: "Layanan untuk developer", href: "/store?kategori=developer", products: of('developer') }), _jsxs("section", { className: "mt-10 grid gap-3 md:grid-cols-2", children: [_jsxs("a", { href: "/docs/license-manager", className: "card card-hover p-5", children: [_jsx("div", { className: "eyebrow", children: "Dokumentasi" }), _jsx("div", { className: "mt-1 text-base font-semibold", children: "API Lisensi" }), _jsx("p", { className: "mt-1 text-[13px] text-[color:var(--ink-2)]", children: "Buat kode lisensi, batasi perangkat, dan validasi aplikasi Anda secara online maupun offline." })] }), _jsxs("a", { href: "/docs/releasehub", className: "card card-hover p-5", children: [_jsx("div", { className: "eyebrow", children: "Dokumentasi" }), _jsx("div", { className: "mt-1 text-base font-semibold", children: "API Update & Installer" }), _jsx("p", { className: "mt-1 text-[13px] text-[color:var(--ink-2)]", children: "Cek versi terbaru, ambil catatan perubahan, dan unduh silent installer dari aplikasi Anda." })] })] })] }) }));
}
