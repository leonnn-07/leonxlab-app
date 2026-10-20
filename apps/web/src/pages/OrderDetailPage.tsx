import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import { BookOpen, Check, CheckCircle2, Clock, Copy, ExternalLink, KeyRound, RefreshCw, Upload } from 'lucide-react';
import { ProductIcon, SiteLayout, rupiah } from '../components/site';

interface Payment {
  provider: 'pakasir' | 'gopay';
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
  total: number;
  createdAt: string;
  payment: Payment | null;
  licenseManager: { accountId: string; apiKey: string; publicKey: string; status: string; expiresAt: string; licenses: number } | null;
}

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

function CopyButton({ value, label = 'Salin' }: { value: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="btn-outline shrink-0 px-3 py-2" onClick={() => void navigator.clipboard.writeText(value).then(() => { setDone(true); window.setTimeout(() => setDone(false), 1500); })}>
      {done ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}{done ? 'Tersalin' : label}
    </button>
  );
}

function Secret({ label, value, mono = true, children }: { label: string; value: string; mono?: boolean; children?: ReactNode }) {
  return (
    <div>
      <div className="label">{label}</div>
      <div className="flex items-center gap-2">
        <div className={`min-w-0 flex-1 truncate rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 ${mono ? 'font-mono text-sm' : ''}`}>{value}</div>
        <CopyButton value={value} />
      </div>
      {children}
    </div>
  );
}

const STEPS = ['Pesanan dibuat', 'Pembayaran', 'Aktif'];

