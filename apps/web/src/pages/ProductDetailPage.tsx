import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowRight, BadgeCheck, CalendarRange, CircleAlert, Gift, PackageSearch, ShieldCheck, Sparkles, Store } from 'lucide-react';

type Product = {
  id: string;
  slug: string;
  name: string;
  category: string;
  price: number;
  description: string;
  features: string[];
  platform: string;
  version: string;
  emoji: string;
  screenshots?: string[];
  testModeEnabled?: boolean | number;
};

function rupiah(n: number) {
  return 'Rp ' + n.toLocaleString('id-ID');
}

function normalizeWA(raw: string) {
  const d = String(raw).replace(/\D/g, '');
  if (d.startsWith('62')) return d;
  if (d.startsWith('0')) return `62${d.slice(1)}`;
  if (d.startsWith('8')) return `62${d}`;
  return d;
}

type Plan = { id: 'monthly' | 'yearly' | 'trial'; label: string; days: number; price: number; trial: boolean };

export function ProductDetailPage() {
  const { slug = 'donasix3' } = useParams();
  const navigate = useNavigate();
  const [product, setProduct] = useState<Product | null>(null);
  const [loadingProduct, setLoadingProduct] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [organizer, setOrganizer] = useState('');
  const [plans, setPlans] = useState<Plan[]>([]);
  const [licensePlan, setLicensePlan] = useState<Plan['id']>('monthly');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [phone, setPhone] = useState(() => localStorage.getItem('leonxlab_phone') || '');
  const [screenshotIndex, setScreenshotIndex] = useState(0);

  useEffect(() => {
    async function loadProduct() {
      try {
        const response = await fetch(`/api/products/${slug}`);
        if (!response.ok) throw new Error('Product not found');
        const json = await response.json();
        const features = Array.isArray(json.features)
          ? json.features
          : (() => {
              try {
                return JSON.parse(json.features || '[]');
              } catch {
                return [];
              }
            })();

        let screenshots: string[] = [];
        try { screenshots = Array.isArray(json.screenshots) ? json.screenshots : JSON.parse(json.screenshots || '[]'); } catch { screenshots = []; }
        setPlans(Array.isArray(json.plans) ? json.plans : []);
        setProduct({
          id: json.id,
          slug: json.slug,
          name: json.name,
          category: json.category,
          price: Number(json.price || 0),
          description: json.description,
          features: Array.isArray(features) ? features : [],
          platform: json.platform,
          version: json.version,
          emoji: '',
          screenshots,
          testModeEnabled: Boolean(json.testModeEnabled),
        });
      } catch (loadError) {
        console.error(loadError);
        setProduct(null);
      } finally {
        setLoadingProduct(false);
      }
    }

    loadProduct();
  }, [slug]);

  const selectedPlan = plans.find((plan) => plan.id === licensePlan) || plans[0];
  const effectivePrice = selectedPlan?.price ?? Number(product?.price || 0);

  if (loadingProduct) {
    return (
      <main className="min-h-screen bg-slate-950 px-4 py-10 text-slate-100">
        <div className="mx-auto max-w-2xl rounded-3xl border border-slate-800 bg-slate-900 p-8 text-slate-300">
          Loading product...
        </div>
      </main>
    );
  }

  if (!product) {
    return (
      <main className="min-h-screen bg-slate-950 px-4 py-10 text-slate-100">
        <div className="mx-auto max-w-xl rounded-3xl border border-slate-800 bg-slate-900 p-8 text-center">
          <p className="text-xs uppercase tracking-[0.25em] text-cyan-400">Produk</p>
          <h1 className="mt-4 text-3xl font-bold">Produk tidak ditemukan</h1>
          <p className="mt-3 text-slate-400">Slug yang diminta tidak ada atau belum dipublish.</p>
          <a href="/store" className="mt-6 inline-block rounded-xl bg-cyan-500 px-5 py-3 font-semibold text-slate-950">
            Kembali ke Store
          </a>
        </div>
      </main>
    );
  }

  async function handleBuy() {
    setError('');
    const waNumber = normalizeWA(phone.trim());
    if (!title.trim() || !organizer.trim() || !waNumber) {
      setError('Lengkapi judul acara, penyelenggara, dan nomor WhatsApp.');
      return;
    }
    if (!/^62\d{8,13}$/.test(waNumber)) {
      setError('Nomor WhatsApp tidak valid.');
      return;
    }
    setLoading(true);
    try {
      const response = await fetch('/api/orders/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productSlug: slug, plan: selectedPlan?.id || 'monthly', title: title.trim(), organizer: organizer.trim(), waNumber }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.orderId) throw new Error(body.error || 'Gagal membuat pesanan');
      localStorage.setItem('leonxlab_phone', waNumber);
      navigate(`/orders/${body.orderId}`);
    } catch (buyError) {
      setError(buyError instanceof Error ? buyError.message : 'Terjadi kesalahan saat membuat order, coba lagi.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-950 px-4 py-10 text-slate-100">
      <div className="mx-auto max-w-2xl">
        <div className="rounded-3xl border border-slate-800 bg-slate-900 p-8 shadow-2xl">
          <div className="mb-2 flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-cyan-500/30 bg-cyan-500/10 text-cyan-300">
              {product.name?.toLowerCase().includes('donasi') ? <Gift className="h-6 w-6" /> : <PackageSearch className="h-6 w-6" />}
            </div>
            <span className="text-xs font-semibold uppercase tracking-widest text-cyan-400">{product.category}</span>
          </div>
          <div className="mb-4 flex items-center justify-between gap-3">
            <h1 className="mt-1 text-4xl font-black">{product.name}</h1>
            <a href="/store" className="inline-flex items-center rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-sm font-medium text-slate-200 transition hover:border-cyan-500 hover:text-cyan-300">
              ← Kembali ke Store
            </a>
          </div>
          <p className="mt-4 leading-relaxed text-slate-300">{product.description}</p>
          {product.screenshots && product.screenshots.length > 0 && (
            <div className="mt-6 overflow-hidden rounded-2xl border border-slate-800 bg-slate-950">
              <img src={product.screenshots[screenshotIndex]} alt={`${product.name} screenshot ${screenshotIndex + 1}`} className="aspect-video w-full object-cover" />
              <div className="flex items-center justify-between p-3">
                <button type="button" onClick={() => setScreenshotIndex((s) => Math.max(0, s - 1))} disabled={screenshotIndex === 0} className="rounded bg-slate-800 px-3 py-1 text-sm disabled:opacity-40">Previous</button>
                <span className="text-xs text-slate-400">{screenshotIndex + 1} / {product.screenshots.length}</span>
                <button type="button" onClick={() => setScreenshotIndex((s) => Math.min(product.screenshots!.length - 1, s + 1))} disabled={screenshotIndex === product.screenshots.length - 1} className="rounded bg-slate-800 px-3 py-1 text-sm disabled:opacity-40">Next</button>
              </div>
            </div>
          )}

          <div className="mt-6 flex items-baseline gap-2">
            <span className="text-4xl font-extrabold text-cyan-400">{rupiah(effectivePrice)}</span>
            <span className="text-sm text-slate-500">/ {selectedPlan?.label || 'lisensi'}</span>
          </div>

          <ul className="mt-6 space-y-2">
            {product.features.map((f) => (
              <li key={f} className="flex items-center gap-2 text-slate-300">
                <BadgeCheck className="h-4 w-4 text-cyan-400" />
                <span>{f}</span>
              </li>
            ))}
          </ul>

          {!showForm && (
            <button
              onClick={() => setShowForm(true)}
              className="mt-8 w-full rounded-2xl bg-cyan-500 py-4 text-lg font-bold text-slate-950 transition-all hover:bg-cyan-400 active:scale-95"
            >
              <span className="inline-flex items-center justify-center gap-2"><Store className="h-5 w-5" /> Buat Pesanan</span>
            </button>
          )}

          {showForm && (
            <form
              onSubmit={(event) => { event.preventDefault(); void handleBuy(); }}
              className="mt-8 space-y-4 rounded-2xl border border-slate-700 bg-slate-950 p-6"
            >
              <h2 className="inline-flex items-center gap-2 text-lg font-bold"><Sparkles className="h-5 w-5 text-cyan-300" /> Detail Pembelian</h2>
              <p className="text-sm text-slate-400">Data ini tercetak di lisensi dan tampil di aplikasi DonasiX3.</p>

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-400" htmlFor="buy-title">Judul Acara / Event</label>
                <input id="buy-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="JAMUAN KASIH HKBP PERUMNAS II BEKASI" maxLength={160}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-slate-100 placeholder-slate-600 outline-none transition focus:border-cyan-500" />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-400" htmlFor="buy-organizer">Penyelenggara / Organisasi</label>
                <input id="buy-organizer" value={organizer} onChange={(e) => setOrganizer(e.target.value)} placeholder="GETSEMANE" maxLength={160}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-slate-100 placeholder-slate-600 outline-none transition focus:border-cyan-500" />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-400" htmlFor="buy-wa">Nomor WhatsApp (kode lisensi dikirim ke sini)</label>
                <input id="buy-wa" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0812xxxxxxxx" inputMode="tel"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-slate-100 placeholder-slate-600 outline-none transition focus:border-cyan-500" />
              </div>

              <div>
                <span className="mb-1 block text-sm font-medium text-slate-400">Pilih Lisensi</span>
                <div className="grid gap-3 sm:grid-cols-3">
                  {plans.map((plan) => {
                    const selected = selectedPlan?.id === plan.id;
                    return (
                      <button key={plan.id} type="button" onClick={() => setLicensePlan(plan.id)}
                        className={`rounded-2xl border px-4 py-3 text-left transition ${selected ? 'border-cyan-500 bg-cyan-500/10 text-cyan-200' : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-slate-500'}`}>
                        <div className="flex items-center justify-between gap-3">
                          <span className="font-semibold">{plan.label}</span>
                          <span className="text-xs text-slate-400">{plan.days} hari</span>
                        </div>
                        <div className="mt-2 text-lg font-bold">{rupiah(plan.price)}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {error && (
                <div className="flex items-center gap-2 rounded-xl border border-red-800 bg-red-950 px-4 py-3 text-sm text-red-300">
                  <CircleAlert className="h-4 w-4 shrink-0" /> {error}
                </div>
              )}

              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => { setShowForm(false); setError(''); }}
                  className="flex-1 rounded-xl border border-slate-700 py-3 font-semibold text-slate-400 transition hover:border-slate-500">
                  Batal
                </button>
                <button type="submit" disabled={loading}
                  className="flex-1 rounded-xl bg-emerald-500 py-3 font-bold text-slate-950 transition hover:bg-emerald-400 active:scale-95 disabled:opacity-60">
                  {loading ? 'Membuat pesanan…' : <span className="inline-flex items-center justify-center gap-2"><ArrowRight className="h-4 w-4" /> Lanjut ke Pembayaran</span>}
                </button>
              </div>
            </form>
          )}
        </div>

        <div className="mt-4 rounded-2xl border border-slate-800 bg-slate-900/50 px-6 py-4 text-sm text-slate-400">
          <p className="mb-1 inline-flex items-center gap-2 font-semibold text-slate-300"><CalendarRange className="h-4 w-4 text-cyan-300" /> Cara Pembelian</p>
          <ol className="list-inside list-decimal space-y-1">
            <li>Isi detail acara dan nomor WhatsApp</li>
            <li>Bayar lewat QRIS (semua e-wallet &amp; m-banking)</li>
            <li>Pembayaran terverifikasi otomatis dalam hitungan detik</li>
            <li>Kode lisensi tampil di halaman pesanan dan dikirim via WhatsApp</li>
          </ol>
          <p className="mt-3 inline-flex items-center gap-2 text-xs text-slate-500"><ShieldCheck className="h-4 w-4" /> Pembayaran diproses Pakasir. GoPay QRIS tersedia sebagai cadangan.</p>
        </div>
      </div>
    </main>
  );
}
