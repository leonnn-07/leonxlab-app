import { useEffect, useState } from 'react';
import { formatCurrency } from '@shared/utils';

type Product = {
  slug: string;
  name: string;
  category: string;
  description: string;
  price: number;
  platform: string;
};

export function HomePage() {
  const [phone, setPhone] = useState<string | null>(() => localStorage.getItem('leonxlab_phone'));
  const [products, setProducts] = useState<Product[]>([]);

  useEffect(() => {
    const token = localStorage.getItem('leonxlab_token');
    fetch('/api/auth/me', {
      credentials: 'include',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    })
      .then(async (response) => response.ok ? response.json() : null)
      .then((data) => {
        const nextPhone = data?.user?.phone || null;
        setPhone(nextPhone);
        if (nextPhone) localStorage.setItem('leonxlab_phone', nextPhone);
      })
      .catch(() => setPhone(null));
  }, []);

  useEffect(() => {
    fetch('/api/products')
      .then((response) => response.ok ? response.json() : [])
      .then((rows: Product[]) => setProducts(rows.filter((product) => product.category && product.price >= 0).slice(0, 3)))
      .catch(() => setProducts([]));
  }, []);

  return (
    <main className="page-shell pt-24 sm:pt-28">
      <div className="page-panel overflow-hidden p-0 sm:p-0">
        <header className="flex items-center justify-between border-b border-slate-800/80 px-4 py-4 sm:px-8">
          <div className="flex items-center gap-3">
            <span className="brand-mark text-lg sm:text-2xl">
              LEONXLAB<span className="app">.app</span>
            </span>
          </div>

          <nav className="hidden items-center gap-6 text-sm text-slate-300 md:flex">
            <a href="/" className="transition hover:text-cyan-300">Home</a>
            <a href="/store" className="transition hover:text-cyan-300">Store</a>
            <a href="/orders" className="transition hover:text-cyan-300">Order</a>
            <a href="/account" className="transition hover:text-cyan-300">{phone ? 'Akun' : 'Akun'}</a>
            <a href={phone ? '/account' : '/admin'} className="secondary-btn px-4 py-2">{phone || 'Login'}</a>
          </nav>
        </header>

        <section className="relative overflow-hidden bg-gradient-to-r from-[#0b1220] via-[#111827] to-[#0e7490]">
          <div className="absolute inset-y-0 left-0 w-full bg-[radial-gradient(circle_at_20%_20%,rgba(125,211,252,0.22),transparent_25%),radial-gradient(circle_at_80%_30%,rgba(192,132,252,0.18),transparent_24%)]" />

          <div className="relative grid items-center gap-8 px-4 pb-8 pt-8 md:px-8 lg:grid-cols-[1.1fr_0.9fr] lg:gap-10 lg:px-12 lg:pb-12 lg:pt-10">
            <div className="text-center lg:text-left">
              <p className="mb-4 inline-flex rounded-full border border-cyan-400/30 bg-cyan-400/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.24em] text-cyan-200">
                Digital Innovation Systems
              </p>

              <h1 className="text-4xl font-black leading-none tracking-[-0.06em] text-white sm:text-5xl lg:text-7xl">
                DIGITAL
                <span className="mt-2 block text-cyan-300">INNOVATION</span>
                <span className="mt-2 block text-violet-300">SYSTEMS</span>
              </h1>

              <p className="mt-5 max-w-xl text-base leading-7 text-slate-200 sm:text-lg">
                Develop, deploy, and support modern business systems with one integrated stack for products, licenses, and customer operations.
              </p>

              <div className="mt-7 flex flex-col items-center gap-4 sm:flex-row lg:items-start">
                <a href="/store" className="primary-btn px-6 py-3 text-sm sm:px-8 sm:text-base">
                  Explore Solutions
                </a>
                <a href={phone ? '/account' : '/admin'} className="secondary-btn px-6 py-3 text-sm sm:px-8 sm:text-base">
                  {phone || 'Login'}
                </a>
              </div>
            </div>

            <div className="relative">
              <div className="page-card relative overflow-hidden border border-slate-700/80 bg-slate-900/70 p-4 sm:p-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  {(products.length ? products.slice(0, 2) : [{ name: 'Memuat katalog', category: 'Digital products', description: 'Katalog sedang disiapkan.', price: 0, platform: 'Web', slug: '' }]).map((product) => (
                    <a key={product.slug || product.name} href={product.slug ? `/products/${product.slug}` : '/store'} className="rounded-2xl border border-slate-700 bg-slate-950/80 p-4 transition hover:border-cyan-400/60">
                      <p className="text-[10px] uppercase tracking-[0.22em] text-cyan-300">{product.category}</p>
                      <h2 className="mt-3 text-2xl font-black text-white">{product.name}</h2>
                      <p className="mt-2 text-sm text-slate-300">{product.description}</p>
                      {product.price > 0 && <p className="mt-3 text-sm font-semibold text-cyan-300">Mulai {formatCurrency(product.price)}</p>}
                    </a>
                  ))}
                  <div className="rounded-2xl border border-slate-700 bg-slate-950/80 p-4 sm:col-span-2">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-[10px] uppercase tracking-[0.22em] text-slate-400">Status</p>
                        <p className="mt-2 text-lg font-bold text-emerald-300">Katalog online</p>
                      </div>
                      <span className="inline-flex h-3 w-3 rounded-full bg-emerald-400 shadow-[0_0_18px_rgba(52,211,153,0.9)]" />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
