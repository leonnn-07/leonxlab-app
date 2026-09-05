import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useState } from 'react';
import { formatCurrency } from '@shared/utils';
export function StorePage() {
    const [products, setProducts] = useState([]);
    const [loading, setLoading] = useState(true);
    useEffect(() => {
        async function loadProducts() {
            try {
                const response = await fetch('/api/products');
                if (!response.ok)
                    throw new Error('Failed to load products');
                const rows = await response.json();
                setProducts(rows.filter((product) => product.status !== 'archived'));
            }
            catch (error) {
                console.error(error);
                setProducts([]);
            }
            finally {
                setLoading(false);
            }
        }
        loadProducts();
    }, []);
    return (_jsx("main", { className: "min-h-screen bg-slate-950 px-6 py-10 text-slate-100", children: _jsxs("div", { className: "mx-auto max-w-6xl", children: [_jsxs("header", { className: "mb-8 flex items-center justify-between", children: [_jsxs("div", { children: [_jsx("p", { className: "text-xs uppercase tracking-[0.25em] text-cyan-400", children: "Store" }), _jsx("h1", { className: "mt-2 text-3xl font-bold", children: "Products" })] }), _jsx("a", { href: "/", className: "rounded border border-slate-700 px-3 py-2 text-sm", children: "Back home" })] }), loading ? (_jsx("div", { className: "rounded-2xl border border-slate-800 bg-slate-900 p-8 text-slate-300", children: "Loading products..." })) : products.length === 0 ? (_jsx("div", { className: "rounded-2xl border border-slate-800 bg-slate-900 p-8 text-slate-300", children: "No products available yet. Please check the API seed or product database." })) : (_jsx("div", { className: "grid gap-6 md:grid-cols-3", children: products.map((product) => (_jsxs("article", { className: "rounded-2xl border border-slate-800 bg-slate-900 p-5", children: [_jsx("p", { className: "text-xs uppercase tracking-[0.2em] text-cyan-400", children: product.category }), _jsx("h2", { className: "mt-3 text-2xl font-semibold", children: product.name }), _jsxs("p", { className: "mt-2 text-xs uppercase tracking-[0.12em] text-slate-500", children: [product.platform, " \u2022 ", product.version] }), _jsx("p", { className: "mt-4 text-sm text-slate-300", children: product.description }), _jsx("p", { className: "mt-2 text-sm font-semibold text-cyan-300", children: "IDR 500.000 / bulan | IDR 1.000.000 / tahun" }), _jsxs("div", { className: "mt-6 flex items-center justify-between", children: [_jsx("span", { className: "text-xl font-bold text-white", children: formatCurrency(product.price) }), _jsx("a", { href: `/products/${product.slug}`, className: "rounded bg-cyan-500 px-3 py-2 text-sm font-semibold text-slate-950", children: "View product" })] })] }, product.slug))) }))] }) }));
}
