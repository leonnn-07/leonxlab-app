import { ArrowRight, BadgeCheck, Clock3, CreditCard, MessageCircle, QrCode, ShieldCheck, Zap } from 'lucide-react';
import { PRODUCT_META, ProductIcon, SiteLayout, rupiah, useProducts, type Product } from '../components/site';

function ProductCard({ product }: { product: Product }) {
  const meta = PRODUCT_META[product.slug];
  return (
    <a href={`/products/${product.slug}`} className="card card-hover flex flex-col p-6">
      <div className="flex items-start justify-between gap-4">
        <ProductIcon slug={product.slug} size="lg" />
        <span className="badge bg-slate-100 text-slate-600">{product.platform}</span>
      </div>
      <h3 className="mt-5 text-xl font-bold">{product.name}</h3>
      <p className="mt-1 text-sm font-medium text-blue-600">{meta?.tagline || product.category}</p>
      <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-slate-600">{product.description}</p>
      <ul className="mt-4 space-y-1.5 text-sm text-slate-600">
        {product.features.slice(0, 4).map((feature) => (
          <li key={feature} className="flex items-center gap-2"><BadgeCheck className="h-4 w-4 shrink-0 text-emerald-500" />{feature}</li>
        ))}
      </ul>
      <div className="mt-auto flex items-end justify-between pt-6">
        <div>
          <div className="text-xs text-slate-500">Mulai dari</div>
          <div className="text-2xl font-extrabold">{rupiah(product.price)}<span className="text-sm font-medium text-slate-500">{meta?.unit || ''}</span></div>
        </div>
        <span className="btn-primary">Lihat <ArrowRight className="h-4 w-4" /></span>
      </div>
    </a>
  );
}

