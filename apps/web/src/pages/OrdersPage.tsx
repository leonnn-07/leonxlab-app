import { useCallback, useEffect, useState } from 'react';

interface Order {
  id: string;
  title?: string;
  organizer?: string;
  status: string;
  licenseCode?: string;
  licenseExpiresAt?: string;
  total: number;
  createdAt: string;
  productName?: string;
}

const STATUS_TEXT: Record<string, string> = {
  WAITING_PAYMENT: 'Menunggu pembayaran',
  PAYMENT_SUBMITTED: 'Menunggu verifikasi',
  PAID: 'Lunas',
  EXPIRED: 'Kedaluwarsa',
  CANCELLED: 'Dibatalkan',
};

/**
 * Order history requires a WhatsApp OTP login: listing by phone number alone would let anyone
 * read other customers' license codes.
 */
export function OrdersPage() {
  const [state, setState] = useState<'checking' | 'login' | 'ready'>('checking');
  const [orders, setOrders] = useState<Order[]>([]);
  const [phone, setPhone] = useState(() => localStorage.getItem('leonxlab_phone') || '');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const loadOrders = useCallback(async () => {
    const response = await fetch('/api/orders/mine', { credentials: 'include' });
    if (response.status === 401) {
      setState('login');
      return;
    }
    setOrders(response.ok ? await response.json() : []);
    setState('ready');
  }, []);

  useEffect(() => { void loadOrders(); }, [loadOrders]);

  async function requestOtp() {
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch('/api/auth/request-otp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone }) });
      const body = await response.json();
      if (!response.ok || !body.ok) throw new Error(body.message || 'Gagal mengirim OTP');
      setOtpSent(true);
      setMessage('Kode OTP dikirim ke WhatsApp Anda.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Gagal mengirim OTP');
    } finally {
      setBusy(false);
    }
  }

  async function login() {
    setBusy(true);
    setMessage('');
    try {
      let response = await fetch('/api/auth/login', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone, otp }) });
      let body = await response.json();
      if (response.status === 401 && /belum terdaftar/i.test(body.message || '')) {
        // First purchase: create the account on the fly with the same OTP.
        response = await fetch('/api/auth/register', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone, otp, name: 'Pelanggan' }) });
        body = await response.json();
      }
      if (!response.ok || !body.ok) throw new Error(body.message || 'Login gagal');
      localStorage.setItem('leonxlab_phone', phone);
      await loadOrders();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Login gagal');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-950 px-4 py-10 text-slate-100">
      <div className="mx-auto max-w-4xl">
        <header className="mb-8 flex items-center justify-between">
          <div><p className="text-xs uppercase tracking-[0.25em] text-cyan-400">Orders</p><h1 className="mt-2 text-3xl font-bold">Pesanan Saya</h1></div>
          <a href="/" className="rounded border border-slate-700 px-3 py-2 text-sm">Home</a>
        </header>

        {state === 'checking' && <p className="text-slate-400">Memuat…</p>}

        {state === 'login' && (
          <form
            onSubmit={(event) => { event.preventDefault(); void (otpSent ? login() : requestOtp()); }}
            className="max-w-md space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-6"
          >
            <p className="text-sm text-slate-300">Masuk dengan nomor WhatsApp yang dipakai saat membeli.</p>
            <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0812xxxxxxxx" inputMode="tel" disabled={otpSent}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5" />
            {otpSent && (
              <input value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="6 digit OTP" inputMode="numeric" autoFocus
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 font-mono tracking-[0.3em]" />
            )}
            <button disabled={busy || (otpSent ? otp.length !== 6 : phone.replace(/\D/g, '').length < 9)} className="w-full rounded-lg bg-cyan-500 px-4 py-2.5 font-semibold text-slate-950 disabled:opacity-50">
              {otpSent ? 'Masuk' : 'Kirim OTP via WhatsApp'}
            </button>
            {message && <p className="text-sm text-slate-300">{message}</p>}
          </form>
        )}

        {state === 'ready' && (orders.length === 0 ? (
          <p className="rounded border border-slate-800 bg-slate-900 p-5 text-slate-400">Belum ada pesanan untuk nomor ini.</p>
        ) : (
          <div className="space-y-3">
            {orders.map((order) => (
              <a key={order.id} href={`/orders/${order.id}`} className="block rounded-2xl border border-slate-800 bg-slate-900 p-5 transition hover:border-cyan-500/60">
                <div className="flex flex-wrap justify-between gap-3">
                  <h2 className="text-lg font-semibold text-cyan-300">{order.title || order.productName || 'DonasiX3'}</h2>
                  <span className="rounded bg-slate-800 px-2 py-1 text-xs">{STATUS_TEXT[order.status] || order.status}</span>
                </div>
                <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm text-slate-400">
                  <span>{order.organizer || '-'}</span>
                  <span>Rp {Number(order.total).toLocaleString('id-ID')}</span>
                  <span>{new Date(order.createdAt).toLocaleDateString('id-ID')}</span>
                  {order.licenseCode && <span className="font-mono text-emerald-300">{order.licenseCode}</span>}
                </div>
              </a>
            ))}
          </div>
        ))}
      </div>
    </main>
  );
}
