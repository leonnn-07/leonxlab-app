import { useEffect, useState } from 'react';

function normalizeWA(raw: string) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('62')) return digits;
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  return digits;
}

interface Order {
  id: string;
  title?: string;
  organizer?: string;
  year?: number;
  status: string;
  dx3Code?: string;
  licenseCode?: string;
  total: number;
  currency: string;
  createdAt: string;
}

export function OrdersPage() {
  const [phone, setPhone] = useState(() => localStorage.getItem('leonxlab_phone') || '');
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(false);

  async function loadOrders() {
    const normalized = normalizeWA(phone);
    if (!normalized) return;
    setLoading(true);
    try {
      const response = await fetch(`/api/orders/by-phone/${normalized}`);
      if (response.ok) {
        setOrders(await response.json());
      } else {
        setOrders([]);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void loadOrders(); }, []);

  return (
    <main className="min-h-screen bg-slate-950 px-4 py-10 text-slate-100">
      <div className="mx-auto max-w-5xl">
        <header className="mb-8 flex items-center justify-between">
          <div><p className="text-xs uppercase tracking-[0.25em] text-cyan-400">Orders</p><h1 className="mt-2 text-3xl font-bold">Pesanan Saya</h1></div>
          <a href="/" className="rounded border border-slate-700 px-3 py-2 text-sm">Home</a>
        </header>
        <form onSubmit={(event) => { event.preventDefault(); localStorage.setItem('leonxlab_phone', normalizeWA(phone)); void loadOrders(); }} className="mb-6 flex gap-3">
          <input value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="Nomor WhatsApp" className="flex-1 rounded border border-slate-700 bg-slate-900 px-3 py-2" />
          <button className="rounded bg-cyan-500 px-4 py-2 font-semibold text-slate-950">Lacak</button>
        </form>
        {loading ? <p className="text-slate-400">Memuat pesanan...</p> : orders.length === 0 ? <p className="rounded border border-slate-800 bg-slate-900 p-5 text-slate-400">Belum ada pesanan untuk nomor ini.</p> : (
          <div className="space-y-4">{orders.map((order) => <article key={order.id} className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <div className="flex flex-wrap justify-between gap-3"><h2 className="text-lg font-semibold text-cyan-300">{order.title || 'DonasiX3'}</h2><span className="rounded bg-slate-800 px-2 py-1 text-xs">{order.status}</span></div>
            <div className="mt-3 grid gap-3 text-sm text-slate-300 sm:grid-cols-2"><p>Penyelenggara: {order.organizer || '-'}</p><p>Tahun: {order.year || '-'}</p><p>Nominal: Rp {Number(order.total).toLocaleString('id-ID')}</p><p>Order ID: {order.id}</p></div>
            <p className="mt-4 border-t border-slate-800 pt-3 text-sm">License code: <strong className="font-mono text-emerald-300">{order.licenseCode || '-'}</strong></p>
          </article>)}</div>
        )}
      </div>
    </main>
  );
}
