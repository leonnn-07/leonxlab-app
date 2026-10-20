import { useCallback, useEffect, useState } from 'react';
import { ChevronRight, ShoppingBag } from 'lucide-react';
import { SiteLayout, rupiah } from '../components/site';
import { OtpLogin } from '../components/OtpLogin';

interface Order {
  id: string;
  title?: string;
  organizer?: string;
  status: string;
  licenseCode?: string;
  total: number;
  createdAt: string;
  productName?: string;
}

const STATUS: Record<string, { text: string; cls: string }> = {
  WAITING_PAYMENT: { text: 'Menunggu pembayaran', cls: 'bg-amber-50 text-amber-700' },
  PAYMENT_SUBMITTED: { text: 'Diverifikasi', cls: 'bg-blue-50 text-blue-700' },
  PAID: { text: 'Lunas', cls: 'bg-emerald-50 text-emerald-700' },
  EXPIRED: { text: 'Kedaluwarsa', cls: 'bg-slate-100 text-slate-500' },
  CANCELLED: { text: 'Dibatalkan', cls: 'bg-slate-100 text-slate-500' },
};

/** Order history needs a WhatsApp OTP login: listing by phone alone would expose license codes. */
export function OrdersPage() {
  const [state, setState] = useState<'checking' | 'login' | 'ready'>('checking');
  const [orders, setOrders] = useState<Order[]>([]);

  const load = useCallback(async () => {
    const response = await fetch('/api/orders/mine', { credentials: 'include' });
    if (response.status === 401) return setState('login');
    setOrders(response.ok ? await response.json() : []);
    setState('ready');
  }, []);
  useEffect(() => { void load(); }, [load]);

  return (
    <SiteLayout>
      <div className="container-page max-w-4xl py-10">
        {state === 'checking' && <div className="card h-40 animate-pulse bg-slate-100" />}
        {state === 'login' && <OtpLogin title="Lihat pesanan Anda" onDone={() => void load()} />}
        {state === 'ready' && (
          <>
            <h1 className="text-3xl font-extrabold tracking-tight">Pesanan saya</h1>
            {orders.length === 0 ? (
              <div className="card mt-6 p-10 text-center">
                <ShoppingBag className="mx-auto h-10 w-10 text-slate-300" />
                <p className="mt-3 text-slate-600">Belum ada pesanan untuk nomor ini.</p>
                <a href="/store" className="btn-primary mt-5">Lihat produk</a>
              </div>
            ) : (
              <div className="card mt-6 divide-y divide-slate-100">
                {orders.map((order) => (
                  <a key={order.id} href={`/orders/${order.id}`} className="flex items-center gap-4 p-5 transition hover:bg-slate-50">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">{order.productName || 'Produk'}</span>
                        <span className={`badge ${STATUS[order.status]?.cls || 'bg-slate-100 text-slate-600'}`}>{STATUS[order.status]?.text || order.status}</span>
                      </div>
                      <div className="mt-0.5 truncate text-sm text-slate-500">{order.title} · {new Date(order.createdAt).toLocaleDateString('id-ID')}</div>
                      {order.licenseCode && <div className="mt-1 font-mono text-sm text-slate-700">{order.licenseCode}</div>}
                    </div>
                    <div className="text-right font-bold">{rupiah(order.total)}</div>
                    <ChevronRight className="h-5 w-5 text-slate-400" />
                  </a>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </SiteLayout>
  );
}
