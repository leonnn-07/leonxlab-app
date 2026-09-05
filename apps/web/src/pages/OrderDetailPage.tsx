import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';

interface Order {
  id: string;
  title?: string;
  organizer?: string;
  year?: number;
  status: string;
  dx3Code?: string;
  licenseCode?: string;
  licenseExpiresAt?: string;
  proofUrl?: string;
  total: number;
  currency: string;
  createdAt: string;
}

function formatCurrency(value: number) {
  return `Rp ${Number(value || 0).toLocaleString('id-ID')}`;
}

export function OrderDetailPage() {
  const { id } = useParams();
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    async function loadOrder() {
      if (!id) {
        setError('Order tidak ditemukan');
        setLoading(false);
        return;
      }

      try {
        const response = await fetch(`/api/orders/${id}`);
        if (!response.ok) throw new Error('Order not found');
        const json = await response.json();
        setOrder(json);
      } catch {
        setError('Order tidak ditemukan atau belum tersedia.');
      } finally {
        setLoading(false);
      }
    }

    void loadOrder();
  }, [id]);

  if (loading) {
    return <main className="min-h-screen bg-slate-950 px-4 py-10 text-slate-100"><div className="mx-auto max-w-2xl rounded-2xl border border-slate-800 bg-slate-900 p-8 text-slate-300">Memuat order...</div></main>;
  }

  if (error || !order) {
    return <main className="min-h-screen bg-slate-950 px-4 py-10 text-slate-100"><div className="mx-auto max-w-xl rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center"><h1 className="text-2xl font-bold">Tracking Order</h1><p className="mt-3 text-slate-400">{error || 'Order tidak ditemukan.'}</p><a href="/orders" className="mt-6 inline-block rounded bg-cyan-500 px-4 py-2 font-semibold text-slate-950">Kembali ke Orders</a></div></main>;
  }

  return (
    <main className="min-h-screen bg-slate-950 px-4 py-10 text-slate-100">
      <div className="mx-auto max-w-3xl rounded-3xl border border-slate-800 bg-slate-900 p-8">
        <div className="mb-6 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-[0.25em] text-cyan-400">Order Tracking</p>
            <h1 className="mt-2 text-3xl font-bold">{order.title || 'Pesanan'}</h1>
          </div>
          <a href="/orders" className="rounded border border-slate-700 px-3 py-2 text-sm text-slate-200">← Kembali</a>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-slate-800 bg-slate-950 p-4">
            <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Order ID</p>
            <p className="mt-2 font-mono text-lg text-cyan-300">{order.id}</p>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-slate-950 p-4">
            <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Status</p>
            <p className="mt-2 font-semibold text-amber-300">{order.status}</p>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-slate-950 p-4">
            <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Nominal</p>
            <p className="mt-2 font-semibold">{formatCurrency(Number(order.total || 0))}</p>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-slate-950 p-4">
            <p className="text-xs uppercase tracking-[0.2em] text-slate-500">DX3 Code</p>
            <p className="mt-2 font-mono text-lg text-emerald-300">{order.dx3Code || '-'}</p>
          </div>
        </div>

        <div className="mt-6 space-y-4 rounded-2xl border border-slate-800 bg-slate-950 p-5 text-sm text-slate-300">
          <p><span className="text-slate-500">Penyelenggara:</span> {order.organizer || '-'}</p>
          <p><span className="text-slate-500">Tahun:</span> {order.year || '-'}</p>
          <p><span className="text-slate-500">Dibuat:</span> {new Date(order.createdAt).toLocaleString('id-ID')}</p>
        </div>

        {order.status === 'PAID' && order.licenseCode && (
          <section className="mt-6 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-5">
            <p className="text-xs uppercase tracking-[0.24em] text-emerald-300">License tersedia</p>
            <p className="mt-2 text-sm text-emerald-100">Pembayaran sudah dikonfirmasi. Gunakan kode ini untuk aktivasi DonasiX3.</p>
            <p className="mt-4 rounded-xl border border-emerald-400/30 bg-slate-950 px-4 py-3 text-center font-mono text-xl font-bold tracking-wider text-emerald-300">{order.licenseCode}</p>
            {order.licenseExpiresAt && <p className="mt-3 text-sm text-emerald-200">Berlaku hingga: {new Date(order.licenseExpiresAt).toLocaleDateString('id-ID')}</p>}
          </section>
        )}

        {order.proofUrl && (
          <div className="mt-6 overflow-hidden rounded-2xl border border-slate-800 bg-slate-950 p-4">
            <p className="mb-3 text-sm uppercase tracking-[0.24em] text-slate-500">Bukti Pembayaran</p>
            <img src={order.proofUrl.startsWith('http') ? order.proofUrl : `${window.location.origin}${order.proofUrl}`} alt="Bukti pembayaran" className="max-h-96 w-full rounded-xl object-contain" />
          </div>
        )}
      </div>
    </main>
  );
}
