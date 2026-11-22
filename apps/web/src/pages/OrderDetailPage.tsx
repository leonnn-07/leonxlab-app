import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import { AppIcon, CopyButton, SiteLayout, rupiah } from '../components/site';

interface Payment {
  provider: 'pakasir' | 'gopay' | 'lxpay';
  amount: number;
  fee: number;
  totalPayment: number;
  qrImage: string | null;
  paymentLink: string | null;
  expiresAt: string | null;
  isSandbox: boolean;
}

interface Order {
  id: string;
  title?: string;
  organizer?: string;
  year?: number;
  status: string;
  dx3Code?: string;
  licenseCode?: string;
  offlineLicenseCode?: string | null;
  licenseExpiresAt?: string;
  licenseType?: string;
  productName?: string;
  productSlug?: string;
  productIcon?: string | null;
  total: number;
  createdAt: string;
  payment: Payment | null;
  licenseManager: { accountId: string; apiKey: string; publicKey: string; status: string; expiresAt: string; licenses: number } | null;
  releaseHub: { projectId: string; name: string; apiKey: string; webhookSecret: string; webhookUrl: string | null; status: string; expiresAt: string; versions: number } | null;
}

const longDate = (iso: string) => new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });

function useCountdown(target?: string | null) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!target) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [target]);
  if (!target) return null;
  const ms = Math.max(0, Date.parse(target) - now);
  return { ms, text: `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}` };
}

