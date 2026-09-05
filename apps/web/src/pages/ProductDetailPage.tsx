import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowRight, BadgeCheck, CalendarRange, CircleAlert, CreditCard, Gift, PackageSearch, ShieldCheck, Sparkles, Store, WalletCards } from 'lucide-react';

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
};

function rupiah(n: number) {
  return 'Rp ' + n.toLocaleString('id-ID');
}

function normalizeWA(raw: string) {
  const d = String(raw).replace(/\D/g, '');
  if (d.startsWith('62')) return d;
  if (d.startsWith('0')) return `62${d.slice(1)}`;
  return d;
}

const BASE_QRIS = import.meta.env.VITE_QRIS_STRING || '00020101021126610014COM.GO-JEK.WWW01189360091436097590840210G6097590840303UMI51440014ID.CO.QRIS.WWW0215ID10264815910670303UMI5204573453033605802ID5925www.LeonXLab.app, Softwar6015JAKARTA SELATAN61051219062070703A016304B822';

function crc16(value: string) {
  let crc = 0xffff;
  for (const char of value) {
    crc ^= char.charCodeAt(0) << 8;
    for (let bit = 0; bit < 8; bit++) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

function makeDynamicQris(amount: number) {
  const withoutCrc = BASE_QRIS.replace(/6304[0-9A-F]{4}$/i, '');
  const dynamicBase = withoutCrc.replace('010211', '010212');
  const amountText = String(Math.round(amount));
  const amountTag = `54${String(amountText.length).padStart(2, '0')}${amountText}`;
  const countryTag = '5802ID';
  const countryIndex = dynamicBase.indexOf(countryTag);
  if (countryIndex < 0) throw new Error('QRIS tidak memiliki Tag 58 Country Code');

  const payload = `${dynamicBase.slice(0, countryIndex)}${amountTag}${dynamicBase.slice(countryIndex)}`;
  const crcPayload = `${payload}6304`;
  return `${crcPayload}${crc16(crcPayload)}`;
}

export function ProductDetailPage() {
  const { slug = 'donasix3' } = useParams();
  const navigate = useNavigate();
  const [product, setProduct] = useState<Product | null>(null);
  const [loadingProduct, setLoadingProduct] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [organizer, setOrganizer] = useState('');
  const [date, setDate] = useState('');
  const [licensePlan, setLicensePlan] = useState<'trial' | 'monthly' | 'yearly'>('monthly');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [order, setOrder] = useState<{ id: string; dx3Code?: string; total?: number; paymentAmount?: number; paymentExpiresAt?: string } | null>(null);
  const [proofUrl, setProofUrl] = useState('');
  const [paymentStatus, setPaymentStatus] = useState<string>('');
  const [phone, setPhone] = useState('');
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [submittingProof, setSubmittingProof] = useState(false);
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

  const selectedPlan = licensePlan === 'trial'
    ? { label: 'Uji Pembayaran 5 Menit', days: 31, price: 1, trial: true }
    : licensePlan === 'monthly'
      ? { label: '1 Bulan', days: 31, price: 500000, trial: false }
      : { label: '1 Tahun', days: 360, price: 1000000, trial: false };

  const effectivePrice = selectedPlan.price;
  const paymentAmount = order?.paymentAmount || effectivePrice;

  const qrCodeUrl = useMemo(() => {
    if (!product) return '';
    return `https://api.qrserver.com/v1/create-qr-code/?data=${encodeURIComponent(makeDynamicQris(paymentAmount))}&size=260x260`;
  }, [paymentAmount, product]);

  useEffect(() => {
    if (!order) return;
    let active = true;
    const checkPayment = async () => {
      try {
        const response = await fetch(`/api/orders/${order.id}`);
        if (!response.ok) return;
        const current = await response.json();
        if (!active) return;
        if (current.status === 'PAID') {
          navigate(`/orders/${order.id}`);
          return;
        }
        if (current.status === 'EXPIRED') {
          setPaymentStatus('Waktu pembayaran 10 menit telah habis. Silakan buat order baru.');
        }
      } catch {
        // Manual proof upload remains available if automatic payment checking is unavailable.
      }
    };
    void checkPayment();
    const timer = window.setInterval(checkPayment, 15_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [navigate, order]);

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
    if (!title.trim() || !organizer.trim() || !date) {
      setError('Lengkapi semua field sebelum melanjutkan.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setError('Format tanggal harus YYYY-MM-DD, contoh: 2026-09-01');
      return;
    }
    setLoading(true);
    try {
      const customerName = title.trim();
      const normalizedPhone = normalizeWA(phone.trim());
      const email = `${Date.now()}@checkout.local`;
      const customerRes = await fetch('/api/customers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: customerName, email, phone: normalizedPhone, company: organizer.trim() }),
      });
      const customerJson = await customerRes.json();
      const customerId = customerJson.customerId || customerJson.id;
      if (!customerId) throw new Error('Failed to create customer');

      const expiresAt = new Date(Date.now() + selectedPlan.days * 24 * 60 * 60 * 1000).toISOString();
      const productId = `${slug}-${licensePlan}`;

      const orderRes = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId,
          productId,
          total: selectedPlan.price,
          currency: 'IDR',
          title: title.trim(),
          organizer: organizer.trim(),
          status: 'WAITING_PAYMENT',
          licenseType: licensePlan,
          durationDays: selectedPlan.days,
          expiresAt,
          operatingDate: date,
          waNumber: normalizeWA(phone.trim()),
          year: Number(date.slice(0, 4)),
          licenseExpiresAt: expiresAt,
        }),
      });
      const orderJson = await orderRes.json();
      if (!orderRes.ok || (!orderJson.orderId && !orderJson.id)) throw new Error(orderJson.error || 'Failed to create order');
      const createdOrder = {
        id: orderJson.orderId || orderJson.id,
        dx3Code: orderJson.dx3Code,
        total: selectedPlan.price,
        paymentAmount: Number(orderJson.paymentAmount || selectedPlan.price),
        paymentExpiresAt: orderJson.paymentExpiresAt,
      };
      const customerPhone = normalizeWA(phone.trim());
      if (customerPhone) {
        localStorage.setItem('leonxlab_phone', customerPhone);
      }
      setOrder(createdOrder);
      setPaymentStatus('');
      setProofUrl('');
    } catch {
      setError('Terjadi kesalahan saat membuat order, coba lagi.');
    } finally {
      setLoading(false);
    }
  }

  async function handlePaymentProofSubmit() {
    if (!order || !product || submittingProof || (!proofUrl.trim() && !proofFile)) {
      if (!order || !product) {
        setError('Order belum dibuat.');
      } else if (!proofUrl.trim() && !proofFile) {
        setError('Upload foto atau masukkan URL bukti pembayaran.');
      }
      return;
    }

    const productName = product.name;
    setSubmittingProof(true);
    setError('');

    try {
      const proofData = proofFile ? await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('File read failed'));
        reader.readAsDataURL(proofFile);
      }) : undefined;
      const res = await fetch(`/api/orders/${order.id}/payment-proof`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          proofUrl: proofUrl.trim() || undefined,
          proofData,
          customerName: title.trim() || 'Customer',
          productName,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Failed to submit payment proof');
      setPaymentStatus('Pembayaran Anda sudah kami terima. Tim kami akan memprosesnya maksimal dalam 1x24 jam.');
      navigate(`/orders/${order.id}`);
    } catch {
      setError('Gagal mengirim bukti pembayaran, silakan coba lagi.');
    } finally {
      setSubmittingProof(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-950 px-4 py-10 text-slate-100">
      {submittingProof && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 px-4 backdrop-blur-sm" role="status" aria-live="polite" aria-busy="true">
          <div className="w-full max-w-sm rounded-2xl border border-cyan-500/30 bg-slate-900 p-6 text-center shadow-2xl">
            <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-slate-700 border-t-cyan-400" />
            <h2 className="mt-4 text-lg font-bold text-slate-100">Mengirim bukti pembayaran</h2>
            <p className="mt-2 text-sm text-slate-400">Mohon tunggu, Anda akan diarahkan ke halaman tracking order.</p>
          </div>
        </div>
      )}
      <div className="mx-auto max-w-2xl">
        {/* Product Card */}
        <div className="rounded-3xl border border-slate-800 bg-slate-900 p-8 shadow-2xl">
          <div className="mb-2 flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-cyan-500/30 bg-cyan-500/10 text-cyan-300">
              {product.name?.toLowerCase().includes('donasi') ? <Gift className="h-6 w-6" /> : <PackageSearch className="h-6 w-6" />}
            </div>
            <span className="text-xs font-semibold uppercase tracking-widest text-cyan-400">
              {product.category}
            </span>
          </div>
          <div className="mb-4 flex items-center justify-between gap-3">
            <h1 className="text-4xl font-black mt-1">{product.name}</h1>
            <a href="/store" className="inline-flex items-center rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-sm font-medium text-slate-200 transition hover:border-cyan-500 hover:text-cyan-300">
              ← Kembali ke Store
            </a>
          </div>
          <p className="mt-4 text-slate-300 leading-relaxed">{product.description}</p>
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

          {/* Price */}
          <div className="mt-6 flex items-baseline gap-2">
            <span className="text-4xl font-extrabold text-cyan-400">{rupiah(effectivePrice)}</span>
            <span className="text-sm text-slate-500">/ {selectedPlan.label}</span>
          </div>

          {/* Features */}
          <ul className="mt-6 space-y-2">
            {product.features.map((f) => (
              <li key={f} className="flex items-center gap-2 text-slate-300">
                <BadgeCheck className="h-4 w-4 text-cyan-400" />
                <span>{f}</span>
              </li>
            ))}
          </ul>

          {/* Buy Button */}
          {!showForm && !order && (
            <button
              onClick={() => setShowForm(true)}
              className="mt-8 w-full rounded-2xl bg-cyan-500 py-4 text-lg font-bold text-slate-950 hover:bg-cyan-400 transition-all active:scale-95"
            >
              <span className="inline-flex items-center justify-center gap-2"><Store className="h-5 w-5" /> Buat Pesanan</span>
            </button>
          )}

          {/* Order Form */}
          {showForm && !order && (
            <div className="mt-8 rounded-2xl border border-slate-700 bg-slate-950 p-6 space-y-4">
              <h2 className="text-lg font-bold inline-flex items-center gap-2"><Sparkles className="h-5 w-5 text-cyan-300" /> Detail Pembelian</h2>
              <p className="text-sm text-slate-400">Isi detail acara dan lanjutkan ke proses pembayaran di halaman berikutnya.</p>

              <div>
                <label className="block text-sm font-medium text-slate-400 mb-1">Judul Acara / Event</label>
                <input
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                  placeholder="PENGGALANGAN DANA PEMBANGUNAN INDONESIA"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-slate-100 placeholder-slate-600 outline-none focus:border-cyan-500 transition"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-400 mb-1">Penyelenggara / Organisasi</label>
                <input
                  value={organizer}
                  onChange={e => setOrganizer(e.target.value)}
                  placeholder="BEKASI"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-slate-100 placeholder-slate-600 outline-none focus:border-cyan-500 transition"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-400 mb-1">Nomor WhatsApp</label>
                <input value={phone} onChange={e => setPhone(e.target.value)} placeholder="0812xxxxxxxx" className="w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-slate-100 placeholder-slate-600 outline-none focus:border-cyan-500 transition" />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-400 mb-1">Tanggal Pengoperasian</label>
                <input
                  type="date"
                  value={date}
                  onChange={e => setDate(e.target.value)}
                  placeholder="Pilih tanggal pengoperasian"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-slate-100 placeholder-slate-600 outline-none focus:border-cyan-500 transition"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-400 mb-1">Pilih Lisensi</label>
                      <div className="grid gap-3 sm:grid-cols-3">
                        {(['trial', 'monthly', 'yearly'] as const).map((plan) => {
                          const planInfo = plan === 'trial'
                            ? { label: 'Uji Pembayaran 5 Menit', days: 'License 1 bulan', price: 1 }
                            : plan === 'monthly'
                              ? { label: '1 Bulan', days: '31 hari', price: 500000 }
                              : { label: '1 Tahun', days: '360 hari', price: 1000000 };
                    const selected = licensePlan === plan;

                    return (
                      <button
                        key={plan}
                        type="button"
                        onClick={() => setLicensePlan(plan)}
                        className={`rounded-2xl border px-4 py-3 text-left transition ${selected ? 'border-cyan-500 bg-cyan-500/10 text-cyan-200' : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-slate-500'}`}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <span className="font-semibold">{planInfo.label}</span>
                          <span className="text-xs text-slate-400">{planInfo.days}</span>
                        </div>
                        <div className="mt-2 text-lg font-bold">{rupiah(planInfo.price)}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {error && (
                <div className="rounded-xl bg-red-950 border border-red-800 px-4 py-3 text-red-300 text-sm">
                  ⚠️ {error}
                </div>
              )}

              <div className="flex gap-3 pt-2">
                <button
                  onClick={() => { setShowForm(false); setError(''); }}
                  className="flex-1 rounded-xl border border-slate-700 py-3 font-semibold text-slate-400 hover:border-slate-500 transition"
                >
                  Batal
                </button>
                <button
                  onClick={handleBuy}
                  disabled={loading}
                  className="flex-1 rounded-xl bg-emerald-500 py-3 font-bold text-slate-950 hover:bg-emerald-400 transition active:scale-95 disabled:opacity-60"
                >
                  {loading ? 'Memproses...' : <span className="inline-flex items-center justify-center gap-2"><ArrowRight className="h-4 w-4" /> Lanjut ke Pembayaran</span>}
                </button>
              </div>

              <p className="text-xs text-slate-600 text-center pt-1">
                Setelah dibuat, Anda akan menerima QRIS dan dapat mengunggah bukti pembayaran langsung di halaman ini.
              </p>
            </div>
          )}

          {order && (
            <div className="mt-8 rounded-2xl border border-slate-700 bg-slate-950 p-6 space-y-5">
              <h2 className="text-xl font-bold inline-flex items-center gap-2"><WalletCards className="h-5 w-5 text-cyan-300" /> Pembayaran</h2>
              <div className="grid gap-5 md:grid-cols-[180px_1fr]">
                <div className="rounded-2xl border border-slate-700 bg-slate-900 p-3">
                  <img src={qrCodeUrl} alt="QRIS pembayaran" className="mx-auto w-full rounded-xl bg-white p-2" />
                </div>
                <div className="space-y-3 text-sm text-slate-300">
                  <div className="flex justify-between gap-3"><span>Order ID</span><strong className="text-cyan-300">{order.id}</strong></div>
                  <div className="flex justify-between gap-3"><span>Nominal pembayaran</span><strong>{rupiah(paymentAmount)}</strong></div>
                  <div className="flex justify-between gap-3"><span>Harga produk</span><strong>{rupiah(effectivePrice)}</strong></div>
                  <div className="flex justify-between gap-3"><span>Lisensi</span><strong>{selectedPlan.label}</strong></div>
                  <div className="flex justify-between gap-3"><span>DX3</span><strong>{order.dx3Code || '-'}</strong></div>
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-amber-200">
                    Selesaikan pembayaran dalam {licensePlan === 'trial' ? '5' : '10'} menit. Sistem akan mengecek otomatis setiap 15 detik.
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <label className="block text-sm font-medium text-slate-400">Foto Bukti Pembayaran</label>
                <input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => setProofFile(e.target.files?.[0] || null)} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-slate-100" />
                <label className="block text-sm font-medium text-slate-400">Atau URL Bukti Pembayaran</label>
                <input
                  value={proofUrl}
                  onChange={e => setProofUrl(e.target.value)}
                  placeholder="https://drive.google.com/... atau https://example.com/bukti.jpg"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-slate-100 placeholder-slate-600 outline-none focus:border-cyan-500 transition"
                />
                <button
                  onClick={handlePaymentProofSubmit}
                  disabled={submittingProof}
                  className="w-full rounded-xl bg-emerald-500 py-3 font-bold text-slate-950 hover:bg-emerald-400 transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-70"
                >
                  <span className="inline-flex items-center justify-center gap-2"><CreditCard className="h-4 w-4" /> {submittingProof ? 'Mengirim...' : 'Kirim Bukti Pembayaran'}</span>
                </button>
              </div>

              {error && (
                <div className="rounded-xl bg-red-950 border border-red-800 px-4 py-3 text-red-300 text-sm">
                  ⚠️ {error}
                </div>
              )}

              {paymentStatus && (
                <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-emerald-200 text-sm">
                  <span className="inline-flex items-center gap-2"><ShieldCheck className="h-4 w-4" /> {paymentStatus}</span>
                </div>
              )}
            </div>
          )}
        </div>

        {!order && (
          <div className="mt-4 rounded-2xl border border-slate-800 bg-slate-900/50 px-6 py-4 text-sm text-slate-400">
            <p className="mb-1 font-semibold text-slate-300 inline-flex items-center gap-2"><CalendarRange className="h-4 w-4 text-cyan-300" /> Cara Pembelian</p>
            <ol className="space-y-1 list-decimal list-inside">
              <li>Isi form detail acara di atas</li>
              <li>Buat pesanan dan lihat QRIS dinamis</li>
              <li>Bayar via QRIS</li>
              <li>Upload URL bukti pembayaran</li>
              <li>Tim kami akan memverifikasi dalam waktu 1x24 jam ✅</li>
            </ol>
          </div>
        )}
      </div>
    </main>
  );
}
