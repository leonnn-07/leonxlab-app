import { useMemo, useState } from 'react';
import { SiteLayout, storeGroup, useProducts } from '../components/site';
import { ProductTile } from './HomePage';

const FILTERS = [
  { id: 'semua', label: 'Semua', group: null },
  { id: 'lisensi', label: 'Lisensi', group: 'license' },
  { id: 'aplikasi', label: 'Aplikasi', group: 'app' },
  { id: 'developer', label: 'Layanan developer', group: 'developer' },
] as const;

export function StorePage() {
  const products = useProducts();
  const params = new URLSearchParams(window.location.search);
  const query = (params.get('q') || '').trim().toLowerCase();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>(() => (FILTERS.find((f) => f.id === params.get('kategori'))?.id || 'semua'));
  const filtered = useMemo(() => (products || []).filter((p) => {
    const group = FILTERS.find((f) => f.id === filter)?.group;
    if (group && storeGroup(p) !== group) return false;
    return !query || `${p.name} ${p.tagline} ${p.description} ${p.category}`.toLowerCase().includes(query);
  }), [products, filter, query]);

  return (
    <SiteLayout>
      <div className="container-page py-8">
        <h1 className="text-2xl font-semibold">{query ? `Hasil untuk "${params.get('q')}"` : 'Produk'}</h1>
        <div className="mt-4 flex flex-wrap gap-2">
          {FILTERS.map((item) => (
            <button key={item.id} type="button" onClick={() => setFilter(item.id)}
              className={`rounded-full border px-3.5 py-1 text-[13px] transition-colors ${filter === item.id ? 'border-[color:var(--accent)] bg-[color:var(--accent)] text-white' : 'border-[color:var(--line-strong)] bg-white hover:bg-[#f9f9f9]'}`}>
              {item.label}
            </button>
          ))}
        </div>
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {products === null && [0, 1, 2].map((i) => <div key={i} className="h-60 animate-pulse rounded-lg bg-[#e6e6e6]" />)}
          {filtered.map((product) => <ProductTile key={product.id} product={product} />)}
        </div>
        {products && filtered.length === 0 && (
          <div className="card mt-2 p-10 text-center">
            <div className="font-semibold">Tidak ada yang cocok</div>
            <p className="mt-1 text-[13px] text-[color:var(--ink-2)]">Coba kata kunci lain atau <a href="/store" className="link">lihat semua aplikasi</a>.</p>
          </div>
        )}
      </div>
    </SiteLayout>
  );
}