export function HomePage() {
  const products = useProducts();
  return (
    <SiteLayout>
      <section className="relative overflow-hidden border-b border-slate-200 bg-gradient-to-b from-blue-50 via-white to-white">
        <div className="pointer-events-none absolute -right-32 -top-32 h-96 w-96 rounded-full bg-blue-200/50 blur-3xl" />
        <div className="pointer-events-none absolute -left-20 top-40 h-72 w-72 rounded-full bg-amber-100/70 blur-3xl" />
        <div className="container-page relative grid items-center gap-12 py-16 md:grid-cols-[1.1fr_0.9fr] md:py-24">
          <div>
            <span className="badge bg-white text-blue-700 shadow-sm ring-1 ring-blue-100"><Zap className="h-3.5 w-3.5" /> Lisensi aktif otomatis setelah bayar</span>
            <h1 className="mt-5 text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">
              Software & lisensi digital,<br /><span className="text-blue-600">siap dipakai hari ini.</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-slate-600">
              DonasiX3 untuk tayangan donasi acara dan License Manager untuk mengunci aplikasi Anda. Bayar dengan QRIS, kode dikirim otomatis ke WhatsApp.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href="/store" className="btn-primary btn-lg">Lihat Produk <ArrowRight className="h-5 w-5" /></a>
              <a href="/docs/license-manager" className="btn-outline btn-lg">Dokumentasi API</a>
            </div>
            <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-500">
              <span className="flex items-center gap-2"><QrCode className="h-4 w-4 text-blue-600" /> QRIS semua e-wallet & m-banking</span>
              <span className="flex items-center gap-2"><MessageCircle className="h-4 w-4 text-emerald-600" /> Kode via WhatsApp</span>
            </div>
          </div>
          <div className="card relative p-6 shadow-xl shadow-blue-100">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-500">Ringkasan pesanan</span>
              <span className="badge bg-emerald-50 text-emerald-700">Lunas</span>
            </div>
            <div className="mt-5 flex items-center gap-4">
              <ProductIcon slug="donasix3" size="lg" />
              <div>
                <div className="font-bold">DonasiX3 · 1 Bulan</div>
                <div className="text-sm text-slate-500">Makan Malam Penggalangan Dana</div>
              </div>
            </div>
            <div className="mt-6 rounded-xl border border-dashed border-blue-200 bg-blue-50/60 p-4 text-center">
              <div className="text-xs font-semibold uppercase tracking-wider text-blue-600">Kode lisensi</div>
              <div className="mt-1 font-mono text-xl font-bold tracking-widest">K7P4-9X2M-Q8HF-3T6W-8R2N</div>
            </div>
            <div className="mt-5 grid grid-cols-3 gap-3 text-center text-xs text-slate-500">
              <div className="rounded-xl bg-slate-50 p-3"><CreditCard className="mx-auto mb-1 h-4 w-4 text-slate-700" />Bayar QRIS</div>
              <div className="rounded-xl bg-slate-50 p-3"><Clock3 className="mx-auto mb-1 h-4 w-4 text-slate-700" />± 10 detik</div>
              <div className="rounded-xl bg-slate-50 p-3"><ShieldCheck className="mx-auto mb-1 h-4 w-4 text-slate-700" />Lisensi aktif</div>
            </div>
          </div>
        </div>
      </section>

      <section className="container-page py-16">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="eyebrow">Produk</div>
            <h2 className="mt-2 text-3xl font-extrabold tracking-tight">Pilih yang Anda butuhkan</h2>
          </div>
          <a href="/store" className="btn-ghost">Semua produk <ArrowRight className="h-4 w-4" /></a>
        </div>
        <div className="mt-8 grid gap-6 md:grid-cols-2">
          {products === null && [0, 1].map((i) => <div key={i} className="card h-80 animate-pulse bg-slate-100" />)}
          {products?.map((product) => <ProductCard key={product.id} product={product} />)}
        </div>
      </section>

      <section className="border-y border-slate-200 bg-white">
        <div className="container-page py-16">
          <div className="eyebrow">Cara membeli</div>
          <h2 className="mt-2 text-3xl font-extrabold tracking-tight">Tiga langkah, tanpa menunggu admin</h2>
          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {[
              { n: '1', title: 'Pilih paket', text: 'Isi nama acara atau aplikasi dan nomor WhatsApp Anda.' },
              { n: '2', title: 'Bayar dengan QRIS', text: 'Scan dari e-wallet atau m-banking mana pun. Status terkonfirmasi otomatis.' },
              { n: '3', title: 'Lisensi langsung aktif', text: 'Kode lisensi atau API key tampil di halaman pesanan dan terkirim ke WhatsApp.' },
            ].map((step) => (
              <div key={step.n} className="rounded-2xl bg-slate-50 p-6">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-600 font-bold text-white">{step.n}</span>
                <h3 className="mt-4 text-lg font-bold">{step.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{step.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="container-page py-16">
        <div className="eyebrow">Pertanyaan umum</div>
        <h2 className="mt-2 text-3xl font-extrabold tracking-tight">FAQ</h2>
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          {[
            ['Berapa lama lisensi aktif setelah bayar?', 'Biasanya kurang dari 10 detik setelah pembayaran QRIS berhasil. Halaman pesanan diperbarui otomatis.'],
            ['Apakah bisa dipakai tanpa internet?', 'DonasiX3 tetap berjalan offline setelah aktivasi. Kode offline juga tersedia di halaman pesanan.'],
            ['Berapa perangkat per lisensi?', 'DonasiX3 bisa diaktifkan di 3 perangkat. Batas perangkat License Manager Anda atur sendiri per lisensi.'],
            ['Bagaimana jika QR tidak bisa dibayar?', 'Gunakan tombol GoPay QRIS cadangan di halaman pesanan atau hubungi kami via WhatsApp.'],
          ].map(([q, a]) => (
            <details key={q} className="card group p-5">
              <summary className="cursor-pointer list-none font-semibold marker:hidden">{q}</summary>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">{a}</p>
            </details>
          ))}
        </div>
      </section>
    </SiteLayout>
  );
}
