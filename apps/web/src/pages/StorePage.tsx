import { useMemo, useState } from 'react';
import { ArrowRight, BadgeCheck, Search } from 'lucide-react';
import { PRODUCT_META, ProductIcon, SiteLayout, rupiah, useProducts } from '../components/site';

export function StorePage() {
  const products = useProducts();
  const [query, setQuery] = useState('');
  const filtered = useMemo(
    () => (products || []).filter((p) => `${p.name} ${p.description} ${p.category}`.toLowerCase().includes(query.toLowerCase())),
    [products, query],
  );
  return (
    <SiteLayout>
      <section className="border-b border-slate-200 bg-white">
        <div className="container-page py-10">
          <div className="eyebrow">Katalog</div>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight">Produk digital LeonXLab</h1>
          <p className="mt-2 text-slate-600">Semua produk aktif otomatis setelah pembayaran QRIS.</p>
          <div className="mt-6 flex max-w-md items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 focus-within:border-blue-500 focus-within:ring-4 focus-within:ring-blue-100">
            <Search className="h-4 w-4 text-slate-400" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cari produk" className="w-full bg-transparent py-2.5 outline-none" />
          </div>
        </div>
      </section>
      <section className="container-page py-10">
        {products === null && <div className="grid gap-6 md:grid-cols-2">{[0, 1].map((i) => <div key={i} className="card h-72 animate-pulse bg-slate-100" />)}</div>}
        {products && filtered.length === 0 && <div className="card p-10 text-center text-slate-500">Produk tidak ditemukan.</div>}
        <div className="grid gap-6 md:grid-cols-2">
          {filtered.map((product) => (
            <a key={product.id} href={`/products/${product.slug}`} className="card card-hover flex gap-5 p-6">
              <ProductIcon slug={product.slug} size="lg" />
              <div className="flex min-w-0 flex-1 flex-col">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-bold">{product.name}</h2>
                  <span className="badge bg-slate-100 text-slate-600">{product.category}</span>
                </div>
                <p className="mt-1 text-sm text-slate-600">{PRODUCT_META[product.slug]?.tagline || product.description}</p>
                <ul className="mt-3 grid gap-1 text-sm text-slate-600 sm:grid-cols-2">
                  {product.features.slice(0, 4).map((f) => <li key={f} className="flex items-center gap-1.5"><BadgeCheck className="h-3.5 w-3.5 shrink-0 text-emerald-500" /><span className="truncate">{f}</span></li>)}
                </ul>
                <div className="mt-5 flex items-center justify-between">
                  <div className="text-xl font-extrabold">{rupiah(product.price)}<span className="text-sm font-medium text-slate-500">/bulan</span></div>
                  <span className="inline-flex items-center gap-1 text-sm font-semibold text-blue-600">Detail <ArrowRight className="h-4 w-4" /></span>
                </div>
              </div>
            </a>
          ))}
        </div>
      </section>
    </SiteLayout>
  );
}
