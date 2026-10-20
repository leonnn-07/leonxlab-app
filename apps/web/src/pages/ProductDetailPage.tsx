import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowRight, BadgeCheck, BookOpen, ChevronLeft, ChevronRight, CircleAlert, Lock, MessageCircle, QrCode, ShieldCheck } from 'lucide-react';
import { PRODUCT_META, ProductIcon, SiteLayout, normalizeProduct, rupiah, type Plan, type Product } from '../components/site';

function normalizeWA(raw: string) {
  const d = String(raw).replace(/\D/g, '');
  if (d.startsWith('62')) return d;
  if (d.startsWith('0')) return `62${d.slice(1)}`;
  if (d.startsWith('8')) return `62${d}`;
  return d;
}

const COPY: Record<string, { title: string; titlePlaceholder: string; org: string; orgPlaceholder: string; deliver: string[] }> = {
  donasix3: {
    title: 'Nama acara',
    titlePlaceholder: 'Makan Malam Jamuan Penggalangan Dana',
    org: 'Penyelenggara',
    orgPlaceholder: 'Panitia Pembangunan',
    deliver: ['Kode lisensi 20 karakter untuk aplikasi DonasiX3', 'Aktif di 3 perangkat (Output + cadangan)', 'Kode offline untuk PC tanpa internet', 'Input App multi-operator via leonxlab.app/input'],
  },
  'license-manager': {
    title: 'Nama aplikasi / bisnis',
    titlePlaceholder: 'Aplikasi Kasir Saya',
    org: 'Perusahaan / pemilik',
    orgPlaceholder: 'PT Contoh Digital',
    deliver: ['Account ID + API key rahasia', 'Public key Ed25519 untuk verifikasi offline', 'Dokumentasi REST API & contoh kode', 'Lisensi & aktivasi tanpa batas selama langganan aktif'],
  },
};

