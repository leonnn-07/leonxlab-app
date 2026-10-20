import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { CheckCircle2, Clock, Copy, ExternalLink, RefreshCw, ShieldCheck, Upload, WalletCards } from 'lucide-react';

interface Payment {
  provider: 'pakasir' | 'gopay';
  method: string;
  status: string;
  amount: number;
  fee: number;
  totalPayment: number;
  qrImage: string | null;
  vaNumber: string | null;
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
  proofUrl?: string | null;
  total: number;
  createdAt: string;
  paidAt?: string | null;
  payment: Payment | null;
}

const STATUS_LABEL: Record<string, { text: string; tone: string }> = {
  WAITING_PAYMENT: { text: 'Menunggu pembayaran', tone: 'text-amber-300 border-amber-500/40 bg-amber-500/10' },
  PAYMENT_SUBMITTED: { text: 'Bukti dikirim — menunggu verifikasi', tone: 'text-sky-300 border-sky-500/40 bg-sky-500/10' },
  PAID: { text: 'Lunas', tone: 'text-emerald-300 border-emerald-500/40 bg-emerald-500/10' },
  EXPIRED: { text: 'Kedaluwarsa', tone: 'text-slate-300 border-slate-600 bg-slate-800' },
  CANCELLED: { text: 'Dibatalkan', tone: 'text-slate-300 border-slate-600 bg-slate-800' },
};

function rupiah(value: number) {
  return `Rp ${Number(value || 0).toLocaleString('id-ID')}`;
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
  const minutes = Math.floor(ms / 60000);
  const seconds = Math.floor((ms % 60000) / 1000);
  return { ms, text: `${minutes}:${String(seconds).padStart(2, '0')}` };
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => { void navigator.clipboard.writeText(value).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1500); }); }}
      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-cyan-500"
    >
      <Copy className="h-3.5 w-3.5" /> {copied ? 'Tersalin' : label}
    </button>
  );
}