function Secret({ label, value, children }: { label: string; value: string; children?: ReactNode }) {
  return (
    <div>
      <div className="label">{label}</div>
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1 truncate rounded border border-[color:var(--line)] bg-[#f9f9f9] px-3 py-[7px] font-mono text-[13px]">{value}</div>
        <CopyButton value={value} />
      </div>
      {children}
    </div>
  );
}

function Panel({ title, tone = 'default', children }: { title: string; tone?: 'default' | 'success'; children: ReactNode }) {
  return (
    <section className={`card mt-4 p-6 ${tone === 'success' ? 'border-l-4 border-l-[#0f7b0f]' : ''}`}>
      <h2 className="text-base font-semibold">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

const STEPS = ['Pesanan dibuat', 'Pembayaran', 'Aktif'];

export function OrderDetailPage() {
  const { id } = useParams();
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [proofFile, setProofFile] = useState<File | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const response = await fetch(`/api/orders/${id}`);
      setOrder(response.ok ? await response.json() : null);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { void load(); }, [load]);
  const waiting = order?.status === 'WAITING_PAYMENT' || order?.status === 'PAYMENT_SUBMITTED';
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void load(); }, 4000);
    return () => window.clearInterval(timer);
  }, [waiting, load]);
  const countdown = useCountdown(order?.status === 'WAITING_PAYMENT' ? order.payment?.expiresAt : null);

  async function switchBackup() {
    if (!order) return;
    setBusy(true);
    const response = await fetch(`/api/orders/${order.id}/payment/fallback`, { method: 'POST' });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) setNotice(body.error || 'Gagal beralih ke GoPay');
    await load();
    setBusy(false);
  }

  async function sendProof() {
    if (!order || !proofFile) return;
    if (proofFile.size > 5 * 1024 * 1024) return setNotice('Ukuran gambar maksimal 5 MB.');
    setBusy(true);
    try {
      const proofData = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Gagal membaca file'));
        reader.readAsDataURL(proofFile);
      });
      const response = await fetch(`/api/orders/${order.id}/payment-proof`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ proofData }) });
      const body = await response.json();
      setNotice(response.ok ? 'Bukti terkirim. Admin akan memverifikasi.' : body.error || 'Gagal mengirim bukti');
      await load();
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <SiteLayout><div className="container-page max-w-3xl py-8"><div className="h-80 animate-pulse rounded-lg bg-[#e6e6e6]" /></div></SiteLayout>;
  if (!order) {
    return <SiteLayout><div className="container-page py-20 text-center"><h1 className="text-2xl font-semibold">Pesanan tidak ditemukan</h1><a href="/orders" className="btn-primary mt-6">Pesanan saya</a></div></SiteLayout>;
  }

  const paid = order.status === 'PAID';
  const step = paid ? 3 : order.status === 'WAITING_PAYMENT' || order.status === 'PAYMENT_SUBMITTED' ? 1 : 0;
  const payment = order.payment;
  const slug = order.productSlug || 'donasix3';

  return (
    <SiteLayout>
      <div className="container-page max-w-3xl py-8">
        <div className="card p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-4">
              <AppIcon product={{ name: order.productName || 'LeonXLab', icon: order.productIcon || null }} size={56} />
              <div>
                <div className="text-[13px] text-[color:var(--ink-2)]">Pesanan {order.dx3Code}</div>
                <h1 className="text-xl font-semibold">{order.productName} · {order.licenseType || 'Lisensi'}</h1>
                <div className="text-[13px] text-[color:var(--ink-2)]">{order.title} · {order.organizer}</div>
              </div>
            </div>
            <div className="text-right">
              <div className="text-[13px] text-[color:var(--ink-2)]">Total</div>
              <div className="text-xl font-semibold">{rupiah(order.total)}</div>
            </div>
          </div>

          {order.status !== 'EXPIRED' && order.status !== 'CANCELLED' && (
            <ol className="mt-6 grid grid-cols-3 gap-1">
              {STEPS.map((label, index) => (
                <li key={label}>
                  <div className={`h-1 rounded-full ${index < step ? 'bg-[#0f7b0f]' : index === step ? 'bg-[color:var(--accent)]' : 'bg-[#e0e0e0]'}`} />
                  <div className={`mt-2 text-xs ${index <= step ? 'font-semibold' : 'text-[color:var(--ink-3)]'}`}>{label}</div>
                </li>
              ))}
            </ol>
          )}
        </div>

        {paid && slug === 'donasix3' && order.licenseCode && (
          <Panel title="Pembayaran berhasil, lisensi aktif" tone="success">
            <p className="text-[13px] text-[color:var(--ink-2)]">Buka Fabiola lalu masukkan kode di bawah. Kode juga dikirim ke WhatsApp Anda.</p>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded border border-[color:var(--line)] bg-[#f9f9f9] px-4 py-3">
              <span className="font-mono text-xl font-semibold tracking-[0.1em]">{order.licenseCode}</span>
              <CopyButton value={order.licenseCode} label="Salin kode" />
            </div>
            {order.licenseExpiresAt && <p className="mt-3 text-[13px]">Berlaku hingga <b>{longDate(order.licenseExpiresAt)}</b></p>}
            {order.offlineLicenseCode && (
              <details className="mt-4 text-[13px]">
                <summary className="cursor-pointer link">Kode offline untuk PC tanpa internet</summary>
                <div className="mt-2 break-all rounded bg-[#f9f9f9] p-3 font-mono text-xs text-[color:var(--ink-2)]">{order.offlineLicenseCode}</div>
                <div className="mt-2"><CopyButton value={order.offlineLicenseCode} label="Salin kode offline" /></div>
              </details>
            )}
          </Panel>
        )}

        {paid && order.licenseManager && (
          <Panel title={`License Manager aktif hingga ${longDate(order.licenseManager.expiresAt)}`} tone="success">
            <p className="text-[13px] text-[color:var(--ink-2)]">Simpan API key di server Anda, jangan di aplikasi klien. Account ID dan public key aman dipakai di aplikasi.</p>
            <div className="mt-4 space-y-4">
              <Secret label="Account ID (publik)" value={order.licenseManager.accountId} />
              <Secret label="API key (rahasia, untuk server)" value={order.licenseManager.apiKey} />
              <div>
                <div className="label">Public key Ed25519 (verifikasi respons secara offline)</div>
                <pre className="code overflow-x-auto text-xs">{order.licenseManager.publicKey}</pre>
                <div className="mt-2"><CopyButton value={order.licenseManager.publicKey} label="Salin public key" /></div>
              </div>
            </div>
            <a href="/docs/license-manager" className="btn-primary mt-5">Buka dokumentasi API</a>
          </Panel>
        )}

        {paid && order.releaseHub && (
          <Panel title={`ReleaseHub aktif hingga ${longDate(order.releaseHub.expiresAt)}`} tone="success">
            <p className="text-[13px] text-[color:var(--ink-2)]">Project ID dipakai aplikasi Anda untuk cek update (publik). API key dan webhook secret bersifat rahasia.</p>
            <div className="mt-4 space-y-4">
              <Secret label="Project ID (publik)" value={order.releaseHub.projectId} />
              <Secret label="API key (rahasia, untuk konsol & CI)" value={order.releaseHub.apiKey} />
              <Secret label="Webhook secret (verifikasi tanda tangan webhook)" value={order.releaseHub.webhookSecret} />
              <Secret label="Endpoint cek update" value={`${window.location.origin}/api/rh/v1/projects/${order.releaseHub.projectId}/latest?current=1.0.0`} />
            </div>
            <div className="mt-5 flex flex-wrap gap-2">
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  // Hand the API key to the console through this tab's session storage, never the URL.
                  try { sessionStorage.setItem('releasehub_api_key', order.releaseHub!.apiKey); } catch { /* private mode: console asks for the key */ }
                  window.location.href = '/console/releasehub';
                }}
              >
                Buka konsol ReleaseHub
              </button>
              <a href="/docs/releasehub" className="btn-outline">Dokumentasi API</a>
            </div>
          </Panel>
        )}

        {order.status === 'WAITING_PAYMENT' && payment && (
          <section className="card mt-4 p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-semibold">Scan QRIS untuk membayar</h2>
              {countdown && <span className={`text-[13px] ${countdown.ms < 120000 ? 'font-semibold text-[#a4262c]' : 'text-[color:var(--ink-2)]'}`}>Sisa waktu {countdown.ms > 0 ? countdown.text : 'habis'}</span>}
            </div>
            <div className="mt-5 grid items-center gap-8 md:grid-cols-[240px_1fr]">
              <div className="rounded border border-[color:var(--line)] bg-white p-3">
                {payment.qrImage ? <img src={payment.qrImage} alt="QRIS pembayaran" className="w-full" /> : <div className="aspect-square bg-[#f3f3f3]" />}
              </div>
              <div>
                <div className="text-[13px] text-[color:var(--ink-2)]">Total yang dibayar</div>
                <div className="text-3xl font-semibold">{rupiah(payment.totalPayment)}</div>
                <dl className="mt-4 space-y-1.5 text-[13px]">
                  <div className="flex justify-between"><dt className="text-[color:var(--ink-2)]">Harga</dt><dd>{rupiah(payment.amount)}</dd></div>
                  {payment.fee > 0 && <div className="flex justify-between"><dt className="text-[color:var(--ink-2)]">Biaya layanan</dt><dd>{rupiah(payment.fee)}</dd></div>}
                  <div className="flex justify-between"><dt className="text-[color:var(--ink-2)]">Metode</dt><dd>{payment.provider === 'pakasir' ? 'QRIS' : 'GoPay QRIS (cadangan)'}</dd></div>
                </dl>
                {payment.provider === 'gopay' && <p className="mt-3 rounded bg-[#fff4ce] px-3 py-2 text-[13px]">Bayar tepat {rupiah(payment.totalPayment)} agar terdeteksi.</p>}
                {payment.isSandbox && <p className="mt-3 rounded bg-[#fff4ce] px-3 py-2 text-[13px]">Mode sandbox: pembayaran uji coba.</p>}
                <p className="mt-4 text-[13px] text-[color:var(--ink-2)]">Halaman ini diperbarui sendiri setelah pembayaran masuk.</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  {payment.paymentLink && <a href={payment.paymentLink} target="_blank" rel="noreferrer" className="btn-primary">Buka halaman pembayaran</a>}
                  {payment.provider === 'pakasir' && <button className="btn-outline" disabled={busy} onClick={() => void switchBackup()}>Pakai GoPay QRIS</button>}
                </div>
              </div>
            </div>
            {payment.provider === 'lxpay' && (
              <p className="mt-3 rounded bg-[#e5f1fb] px-3 py-2 text-[13px]">
                Bayar tepat <b>{rupiah(payment.totalPayment)}</b> (termasuk kode unik) ke QRIS di atas. Halaman ini diperbarui sendiri setelah pembayaran masuk.
              </p>
            )}
            {payment.provider === 'gopay' && (
              <div className="mt-6 border-t border-[color:var(--line)] pt-5">
                <p className="text-[13px] text-[color:var(--ink-2)]">Sudah bayar tapi belum terdeteksi? Kirim foto bukti pembayaran.</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setProofFile(e.target.files?.[0] || null)} className="input min-w-0 flex-1" />
                  <button className="btn-dark" disabled={busy || !proofFile} onClick={() => void sendProof()}>Kirim bukti</button>
                </div>
              </div>
            )}
          </section>
        )}

        {order.status === 'PAYMENT_SUBMITTED' && <section className="card mt-4 p-6">Bukti pembayaran sudah diterima dan sedang diverifikasi admin.</section>}
        {order.status === 'EXPIRED' && <section className="card mt-4 p-6">Waktu pembayaran habis. <a href={`/products/${slug}`} className="link">Buat pesanan baru</a>.</section>}
        {order.status === 'CANCELLED' && <section className="card mt-4 p-6">Pesanan telah dibatalkan. <a href={`/products/${slug}`} className="link">Buat pesanan baru</a>.</section>}
        {order.status === 'WAITING_PAYMENT' && (
          <div className="mt-4 text-center">
            <button type="button" className="btn-ghost text-[13px]" disabled={cancelling}
              onClick={() => {
                if (!window.confirm('Batalkan pesanan ini? Tindakan tidak bisa diurungkan.')) return;
                setCancelling(true);
                fetch(`/api/orders/${id}/cancel`, { method: 'POST' })
                  .then((r) => r.json())
                  .then((result) => { setNotice(result.ok ? 'Pesanan dibatalkan.' : result.error || 'Gagal membatalkan'); void load(); })
                  .catch(() => setNotice('Gagal membatalkan'))
                  .finally(() => setCancelling(false));
              }}>{cancelling ? 'Membatalkan…' : 'Batalkan pesanan'}</button>
          </div>
        )}
        {notice && <p className="mt-4 rounded bg-[#ebebeb] px-4 py-3 text-[13px]">{notice}</p>}
        <p className="mt-6 text-center text-xs text-[color:var(--ink-3)]">Simpan tautan halaman ini untuk melihat status dan kode kapan saja. Dibuat {new Date(order.createdAt).toLocaleString('id-ID')}.</p>
      </div>
    </SiteLayout>
  );
}
