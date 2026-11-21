import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AppIcon, SiteLayout, fileSizeLabel, isSubscription, localPhone, normalizeProduct, rupiah, useSiteConfig, type Plan, type Product } from '../components/site';
import { DownloadDialog } from '../components/DownloadDialog';

function normalizeWA(raw: string) {
  const d = String(raw).replace(/\D/g, '');
  if (d.startsWith('62')) return d;
  if (d.startsWith('0')) return `62${d.slice(1)}`;
  if (d.startsWith('8')) return `62${d}`;
  return d;
}

type Copy = { title: string; titlePlaceholder: string; org: string; orgPlaceholder: string; deliver: string[]; sent: string; docs?: string };

const COPY: Record<string, Copy> = {
  donasix3: {
    title: 'Nama acara',
    titlePlaceholder: 'Makan Malam Jamuan Penggalangan Dana',
    org: 'Penyelenggara',
    orgPlaceholder: 'Panitia Pembangunan',
    deliver: ['Kode lisensi 20 karakter untuk aplikasi Fabiola', 'Aktif di 3 perangkat (Output dan cadangan)', 'Kode offline untuk PC tanpa internet', 'Input App multi-operator di leonxlab.app/input'],
    sent: 'Kode lisensi dikirim ke nomor ini',
  },
  'license-manager': {
    title: 'Nama aplikasi atau bisnis',
    titlePlaceholder: 'Aplikasi Kasir Saya',
    org: 'Perusahaan / pemilik',
    orgPlaceholder: 'PT Contoh Digital',
    deliver: ['Account ID dan API key rahasia', 'Public key Ed25519 untuk verifikasi offline', 'Dokumentasi REST API dan contoh kode', 'Lisensi dan aktivasi tanpa batas selama langganan aktif'],
    sent: 'Account ID dan tautan API key dikirim ke nomor ini',
    docs: '/docs/license-manager',
  },
  releasehub: {
    title: 'Nama project / aplikasi',
    titlePlaceholder: 'Kasir Pro Desktop',
    org: 'Perusahaan / developer',
    orgPlaceholder: 'PT Contoh Digital',
    deliver: ['1 project dengan Project ID dan API key', 'Versi tanpa batas, satu silent installer per versi', 'Endpoint update check untuk aplikasi Anda', 'Webhook bertanda tangan saat versi dipublikasikan'],
    sent: 'Project ID dan tautan API key dikirim ke nomor ini',
    docs: '/docs/releasehub',
  },
};