export function OrderDetailPage() {
  const { id } = useParams();
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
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

  if (loading) return <SiteLayout><div className="container-page py-16"><div className="card mx-auto h-96 max-w-3xl animate-pulse bg-slate-100" /></div></SiteLayout>;
  if (!order) {
    return <SiteLayout><div className="container-page py-20 text-center"><h1 className="text-2xl font-bold">Pesanan tidak ditemukan</h1><a href="/orders" className="btn-primary mt-6">Pesanan saya</a></div></SiteLayout>;
  }

  const paid = order.status === 'PAID';
  const step = paid ? 2 : order.status === 'WAITING_PAYMENT' || order.status === 'PAYMENT_SUBMITTED' ? 1 : 0;
  const payment = order.payment;
  const isLm = order.productSlug === 'license-manager';

  return (
    <SiteLayout>
      <div className="container-page max-w-4xl py-10">
        <div className="card p-6 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-4">
              <ProductIcon slug={order.productSlug || 'donasix3'} size="lg" />
              <div>
                <div className="text-sm text-slate-500">Pesanan #{order.dx3Code}</div>
                <h1 className="text-2xl font-extrabold">{order.productName} · {order.licenseType || 'Lisensi'}</h1>
                <div className="text-sm text-slate-500">{order.title} · {order.organizer}</div>
              </div>
            </div>
            <div className="text-right">
              <div className="text-sm text-slate-500">Total</div>
              <div className="text-2xl font-extrabold">{rupiah(order.total)}</div>
            </div>
          </div>

          {order.status !== 'EXPIRED' && order.status !== 'CANCELLED' && (
            <ol className="mt-8 grid grid-cols-3 gap-2">
              {STEPS.map((label, index) => (
                <li key={label} className="flex flex-col items-center text-center">
                  <span className={`flex h-9 w-9 items-center justify-center rounded-full text-sm font-bold ${index < step || paid ? 'bg-emerald-500 text-white' : index === step ? 'bg-blue-600 text-white ring-4 ring-blue-100' : 'bg-slate-100 text-slate-400'}`}>
                    {index < step || paid ? <Check className="h-4 w-4" /> : index + 1}
                  </span>
                  <span className={`mt-2 text-xs font-medium ${index <= step ? 'text-slate-800' : 'text-slate-400'}`}>{label}</span>
                </li>
              ))}
            </ol>
          )}
        </div>

        {paid && !isLm && order.licenseCode && (
          <section className="card mt-6 border-emerald-200 p-6 sm:p-8">
            <div className="flex items-center gap-2 font-semibold text-emerald-700"><CheckCircle2 className="h-5 w-5" /> Pembayaran berhasil — lisensi aktif</div>
            <p className="mt-1 text-sm text-slate-600">Buka DonasiX3 → masukkan kode di bawah. Kode juga dikirim ke WhatsApp Anda.</p>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-dashed border-emerald-300 bg-emerald-50 px-5 py-4">
              <span className="font-mono text-2xl font-bold tracking-[0.12em]">{order.licenseCode}</span>
              <CopyButton value={order.licenseCode} label="Salin kode" />
            </div>
            {order.licenseExpiresAt && <p className="mt-3 text-sm text-slate-600">Berlaku hingga <b>{new Date(order.licenseExpiresAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}</b></p>}
            {order.offlineLicenseCode && (
              <details className="mt-4 rounded-xl bg-slate-50 p-4 text-sm">
                <summary className="cursor-pointer font-medium text-slate-700">Kode offline (PC tanpa internet)</summary>
                <div className="mt-3 break-all font-mono text-xs text-slate-500">{order.offlineLicenseCode}</div>
                <div className="mt-3"><CopyButton value={order.offlineLicenseCode} label="Salin kode offline" /></div>
              </details>
            )}
          </section>
        )}

        {paid && isLm && order.licenseManager && (
          <section className="card mt-6 border-blue-200 p-6 sm:p-8">
            <div className="flex items-center gap-2 font-semibold text-blue-700"><KeyRound className="h-5 w-5" /> License Manager aktif hingga {new Date(order.licenseManager.expiresAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}</div>
            <p className="mt-1 text-sm text-slate-600">Simpan API key di server Anda — jangan ditaruh di aplikasi klien. Account ID dan public key aman dipakai di aplikasi.</p>
            <div className="mt-5 space-y-4">
              <Secret label="Account ID (publik)" value={order.licenseManager.accountId} />
              <Secret label="API key (rahasia, untuk server)" value={order.licenseManager.apiKey} />
              <div>
                <div className="label">Public key Ed25519 (verifikasi respons secara offline)</div>
                <pre className="code overflow-x-auto text-xs">{order.licenseManager.publicKey}</pre>
                <div className="mt-2"><CopyButton value={order.licenseManager.publicKey} label="Salin public key" /></div>
              </div>
            </div>
            <a href="/docs/license-manager" className="btn-primary mt-6"><BookOpen className="h-4 w-4" /> Buka dokumentasi API</a>
          </section>
        )}

        {order.status === 'WAITING_PAYMENT' && payment && (
          <section className="card mt-6 p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-bold">Scan QRIS untuk membayar</h2>
              {countdown && <span className={`badge ${countdown.ms < 120000 ? 'bg-red-50 text-red-700' : 'bg-slate-100 text-slate-700'}`}><Clock className="h-3.5 w-3.5" /> {countdown.ms > 0 ? countdown.text : 'Waktu habis'}</span>}
            </div>
            <div className="mt-6 grid items-center gap-8 md:grid-cols-[260px_1fr]">
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                {payment.qrImage ? <img src={payment.qrImage} alt="QRIS pembayaran" className="w-full" /> : <div className="aspect-square bg-slate-100" />}
                <div className="mt-2 text-center text-xs font-semibold tracking-widest text-slate-500">QRIS</div>
              </div>
              <div>
                <div className="text-sm text-slate-500">Total yang dibayar</div>
                <div className="text-4xl font-extrabold text-blue-700">{rupiah(payment.totalPayment)}</div>
                <dl className="mt-4 space-y-1.5 text-sm">
                  <div className="flex justify-between"><dt className="text-slate-500">Harga</dt><dd>{rupiah(payment.amount)}</dd></div>
                  {payment.fee > 0 && <div className="flex justify-between"><dt className="text-slate-500">Biaya layanan</dt><dd>{rupiah(payment.fee)}</dd></div>}
                  <div className="flex justify-between"><dt className="text-slate-500">Metode</dt><dd>{payment.provider === 'pakasir' ? 'QRIS (Pakasir)' : 'GoPay QRIS (cadangan)'}</dd></div>
                </dl>
                {payment.provider === 'gopay' && <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">Bayar tepat {rupiah(payment.totalPayment)} agar terdeteksi otomatis.</p>}
                {payment.isSandbox && <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">Mode sandbox Pakasir — pembayaran uji coba.</p>}
                <p className="mt-4 flex items-center gap-2 text-sm text-slate-500"><RefreshCw className="h-4 w-4 animate-spin [animation-duration:3s]" /> Halaman ini memperbarui otomatis setelah pembayaran masuk.</p>
                <div className="mt-5 flex flex-wrap gap-2">
                  {payment.paymentLink && <a href={payment.paymentLink} target="_blank" rel="noreferrer" className="btn-primary"><ExternalLink className="h-4 w-4" /> Halaman pembayaran</a>}
                  {payment.provider === 'pakasir' && <button className="btn-outline" disabled={busy} onClick={() => void switchBackup()}>Pakai GoPay QRIS</button>}
                </div>
              </div>
            </div>
            {payment.provider === 'gopay' && (
              <div className="mt-6 rounded-2xl bg-slate-50 p-4">
                <p className="text-sm text-slate-600">Sudah bayar tapi belum terdeteksi? Kirim foto bukti pembayaran.</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setProofFile(e.target.files?.[0] || null)} className="input min-w-0 flex-1 py-2" />
                  <button className="btn-dark" disabled={busy || !proofFile} onClick={() => void sendProof()}><Upload className="h-4 w-4" /> Kirim bukti</button>
                </div>
              </div>
            )}
          </section>
        )}

        {order.status === 'PAYMENT_SUBMITTED' && <section className="card mt-6 p-6 text-slate-700">Bukti pembayaran sudah diterima dan sedang diverifikasi admin.</section>}
        {order.status === 'EXPIRED' && <section className="card mt-6 p-6 text-slate-700">Waktu pembayaran habis. <a href={`/products/${order.productSlug || 'donasix3'}`} className="font-semibold text-blue-600">Buat pesanan baru</a>.</section>}
        {notice && <p className="mt-4 rounded-xl bg-slate-100 px-4 py-3 text-sm text-slate-700">{notice}</p>}
        <p className="mt-6 text-center text-xs text-slate-400">Simpan tautan halaman ini untuk melihat status dan kode kapan saja. Dibuat {new Date(order.createdAt).toLocaleString('id-ID')}.</p>
      </div>
    </SiteLayout>
  );
}
