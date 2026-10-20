import { useEffect, useState } from 'react';
import { AppIcon, SiteLayout, isSubscription, rupiah, useProducts, type Product } from '../components/site';

export function ProductTile({ product }: { product: Product }) {
  return (
    <a href={`/products/${product.slug}`} className="card card-hover flex flex-col p-4">
      <AppIcon product={product} size={64} />
      <div className="mt-4 line-clamp-1 font-semibold">{product.name}</div>
      <div className="line-clamp-1 text-[13px] text-[color:var(--ink-2)]">{product.category}</div>
      <div className="mt-3 line-clamp-2 min-h-[2.6em] text-[13px] text-[color:var(--ink-2)]">{product.tagline}</div>
      <div className="mt-4 text-[13px] font-semibold">
        {product.price > 0 ? <>{rupiah(product.price)}{isSubscription(product) ? <span className="font-normal text-[color:var(--ink-2)]"> /bulan</span> : null}</> : 'Gratis'}
      </div>
    </a>
  );
}

function Spotlight({ products }: { products: Product[] }) {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (products.length < 2) return;
    const timer = window.setInterval(() => setIndex((i) => (i + 1) % products.length), 8000);
    return () => window.clearInterval(timer);
  }, [products.length]);
  const product = products[index % products.length];
  if (!product) return null;
  const shot = product.screenshots[0];
  return (
    <section className="relative overflow-hidden rounded-lg bg-[color:var(--brand-navy)] text-white">
      {shot && <img src={shot} alt="" className="absolute inset-y-0 right-0 hidden h-full w-[62%] object-cover md:block" />}
      {shot && <div className="absolute inset-0 hidden bg-gradient-to-r from-[color:var(--brand-navy)] from-40% to-transparent md:block" />}
      <div className="relative flex min-h-[300px] flex-col justify-end p-6 sm:p-10 md:max-w-[50%]">
        <AppIcon product={product} size={56} className="ring-1 ring-white/15" />
        <h1 className="mt-5 text-3xl font-semibold leading-tight sm:text-4xl">{product.name}</h1>
        <p className="mt-2 text-[15px] text-white/80">{product.tagline}</p>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <a href={`/products/${product.slug}`} className="btn rounded bg-white px-5 text-[#1b1b1b] hover:bg-white/90">Lihat detail</a>
          <span className="text-sm text-white/80">{rupiah(product.price)}{isSubscription(product) ? ' /bulan' : ''}</span>
        </div>
      </div>
      {products.length > 1 && (
        <div className="absolute bottom-4 right-4 flex gap-1.5">
          {products.map((p, i) => (
            <button key={p.id} type="button" aria-label={p.name} onClick={() => setIndex(i)}
              className={`h-1.5 rounded-full transition-all ${i === index % products.length ? 'w-6 bg-white' : 'w-1.5 bg-white/40 hover:bg-white/70'}`} />
          ))}
        </div>
      )}
    </section>
  );
}

function Row({ title, href, products }: { title: string; href?: string; products: Product[] }) {
  if (!products.length) return null;
  return (
    <section className="mt-10">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="section-title">{title}</h2>
        {href && <a href={href} className="link text-sm">Lihat semua</a>}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {products.map((product) => <ProductTile key={product.id} product={product} />)}
      </div>
    </section>
  );
}

export function HomePage() {
  const products = useProducts();
  const apps = (products || []).filter((p) => !isSubscription(p));
  const services = (products || []).filter((p) => isSubscription(p));
  return (
    <SiteLayout>
      <div className="container-page pt-6">
        {products === null
          ? <div className="h-[300px] animate-pulse rounded-lg bg-[#e6e6e6]" />
          : <Spotlight products={products} />}

        <Row title="Aplikasi" href="/store" products={apps} />
        <Row title="Layanan untuk developer" href="/store?kategori=developer" products={services} />

        <section className="mt-10 grid gap-3 md:grid-cols-2">
          <a href="/docs/license-manager" className="card card-hover p-5">
            <div className="eyebrow">Dokumentasi</div>
            <div className="mt-1 text-base font-semibold">API Lisensi</div>
            <p className="mt-1 text-[13px] text-[color:var(--ink-2)]">Buat kode lisensi, batasi perangkat, dan validasi aplikasi Anda secara online maupun offline.</p>
          </a>
          <a href="/docs/releasehub" className="card card-hover p-5">
            <div className="eyebrow">Dokumentasi</div>
            <div className="mt-1 text-base font-semibold">API Update & Installer</div>
            <p className="mt-1 text-[13px] text-[color:var(--ink-2)]">Cek versi terbaru, ambil catatan perubahan, dan unduh silent installer dari aplikasi Anda.</p>
          </a>
        </section>
      </div>
    </SiteLayout>
  );
}