function CheckoutDialog({ product, plans, onClose }: { product: Product; plans: Plan[]; onClose: () => void }) {
  const navigate = useNavigate();
  const copy = COPY[product.slug] || COPY.donasix3;
  const [planId, setPlanId] = useState<Plan['id']>(plans[0]?.id || 'monthly');
  const [title, setTitle] = useState('');
  const [organizer, setOrganizer] = useState('');
  const [phone, setPhone] = useState(() => localStorage.getItem('leonxlab_phone') || '');
  const [email, setEmail] = useState(() => localStorage.getItem('leonxlab_email') || '');
  const [renewRef, setRenewRef] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const plan = plans.find((p) => p.id === planId) || plans[0];

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [onClose]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    const waNumber = normalizeWA(phone.trim());
    if (title.trim().length < 2 || organizer.trim().length < 2) return setError(`Lengkapi ${copy.title.toLowerCase()} dan ${copy.org.toLowerCase()}.`);
    if (!/^62\d{8,13}$/.test(waNumber)) return setError('Nomor WhatsApp tidak valid.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) return setError('Alamat email tidak valid. Invoice dikirim ke email ini.');
    if (renewRef && !/^rh_[0-9a-f]{12}$/.test(renewRef.trim())) return setError('Project ID harus berformat rh_xxxxxxxxxxxx.');
    setBusy(true);
    try {
      const response = await fetch('/api/orders/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productSlug: product.slug, plan: plan?.id || 'monthly', title: title.trim(), organizer: organizer.trim(), waNumber, email: email.trim(), ...(renewRef.trim() ? { renewRef: renewRef.trim() } : {}) }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.orderId) throw new Error(body.error || 'Gagal membuat pesanan');
      localStorage.setItem('leonxlab_phone', waNumber);
      localStorage.setItem('leonxlab_email', email.trim());
      navigate(`/orders/${body.orderId}`);
    } catch (buyError) {
      setError(buyError instanceof Error ? buyError.message : 'Gagal membuat pesanan');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form onSubmit={(e) => void submit(e)} role="dialog" aria-modal="true" aria-label={`Beli ${product.name}`}
        className="max-h-[92vh] w-full overflow-y-auto rounded-t-lg bg-white shadow-[0_32px_64px_rgba(0,0,0,0.24)] sm:max-w-[520px] sm:rounded-lg">
        <div className="flex items-center gap-3 border-b border-[color:var(--line)] p-5">
          <AppIcon product={product} size={40} />
          <div className="min-w-0 flex-1">
            <div className="font-semibold">{product.name}</div>
            <div className="text-[13px] text-[color:var(--ink-2)]">{product.publisher}</div>
          </div>
          <button type="button" onClick={onClose} className="btn-ghost px-3">Tutup</button>
        </div>

        <div className="space-y-5 p-5">
          <fieldset>
            <legend className="label">Paket</legend>
            <div className="space-y-2">
              {plans.map((p) => (
                <label key={p.id} className={`flex cursor-pointer items-center justify-between rounded border px-3.5 py-3 transition-colors ${plan?.id === p.id ? 'border-[color:var(--accent)] bg-[#f0f6fc]' : 'border-[color:var(--line-strong)] hover:bg-[#f9f9f9]'}`}>
                  <span className="flex items-center gap-3">
                    <input type="radio" name="plan" className="h-4 w-4 accent-[#005fb8]" checked={plan?.id === p.id} onChange={() => setPlanId(p.id)} />
                    <span>
                      <span className="block text-sm font-semibold">{p.label}{p.trial ? ' · uji pembayaran' : ''}</span>
                      <span className="text-xs text-[color:var(--ink-2)]">Masa aktif {p.days} hari</span>
                    </span>
                  </span>
                  <span className="text-sm font-semibold">{rupiah(p.price)}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="grid gap-4">
            <div><label className="label" htmlFor="f-title">{copy.title}</label><input id="f-title" className="input" value={title} maxLength={160} placeholder={copy.titlePlaceholder} onChange={(e) => setTitle(e.target.value)} /></div>
            <div><label className="label" htmlFor="f-org">{copy.org}</label><input id="f-org" className="input" value={organizer} maxLength={160} placeholder={copy.orgPlaceholder} onChange={(e) => setOrganizer(e.target.value)} /></div>
            <div>
              <label className="label" htmlFor="f-wa">Nomor WhatsApp</label>
              <input id="f-wa" className="input" value={phone} inputMode="tel" placeholder="0812xxxxxxxx" onChange={(e) => setPhone(e.target.value)} />
              <p className="mt-1 text-xs text-[color:var(--ink-2)]">{copy.sent}</p>
            </div>
            <div>
              <label className="label" htmlFor="f-email">Email</label>
              <input id="f-email" className="input" type="email" value={email} placeholder="nama@email.com" onChange={(e) => setEmail(e.target.value)} />
              <p className="mt-1 text-xs text-[color:var(--ink-2)]">Invoice dan bukti pembayaran dikirim ke email ini.</p>
            </div>
            {product.slug === 'releasehub' && (
              <div>
                <label className="label" htmlFor="f-renew">Perpanjang project <span className="font-normal text-[color:var(--ink-2)]">(opsional)</span></label>
                <input id="f-renew" className="input font-mono" value={renewRef} placeholder="rh_xxxxxxxxxxxx" onChange={(e) => setRenewRef(e.target.value)} />
                <p className="mt-1 text-xs text-[color:var(--ink-2)]">Kosongkan untuk membuat project baru. Satu pembelian = satu project.</p>
              </div>
            )}
          </div>

          {error && <p className="rounded border border-[#f1bbbc] bg-[#fde7e9] px-3 py-2 text-[13px] text-[#a4262c]">{error}</p>}
        </div>

        <div className="flex items-center justify-between gap-4 border-t border-[color:var(--line)] bg-[#f9f9f9] p-5">
          <div>
            <div className="text-xs text-[color:var(--ink-2)]">Total</div>
            <div className="text-lg font-semibold">{rupiah(plan?.price || 0)}</div>
          </div>
          <button type="submit" disabled={busy || !plan} className="btn-primary btn-lg">{busy ? 'Memproses…' : 'Lanjut ke pembayaran'}</button>
        </div>
      </form>
    </div>
  );
}

function Lightbox({ shots, index, onClose, onMove }: { shots: string[]; index: number; onClose: () => void; onMove: (i: number) => void }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (event.key === 'ArrowRight') onMove(Math.min(shots.length - 1, index + 1));
      if (event.key === 'ArrowLeft') onMove(Math.max(0, index - 1));
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [index, shots.length, onClose, onMove]);
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black/90" onClick={onClose}>
      <div className="flex justify-between p-4 text-sm text-white/80"><span>{index + 1} / {shots.length}</span><button className="hover:text-white">Tutup</button></div>
      <div className="flex flex-1 items-center justify-center p-4"><img src={shots[index]} alt="" className="max-h-full max-w-full rounded" onClick={(e) => e.stopPropagation()} /></div>
    </div>
  );
}

export function ProductDetailPage({ guestMode = false }: { guestMode?: boolean }) {
  const { slug = 'donasix3', token } = useParams();
  const { csWhatsapp } = useSiteConfig();
  const [product, setProduct] = useState<Product | null>(null);
  const [loading, setLoading] = useState(true);
  const [buying, setBuying] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [viewer, setViewer] = useState<number | null>(null);

  useEffect(() => {
    fetch(guestMode ? `/api/downloads/guest/${token}/info` : `/api/products/${slug}`, { referrerPolicy: 'no-referrer' })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => setProduct(json && json.status !== 'archived' ? normalizeProduct(json) : null))
      .catch(() => setProduct(null))
      .finally(() => setLoading(false));
  }, [guestMode, slug, token]);

  if (loading) return <SiteLayout><div className="container-page py-8"><div className="h-80 animate-pulse rounded-lg bg-[#e6e6e6]" /></div></SiteLayout>;
  if (!product) {
    return (
      <SiteLayout>
        <div className="container-page py-20 text-center">
          <h1 className="text-2xl font-semibold">{guestMode ? 'Tautan tamu tidak berlaku' : 'Aplikasi tidak ditemukan'}</h1>
          {guestMode && <p className="mt-2 text-sm text-[color:var(--ink-2)]">Tautan sudah kedaluwarsa, dicabut, atau akses organisasinya berubah.</p>}
          <a href="/store" className="btn-primary mt-6">Kembali ke katalog</a>
        </div>
      </SiteLayout>
    );
  }

  const plans = product.plans || [];
  const copy = COPY[product.slug] || COPY.donasix3;
  const subscription = isSubscription(product);
  const from = plans.length ? Math.min(...plans.filter((p) => !p.trial).map((p) => p.price)) : product.price;

  const free = product.price <= 0;
  const info: [string, string][] = [
    ['Penerbit', product.publisher],
    ['Versi', product.download?.version || product.version],
    ...(product.download?.fileSize ? [['Ukuran unduhan', fileSizeLabel(product.download.fileSize)] as [string, string]] : []),
    ['Platform', product.platform === 'API' ? 'Web API (semua platform)' : product.platform],
    ['Kategori', product.category],
    ['Model harga', free ? 'Available, tanpa biaya' : subscription ? 'Langganan bulanan' : plans.length > 1 ? 'Bulanan atau tahunan' : 'Sekali bayar'],
    ...(free ? [] : [['Pembayaran', 'QRIS (semua e-wallet dan m-banking)'] as [string, string]]),
  ];

  return (
    <SiteLayout>
      <div className="container-page py-6">
        <div className="grid gap-4 lg:grid-cols-[340px_1fr]">
          <aside className="lg:sticky lg:top-20 lg:self-start">
            <div className="card p-6">
              <AppIcon product={product} size={112} />
              <h1 className="mt-5 text-[28px] font-semibold leading-tight">{product.name}</h1>
              <div className="mt-1 text-sm"><span className="link">{product.publisher}</span></div>
              <p className="mt-3 text-[13px] text-[color:var(--ink-2)]">{product.tagline}</p>
              {guestMode ? (
                <>
                  <div className="mt-5 text-sm font-semibold">Akses unduhan tamu</div>
                  <button type="button" onClick={() => setDownloading(true)} disabled={!product.download} className="btn-primary btn-lg mt-2 w-full">
                    {product.download ? 'Unduh' : 'File tidak tersedia'}
                  </button>
                </>
              ) : free ? (
                <>
                  <div className="mt-5 text-sm font-semibold">Available</div>
                  <button type="button" onClick={() => setDownloading(true)} disabled={!product.download} className="btn-primary btn-lg mt-2 w-full">
                    {product.download ? 'Unduh' : 'Segera tersedia'}
                  </button>
                </>
              ) : (
                <>
                  <button type="button" onClick={() => setBuying(true)} disabled={!plans.length} className="btn-primary btn-lg mt-6 w-full">
                    Beli · {rupiah(from)}{subscription ? '/bln' : ''}
                  </button>
                  {product.download && <button type="button" onClick={() => setDownloading(true)} className="btn-outline mt-2 w-full">Unduh aplikasi</button>}
                </>
              )}
              {copy.docs && !free && <a href={copy.docs} className="btn-outline mt-2 w-full">Dokumentasi API</a>}
              <p className="mt-4 text-xs text-[color:var(--ink-2)]">
                {guestMode
                  ? 'Anda membuka tautan akses tamu dari organisasi. Tidak perlu masuk untuk mengunduh.'
                  : free
                  ? `Unduh setelah masuk ke leonxlab.app${product.download?.requiresPassword ? ' dengan password instalasi' : ''}.`
                  : subscription ? 'Langganan 30 hari, diperpanjang dengan pembelian berikutnya.' : 'Pilih paket bulanan atau tahunan saat membeli.'}
              </p>
            </div>
          </aside>

          <div className="min-w-0 space-y-4">
            {product.screenshots.length > 0 && (
              <section className="card p-5">
                <h2 className="text-base font-semibold">Screenshot</h2>
                <div className="mt-3 flex snap-x gap-3 overflow-x-auto pb-2">
                  {product.screenshots.map((src, i) => (
                    <button key={src} type="button" onClick={() => setViewer(i)} className="shrink-0 snap-start overflow-hidden rounded border border-[color:var(--line)] hover:border-[color:var(--line-strong)]">
                      <img src={src} alt={`${product.name} screenshot ${i + 1}`} className="h-48 w-auto max-w-none object-cover sm:h-56" loading="lazy" />
                    </button>
                  ))}
                </div>
              </section>
            )}

            <section className="card p-5">
              <h2 className="text-base font-semibold">Deskripsi</h2>
              <p className="mt-2 whitespace-pre-line leading-relaxed text-[color:var(--ink)]">{product.description}</p>
            </section>

            {product.features.length > 0 && (
              <section className="card p-5">
                <h2 className="text-base font-semibold">Fitur</h2>
                <ul className="mt-2 grid list-disc gap-x-8 gap-y-1.5 pl-5 sm:grid-cols-2">
                  {product.features.map((f) => <li key={f}>{f}</li>)}
                </ul>
              </section>
            )}

            {!free && !guestMode && (
              <section className="card p-5">
                <h2 className="text-base font-semibold">Yang Anda terima</h2>
                <ul className="mt-2 list-disc space-y-1.5 pl-5">
                  {copy.deliver.map((item) => <li key={item}>{item}</li>)}
                </ul>
              </section>
            )}

            <section className="card p-5">
              <h2 className="text-base font-semibold">Informasi tambahan</h2>
              <dl className="mt-3 grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
                {info.map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-[13px] font-semibold">{label}</dt>
                    <dd className="text-[13px] text-[color:var(--ink-2)]">{value}</dd>
                  </div>
                ))}
                <div>
                  <dt className="text-[13px] font-semibold">Dukungan</dt>
                  <dd className="text-[13px]"><a href={`https://wa.me/${csWhatsapp}`} target="_blank" rel="noreferrer" className="link">WhatsApp {localPhone(csWhatsapp)}</a></dd>
                </div>
              </dl>
            </section>
          </div>
        </div>
      </div>
      {buying && <CheckoutDialog product={product} plans={plans} onClose={() => setBuying(false)} />}
      {downloading && product.download && <DownloadDialog app={{ ...product, download: product.download }} guestToken={guestMode ? token : undefined} onClose={() => setDownloading(false)} />}
      {viewer !== null && <Lightbox shots={product.screenshots} index={viewer} onClose={() => setViewer(null)} onMove={setViewer} />}
    </SiteLayout>
  );
}