export function ProductDetailPage() {
  const { slug = 'donasix3' } = useParams();
  const navigate = useNavigate();
  const [product, setProduct] = useState<Product | null>(null);
  const [loading, setLoading] = useState(true);
  const [planId, setPlanId] = useState<Plan['id']>('monthly');
  const [title, setTitle] = useState('');
  const [organizer, setOrganizer] = useState('');
  const [phone, setPhone] = useState(() => localStorage.getItem('leonxlab_phone') || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [shot, setShot] = useState(0);

  useEffect(() => {
    fetch(`/api/products/${slug}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => setProduct(json && json.status !== 'archived' ? normalizeProduct(json) : null))
      .catch(() => setProduct(null))
      .finally(() => setLoading(false));
  }, [slug]);

  const plans = product?.plans || [];
  const plan = plans.find((p) => p.id === planId) || plans[0];
  const copy = COPY[slug] || COPY.donasix3;
  const meta = PRODUCT_META[slug];

  async function buy(event: FormEvent) {
    event.preventDefault();
    setError('');
    const waNumber = normalizeWA(phone.trim());
    if (title.trim().length < 2 || organizer.trim().length < 2) return setError(`Lengkapi ${copy.title.toLowerCase()} dan ${copy.org.toLowerCase()}.`);
    if (!/^62\d{8,13}$/.test(waNumber)) return setError('Nomor WhatsApp tidak valid.');
    setBusy(true);
    try {
      const response = await fetch('/api/orders/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productSlug: slug, plan: plan?.id || 'monthly', title: title.trim(), organizer: organizer.trim(), waNumber }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.orderId) throw new Error(body.error || 'Gagal membuat pesanan');
      localStorage.setItem('leonxlab_phone', waNumber);
      navigate(`/orders/${body.orderId}`);
    } catch (buyError) {
      setError(buyError instanceof Error ? buyError.message : 'Gagal membuat pesanan');
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <SiteLayout><div className="container-page py-16"><div className="card h-96 animate-pulse bg-slate-100" /></div></SiteLayout>;
  if (!product) {
    return (
      <SiteLayout>
        <div className="container-page py-20 text-center">
          <h1 className="text-2xl font-bold">Produk tidak ditemukan</h1>
          <a href="/store" className="btn-primary mt-6">Kembali ke katalog</a>
        </div>
      </SiteLayout>
    );
  }

  return (
    <SiteLayout>
      <div className="container-page py-8">
        <nav className="text-sm text-slate-500"><a href="/store" className="hover:text-blue-600">Produk</a> <span className="mx-1">/</span> <span className="text-slate-800">{product.name}</span></nav>
        <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_400px]">
          <div className="space-y-6">
            <div className="card p-6 sm:p-8">
              <div className="flex items-start gap-5">
                <ProductIcon slug={product.slug} size="lg" />
                <div>
                  <h1 className="text-3xl font-extrabold tracking-tight">{product.name}</h1>
                  <p className="mt-1 font-medium text-blue-600">{meta?.tagline}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <span className="badge bg-slate-100 text-slate-600">{product.category}</span>
                    <span className="badge bg-slate-100 text-slate-600">{product.platform}</span>
                    <span className="badge bg-slate-100 text-slate-600">v{product.version}</span>
                  </div>
                </div>
              </div>
              <p className="mt-6 leading-relaxed text-slate-600">{product.description}</p>
            </div>

            {product.screenshots.length > 0 && (
              <div className="card overflow-hidden">
                <img src={product.screenshots[shot]} alt={`${product.name} ${shot + 1}`} className="aspect-video w-full bg-slate-100 object-cover" />
                {product.screenshots.length > 1 && (
                  <div className="flex items-center justify-between p-3">
                    <button className="btn-ghost" disabled={shot === 0} onClick={() => setShot(shot - 1)}><ChevronLeft className="h-4 w-4" /></button>
                    <span className="text-sm text-slate-500">{shot + 1} / {product.screenshots.length}</span>
                    <button className="btn-ghost" disabled={shot === product.screenshots.length - 1} onClick={() => setShot(shot + 1)}><ChevronRight className="h-4 w-4" /></button>
                  </div>
                )}
              </div>
            )}

            <div className="card p-6 sm:p-8">
              <h2 className="text-lg font-bold">Fitur</h2>
              <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                {product.features.map((f) => <li key={f} className="flex items-start gap-2.5 text-slate-700"><BadgeCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-500" />{f}</li>)}
              </ul>
            </div>

            <div className="card p-6 sm:p-8">
              <h2 className="text-lg font-bold">Yang Anda terima setelah bayar</h2>
              <ul className="mt-4 space-y-2.5">
                {copy.deliver.map((item) => <li key={item} className="flex items-start gap-2.5 text-slate-700"><ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-blue-600" />{item}</li>)}
              </ul>
              {slug === 'license-manager' && <a href="/docs/license-manager" className="btn-outline mt-5"><BookOpen className="h-4 w-4" /> Baca dokumentasi API</a>}
            </div>
          </div>

          <aside className="lg:sticky lg:top-24 lg:self-start">
            <form onSubmit={(e) => void buy(e)} className="card p-6 shadow-lg shadow-slate-200/60">
              <div className="text-sm font-semibold text-slate-500">Pilih paket</div>
              <div className="mt-3 space-y-2">
                {plans.map((p) => (
                  <label key={p.id} className={`flex cursor-pointer items-center justify-between rounded-xl border p-4 transition ${plan?.id === p.id ? 'border-blue-600 bg-blue-50 ring-2 ring-blue-100' : 'border-slate-200 hover:border-slate-300'}`}>
                    <span className="flex items-center gap-3">
                      <input type="radio" name="plan" className="h-4 w-4 accent-blue-600" checked={plan?.id === p.id} onChange={() => setPlanId(p.id)} />
                      <span>
                        <span className="block font-semibold">{p.label}{p.trial && <span className="badge ml-2 bg-amber-100 text-amber-700">Uji</span>}</span>
                        <span className="text-xs text-slate-500">Aktif {p.days} hari</span>
                      </span>
                    </span>
                    <span className="font-bold">{rupiah(p.price)}</span>
                  </label>
                ))}
              </div>

              <div className="mt-5 space-y-3">
                <div><label className="label" htmlFor="f-title">{copy.title}</label><input id="f-title" className="input" value={title} maxLength={160} placeholder={copy.titlePlaceholder} onChange={(e) => setTitle(e.target.value)} /></div>
                <div><label className="label" htmlFor="f-org">{copy.org}</label><input id="f-org" className="input" value={organizer} maxLength={160} placeholder={copy.orgPlaceholder} onChange={(e) => setOrganizer(e.target.value)} /></div>
                <div>
                  <label className="label" htmlFor="f-wa">Nomor WhatsApp</label>
                  <input id="f-wa" className="input" value={phone} inputMode="tel" placeholder="0812xxxxxxxx" onChange={(e) => setPhone(e.target.value)} />
                  <p className="mt-1 flex items-center gap-1 text-xs text-slate-500"><MessageCircle className="h-3.5 w-3.5" /> {slug === 'license-manager' ? 'Account ID & link API key' : 'Kode lisensi'} dikirim ke nomor ini</p>
                </div>
              </div>

              <div className="mt-5 border-t border-slate-200 pt-4">
                <div className="flex justify-between text-sm text-slate-600"><span>{product.name} · {plan?.label}</span><span>{rupiah(plan?.price || 0)}</span></div>
                <div className="mt-2 flex justify-between text-lg font-extrabold"><span>Total</span><span>{rupiah(plan?.price || 0)}</span></div>
                <p className="mt-1 text-xs text-slate-500">Biaya layanan QRIS (jika ada) ditampilkan di halaman pembayaran.</p>
              </div>

              {error && <p className="mt-4 flex items-start gap-2 rounded-xl bg-red-50 px-3 py-2.5 text-sm text-red-700"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />{error}</p>}

              <button type="submit" disabled={busy || !plan} className="btn-primary btn-lg mt-5 w-full">
                {busy ? 'Membuat pesanan…' : <>Bayar dengan QRIS <ArrowRight className="h-5 w-5" /></>}
              </button>
              <div className="mt-4 flex items-center justify-center gap-4 text-xs text-slate-500">
                <span className="flex items-center gap-1"><QrCode className="h-3.5 w-3.5" /> QRIS</span>
                <span className="flex items-center gap-1"><Lock className="h-3.5 w-3.5" /> Diproses Pakasir</span>
              </div>
            </form>
          </aside>
        </div>
      </div>
    </SiteLayout>
  );
}
