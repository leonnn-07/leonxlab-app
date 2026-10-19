import { useEffect, useState } from 'react';
import { formatCurrency } from '@shared/utils';

type Product = {
  id: string;
  slug: string;
  name: string;
  category: string;
  description: string;
  price: number;
  screenshots?: string[] | string;
  platform: string;
  version: string;
  status?: string;
};

export function StorePage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadProducts() {
      try {
        const response = await fetch('/api/products');
        if (!response.ok) throw new Error('Failed to load products');
        const rows = await response.json();
        setProducts(rows.filter((product: Product) => product.status !== 'archived'));
      } catch (error) {
        console.error(error);
        setProducts([]);
      } finally {
        setLoading(false);
      }
    }

    loadProducts();
  }, []);

  return (
    <main className="min-h-screen bg-slate-950 px-6 py-10 text-slate-100">
      <div className="mx-auto max-w-6xl">
        <header className="mb-8 flex items-center justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.25em] text-cyan-400">Store</p>
            <h1 className="mt-2 text-3xl font-bold">Products</h1>
          </div>
          <a href="/" className="rounded border border-slate-700 px-3 py-2 text-sm">Back home</a>
        </header>

        {loading ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-8 text-slate-300">Loading products...</div>
        ) : products.length === 0 ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-8 text-slate-300">
            No products available yet. Please check the API seed or product database.
          </div>
        ) : (
          <div className="grid gap-6 md:grid-cols-3">
            {products.map((product) => (
              <article key={product.slug} className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
                <p className="text-xs uppercase tracking-[0.2em] text-cyan-400">{product.category}</p>
                <h2 className="mt-3 text-2xl font-semibold">{product.name}</h2>
                <p className="mt-2 text-xs uppercase tracking-[0.12em] text-slate-500">{product.platform} • {product.version}</p>
                <p className="mt-4 text-sm text-slate-300">{product.description}</p>
                <p className="mt-2 text-sm font-semibold text-cyan-300">Mulai {formatCurrency(Number(product.price || 0))} / bulan</p>
                <div className="mt-6 flex items-center justify-between">
                  <span className="text-xl font-bold text-white">{formatCurrency(product.price)}</span>
                  <a href={`/products/${product.slug}`} className="rounded bg-cyan-500 px-3 py-2 text-sm font-semibold text-slate-950">View product</a>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