export function OrderDetailPage() {
  const { id } = useParams();
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const response = await fetch(`/api/orders/${id}`);
      if (!response.ok) throw new Error('Order not found');
      setOrder(await response.json());
      setError('');
    } catch {
      setError('Order tidak ditemukan atau belum tersedia.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { void load(); }, [load]);

  // Poll only while the payment can still change; webhook confirmation usually lands within seconds.
  const waiting = order?.status === 'WAITING_PAYMENT' || order?.status === 'PAYMENT_SUBMITTED';
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void load(); }, 4000);
    return () => window.clearInterval(timer);
  }, [waiting, load]);

  const countdown = useCountdown(order?.status === 'WAITING_PAYMENT' ? order.payment?.expiresAt : null);

  async function switchToGopay() {
    if (!order) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/orders/${order.id}/payment/fallback`, { method: 'POST' });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'Gagal beralih ke GoPay');
      await load();
    } catch (fallbackError) {
      setNotice(fallbackError instanceof Error ? fallbackError.message : 'Gagal beralih ke GoPay');
    } finally {
      setBusy(false);
    }
  }

  async function submitProof() {
    if (!order || !proofFile) return;
    if (proofFile.size > 5 * 1024 * 1024) {
      setNotice('Ukuran gambar maksimal 5 MB.');
      return;
    }
    setBusy(true);
    try {
      const proofData = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('File read failed'));
        reader.readAsDataURL(proofFile);
      });
      const response = await fetch(`/api/orders/${order.id}/payment-proof`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ proofData }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'Gagal mengirim bukti');
      setNotice('Bukti pembayaran terkirim. Admin akan memverifikasi.');
      await load();
    } catch (proofError) {
      setNotice(proofError instanceof Error ? proofError.message : 'Gagal mengirim bukti');
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <main className="min-h-screen bg-slate-950 px-4 py-10 text-slate-100"><div className="mx-auto max-w-2xl rounded-2xl border border-slate-800 bg-slate-900 p-8 text-slate-300">Memuat order…</div></main>;
  }

  if (error || !order) {
    return <main className="min-h-screen bg-slate-950 px-4 py-10 text-slate-100"><div className="mx-auto max-w-xl rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center"><h1 className="text-2xl font-bold">Tracking Order</h1><p className="mt-3 text-slate-400">{error || 'Order tidak ditemukan.'}</p><a href="/orders" className="mt-6 inline-block rounded bg-cyan-500 px-4 py-2 font-semibold text-slate-950">Kembali ke Orders</a></div></main>;
  }

  const status = STATUS_LABEL[order.status] || { text: order.status, tone: 'text-slate-300 border-slate-600 bg-slate-800' };
  const payment = order.payment;

  return (
    <main className="min-h-screen bg-slate-950 px-4 py-10 text-slate-100">
      <div className="mx-auto max-w-3xl space-y-5">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-[0.25em] text-cyan-400">{order.productName || 'DonasiX3'} · Pesanan</p>
            <h1 className="mt-2 text-3xl font-bold">{order.title || 'Pesanan'}</h1>
            <p className="mt-1 text-sm text-slate-400">{order.organizer || '-'} · {order.year || '-'} · {order.licenseType || 'Lisensi'}</p>
          </div>
          <span className={`rounded-full border px-3 py-1 text-sm font-semibold ${status.tone}`}>{status.text}</span>
        </header>

        {order.status === 'PAID' && order.licenseCode && (
          <section className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-6">
            <p className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-300"><CheckCircle2 className="h-4 w-4" /> Pembayaran terkonfirmasi</p>
            <p className="mt-1 text-sm text-emerald-100/80">Masukkan kode ini di DonasiX3 → Aktivasi Lisensi. Kode juga dikirim ke WhatsApp Anda.</p>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-400/30 bg-slate-950 px-4 py-3">
              <span className="font-mono text-2xl font-bold tracking-[0.15em] text-emerald-300">{order.licenseCode}</span>
              <CopyButton value={order.licenseCode} label="Salin kode" />
            </div>
            {order.licenseExpiresAt && <p className="mt-3 text-sm text-emerald-200">Berlaku hingga {new Date(order.licenseExpiresAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}</p>}
            {order.offlineLicenseCode && (
              <details className="mt-4 text-sm text-slate-300">
                <summary className="cursor-pointer text-slate-400">Kode offline (untuk PC tanpa internet)</summary>
                <div className="mt-2 break-all rounded-lg border border-slate-800 bg-slate-950 p-3 font-mono text-xs text-slate-400">{order.offlineLicenseCode}</div>
                <div className="mt-2"><CopyButton value={order.offlineLicenseCode} label="Salin kode offline" /></div>
              </details>
            )}
          </section>
        )}

        {order.status === 'WAITING_PAYMENT' && payment && (
          <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="inline-flex items-center gap-2 text-lg font-bold"><WalletCards className="h-5 w-5 text-cyan-300" /> Scan QRIS untuk membayar</h2>
              {countdown && (
                <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm ${countdown.ms < 120000 ? 'border-red-500/50 text-red-300' : 'border-slate-700 text-slate-300'}`}>
                  <Clock className="h-4 w-4" /> {countdown.ms > 0 ? countdown.text : 'Waktu habis'}
                </span>
              )}
            </div>
            <div className="mt-5 grid gap-6 md:grid-cols-[240px_1fr]">
              <div className="rounded-2xl bg-white p-3">
                {payment.qrImage ? <img src={payment.qrImage} alt="QRIS pembayaran" className="w-full" /> : <div className="aspect-square" />}
              </div>
              <dl className="space-y-3 text-sm">
                <div className="flex justify-between gap-3"><dt className="text-slate-400">Total dibayar</dt><dd className="text-2xl font-bold text-cyan-300">{rupiah(payment.totalPayment)}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-slate-400">Harga lisensi</dt><dd>{rupiah(payment.amount)}</dd></div>
                {payment.fee > 0 && <div className="flex justify-between gap-3"><dt className="text-slate-400">Biaya layanan</dt><dd>{rupiah(payment.fee)}</dd></div>}
                <div className="flex justify-between gap-3"><dt className="text-slate-400">Metode</dt><dd>{payment.provider === 'pakasir' ? 'QRIS (Pakasir)' : 'GoPay QRIS (cadangan)'}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-slate-400">Kode pesanan</dt><dd className="font-mono">{order.dx3Code}</dd></div>
                {payment.isSandbox && <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-amber-200">Mode sandbox Pakasir — pembayaran uji coba.</p>}
                <p className="inline-flex items-center gap-2 text-slate-400"><RefreshCw className="h-4 w-4 animate-spin [animation-duration:3s]" /> Status diperbarui otomatis setelah pembayaran masuk.</p>
                {payment.provider === 'gopay' && <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-amber-200">Bayar tepat {rupiah(payment.totalPayment)} agar terdeteksi otomatis.</p>}
              </dl>
            </div>
            <div className="mt-6 flex flex-wrap gap-3 border-t border-slate-800 pt-4">
              {payment.paymentLink && (
                <a href={payment.paymentLink} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl bg-cyan-500 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-cyan-400">
                  <ExternalLink className="h-4 w-4" /> Buka halaman pembayaran
                </a>
              )}
              {payment.provider === 'pakasir' && (
                <button type="button" disabled={busy} onClick={() => void switchToGopay()} className="rounded-xl border border-slate-700 px-4 py-2.5 text-sm font-semibold text-slate-300 hover:border-slate-500 disabled:opacity-50">
                  QR tidak bisa dibayar? Pakai GoPay QRIS
                </button>
              )}
            </div>
            {payment.provider === 'gopay' && (
              <div className="mt-5 space-y-3 rounded-xl border border-slate-800 bg-slate-950 p-4">
                <p className="text-sm text-slate-300">Sudah bayar tapi belum terdeteksi? Kirim foto bukti pembayaran.</p>
                <div className="flex flex-wrap gap-3">
                  <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setProofFile(e.target.files?.[0] || null)} className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm" />
                  <button type="button" disabled={busy || !proofFile} onClick={() => void submitProof()} className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-sm font-bold text-slate-950 disabled:opacity-50">
                    <Upload className="h-4 w-4" /> Kirim bukti
                  </button>
                </div>
              </div>
            )}
          </section>
        )}

        {order.status === 'EXPIRED' && (
          <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6 text-slate-300">
            Waktu pembayaran habis. <a href="/products/donasix3" className="font-semibold text-cyan-300">Buat pesanan baru</a>.
          </section>
        )}

        {notice && <p className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm text-slate-200">{notice}</p>}

        <section className="grid gap-4 rounded-2xl border border-slate-800 bg-slate-900 p-5 text-sm sm:grid-cols-3">
          <div><p className="text-xs uppercase tracking-[0.2em] text-slate-500">Nominal</p><p className="mt-1 font-semibold">{rupiah(order.total)}</p></div>
          <div><p className="text-xs uppercase tracking-[0.2em] text-slate-500">Dibuat</p><p className="mt-1">{new Date(order.createdAt).toLocaleString('id-ID')}</p></div>
          <div><p className="text-xs uppercase tracking-[0.2em] text-slate-500">Order ID</p><p className="mt-1 break-all font-mono text-xs text-slate-400">{order.id}</p></div>
        </section>

        <p className="inline-flex items-center gap-2 text-xs text-slate-500"><ShieldCheck className="h-4 w-4" /> Simpan tautan halaman ini untuk melihat status dan kode lisensi kapan saja.</p>
      </div>
    </main>
  );
}
