import { useEffect, useState, type FormEvent } from 'react';
import { SiteLayout } from '../components/site';
import { Badge, Field, Notice, Panel, Table, idr, shortDate, dateTime } from './admin/shared';

type Account = {
  accountId: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  status: string;
  balance: number;
  discountPercent: number;
  testMode: boolean;
  webhookUrl?: string | null;
  webhookConfigured: boolean;
  apiKeyLast4?: string | null;
  totalSent: number;
  createdAt: string;
};

type Service = {
  code: string;
  name: string;
  description?: string | null;
  status: string;
  basePrice: number;
  price: number;
  priceFrom: number;
  tiers: { minQty: number; unitPrice: number; priceAfterDiscount: number }[];
};

type Order = {
  reference: string;
  serviceCode: string;
  phone: string;
  status: string;
  price: number;
  attempts: number;
  expiresAt?: string | null;
  sentAt?: string | null;
  verifiedAt?: string | null;
  createdAt: string;
};

type Topup = {
  reference: string;
  amount: number;
  totalAmount: number;
  uniqueCode: number;
  status: string;
  qrisPayload?: string;
  expiresAt?: string | null;
  createdAt: string;
};

type LedgerEntry = {
  type: string;
  direction: string;
  amount: number;
  balanceAfter: number;
  reference?: string | null;
  description?: string | null;
  createdAt: string;
};

type Dashboard = {
  ok: boolean;
  account: Account | null;
  services: Service[];
  orders: Order[];
  topups: Topup[];
  ledger: LedgerEntry[];
};

const ORDER_TONE: Record<string, 'green' | 'amber' | 'red' | 'blue' | 'grey'> = {
  VERIFIED: 'green', SENT: 'blue', PENDING: 'amber', EXPIRED: 'amber', FAILED: 'red',
};
const ORDER_LABEL: Record<string, string> = {
  VERIFIED: 'Terverifikasi', SENT: 'Terkirim', PENDING: 'Diproses', EXPIRED: 'Kedaluwarsa', FAILED: 'Gagal',
};
const LEDGER_LABEL: Record<string, string> = {
  BONUS: 'Bonus', TOPUP: 'Top-up', OTP_SENT: 'Kirim OTP', OTP_REFUND: 'Refund', ADJUSTMENT: 'Penyesuaian',
};

const TABS = [
  { id: 'overview', label: 'Ringkasan' },
  { id: 'send', label: 'Kirim OTP' },
  { id: 'orders', label: 'Order' },
  { id: 'topup', label: 'Top-up' },
  { id: 'ledger', label: 'Mutasi saldo' },
  { id: 'settings', label: 'Pengaturan' },
] as const;

type TabId = (typeof TABS)[number]['id'];

export function OtpPortal() {
  const [data, setData] = useState<Dashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState({ text: '', tone: 'info' as 'info' | 'error' | 'success' });
  const [tab, setTab] = useState<TabId>('overview');
  const [sendForm, setSendForm] = useState({ serviceCode: 'wa-otp', phone: '', qty: 1, metadata: '' });
  const [topupAmount, setTopupAmount] = useState('50000');
  const [revealedKey, setRevealedKey] = useState('');
  const [settings, setSettings] = useState({ name: '', email: '', webhookUrl: '' });

  async function load() {
    setLoading(true);
    try {
      const body = await fetch('/api/otp/portal/dashboard', { credentials: 'include' }).then((r) => r.ok ? r.json() : null);
      setData(body);
      if (body?.account) {
        setSettings({ name: body.account.name || '', email: body.account.email || '', webhookUrl: body.account.webhookUrl || '' });
      }
    } catch {
      setMessage({ text: 'Gagal memuat data akun OTP.', tone: 'error' });
    }
    setLoading(false);
  }

  useEffect(() => { void load(); }, []);

  async function register(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch('/api/otp/portal/register', {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: form.get('name'), phone: form.get('phone'), email: form.get('email') || undefined }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message || 'Pendaftaran gagal');
      if (body.apiKey) {
        setRevealedKey(body.apiKey);
        setMessage({ text: 'Akun OTP dibuat. Simpan API key di bawah — hanya ditampilkan sekali.', tone: 'success' });
      } else {
        setMessage({ text: 'Nomor ini sudah terdaftar sebagai akun OTP.', tone: 'info' });
      }
      await load();
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Pendaftaran gagal.', tone: 'error' });
    }
  }

  async function sendOtp(event: FormEvent) {
    event.preventDefault();
    if (!sendForm.phone.trim()) return setMessage({ text: 'Masukkan nomor tujuan.', tone: 'error' });
    try {
      let metadata: unknown = undefined;
      if (sendForm.metadata.trim()) {
        try { metadata = JSON.parse(sendForm.metadata); } catch { return setMessage({ text: 'Metadata harus JSON yang valid.', tone: 'error' }); }
      }
      const response = await fetch('/api/otp/portal/send-otp', {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ serviceCode: sendForm.serviceCode, phone: sendForm.phone, qty: Number(sendForm.qty) || 1, metadata }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message || 'Gagal mengirim OTP');
      setMessage({ text: `OTP terkirim ke ${body.order.phone}. Biaya ${idr(body.charged.total)}, sisa saldo ${idr(body.balance)}.`, tone: 'success' });
      setSendForm({ ...sendForm, phone: '', metadata: '' });
      await load();
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Gagal mengirim OTP.', tone: 'error' });
    }
  }

  async function createTopup(event: FormEvent) {
    event.preventDefault();
    const amount = Number(topupAmount);
    if (!amount || amount < 10_000) return setMessage({ text: 'Minimal top-up Rp10.000.', tone: 'error' });
    try {
      const response = await fetch('/api/otp/portal/topups', {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message || 'Gagal membuat top-up');
      setMessage({ text: `Bayar ${idr(body.pay.amount)} (termasuk kode unik ${body.pay.uniqueCode}) lewat QRIS. Saldo masuk ${idr(body.topup.amount)} setelah dikonfirmasi.`, tone: 'success' });
      await load();
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Gagal membuat top-up.', tone: 'error' });
    }
  }

  async function cancelTopup(reference: string) {
    try {
      const response = await fetch(`/api/otp/portal/topups/${encodeURIComponent(reference)}/cancel`, { method: 'POST', credentials: 'include' });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message || 'Gagal membatalkan top-up');
      setMessage({ text: 'Top-up dibatalkan.', tone: 'success' });
      await load();
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Gagal membatalkan top-up.', tone: 'error' });
    }
  }

  async function rotateKey() {
    try {
      const response = await fetch('/api/otp/portal/rotate-api-key', { method: 'POST', credentials: 'include' });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message || 'Gagal memutar API key');
      setRevealedKey(body.apiKey);
      setMessage({ text: 'API key baru dibuat. Key lama langsung tidak berlaku.', tone: 'success' });
      await load();
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Gagal memutar API key.', tone: 'error' });
    }
  }

  async function saveSettings(event: FormEvent) {
    event.preventDefault();
    try {
      const response = await fetch('/api/otp/portal/settings', {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message || 'Gagal menyimpan pengaturan');
      setMessage({ text: 'Pengaturan tersimpan.', tone: 'success' });
      await load();
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Gagal menyimpan pengaturan.', tone: 'error' });
    }
  }

  if (loading) {
    return <SiteLayout><div className="container-page py-8"><div className="h-64 animate-pulse rounded-lg bg-[#e6e6e6]" /></div></SiteLayout>;
  }

  if (!data?.account) {
    return (
      <SiteLayout>
        <div className="container-page max-w-2xl py-10">
          <div className="eyebrow">LxOTP</div>
          <h1 className="mt-1 text-2xl font-semibold">Kirim OTP lewat WhatsApp</h1>
          <p className="mt-2 text-[15px] text-[color:var(--ink-2)]">
            Daftar sekali, dapatkan API key, lalu kirim kode OTP dari server Anda. Saldo prabayar, harga per OTP
            turun mengikuti volume, dan kode tidak pernah disimpan dalam bentuk aslinya.
          </p>
          {message.text && <div className="mt-4"><Notice text={message.text} tone={message.tone} /></div>}
          <form onSubmit={register} className="card mt-5 grid gap-3 p-5 sm:grid-cols-2">
            <Field label="Nama akun / usaha"><input className="input" name="name" minLength={2} required /></Field>
            <Field label="Nomor WhatsApp" hint="Format 08… atau 628…"><input className="input" name="phone" placeholder="081234567890" required /></Field>
            <Field label="Email (opsional)"><input className="input" name="email" type="email" /></Field>
            <div className="flex items-end sm:col-span-2">
              <button type="submit" className="btn-primary">Daftar akun OTP</button>
            </div>
          </form>
          <p className="mt-4 text-[13px] text-[color:var(--ink-2)]">
            Butuh detail teknis? <a href="/docs/otp" className="link">Baca dokumentasi API LxOTP</a>.
          </p>
        </div>
      </SiteLayout>
    );
  }

  const { account, services, orders, topups, ledger } = data;
  const pending = topups.filter((row) => row.status === 'PENDING');

  return (
    <SiteLayout>
      <div className="container-page py-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="eyebrow">LxOTP</div>
            <h1 className="text-2xl font-semibold">{account.name}</h1>
            <div className="mt-1 text-[13px] text-[color:var(--ink-2)]">
              <span className="font-mono">{account.accountId}</span> · {account.phone} · {account.status === 'active' ? 'Aktif' : 'Dinonaktifkan'}
              {account.discountPercent > 0 && ` · diskon ${account.discountPercent}%`}
            </div>
          </div>
          <div className="flex gap-2">
            <a href="/docs/otp" className="btn-outline">Dokumentasi</a>
            <button type="button" onClick={() => void rotateKey()} className="btn-ghost">Putar API key</button>
          </div>
        </div>

        {message.text && <div className="mt-4"><Notice text={message.text} tone={message.tone} /></div>}

        {revealedKey && (
          <div className="mt-4 rounded border border-[#c6e9c3] bg-[#dff6dd] p-4">
            <div className="text-[13px] font-semibold text-[#0f5d0f]">API key Anda — simpan sekarang, hanya tampil sekali</div>
            <code className="mt-2 block break-all rounded bg-white/70 px-3 py-2 font-mono text-[13px]">{revealedKey}</code>
            <button type="button" className="btn-outline mt-2 text-[12px]" onClick={() => setRevealedKey('')}>Sudah saya simpan</button>
          </div>
        )}

        <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="card p-4">
            <div className="text-[13px] text-[color:var(--ink-2)]">Saldo</div>
            <div className="mt-1.5 text-2xl font-semibold tabular-nums">{idr(account.balance)}</div>
            <div className="mt-0.5 text-xs text-[color:var(--ink-3)]">± {Math.floor(account.balance / Math.max(1, services[0]?.price || 1)).toLocaleString('id-ID')} OTP tersisa</div>
          </div>
          <div className="card p-4">
            <div className="text-[13px] text-[color:var(--ink-2)]">OTP terkirim</div>
            <div className="mt-1.5 text-2xl font-semibold tabular-nums">{account.totalSent.toLocaleString('id-ID')}</div>
            <div className="mt-0.5 text-xs text-[color:var(--ink-3)]">sejak {shortDate(account.createdAt)}</div>
          </div>
          <div className="card p-4">
            <div className="text-[13px] text-[color:var(--ink-2)]">Diskon akun</div>
            <div className="mt-1.5 text-2xl font-semibold tabular-nums">{account.discountPercent}%</div>
            <div className="mt-0.5 text-xs text-[color:var(--ink-3)]">berlaku di atas harga tier</div>
          </div>
          <div className="card p-4">
            <div className="text-[13px] text-[color:var(--ink-2)]">Top-up menunggu</div>
            <div className="mt-1.5 text-2xl font-semibold tabular-nums">{pending.length}</div>
            <div className="mt-0.5 text-xs text-[color:var(--ink-3)]">{pending.length ? 'selesaikan pembayaran QRIS' : 'tidak ada tagihan aktif'}</div>
          </div>
        </div>

        <nav className="mt-5 mb-4 flex gap-2 overflow-x-auto pb-2">
          {TABS.map((item) => (
            <button key={item.id} type="button" onClick={() => setTab(item.id)}
              className={`rounded border border-[color:var(--line)] px-3 py-1.5 text-sm transition-colors ${tab === item.id ? 'bg-black/[0.05] font-semibold' : 'hover:bg-black/[0.03]'}`}>
              {item.label}
            </button>
          ))}
        </nav>

        {tab === 'overview' && (
          <div className="grid gap-4">
            <Panel title="Harga layanan">
              <Table head={['Layanan', 'Kode', 'Harga Anda', 'Mulai dari', 'Tier volume']}>
                {services.map((service) => (
                  <tr key={service.code}>
                    <td>
                      <div className="font-medium">{service.name}</div>
                      {service.description && <div className="text-xs text-[color:var(--ink-2)]">{service.description}</div>}
                    </td>
                    <td><code className="font-mono text-xs">{service.code}</code></td>
                    <td className="font-semibold tabular-nums">{idr(service.price)}</td>
                    <td className="tabular-nums">{idr(service.priceFrom)}</td>
                    <td className="text-xs text-[color:var(--ink-2)]">
                      {service.tiers.map((tier) => `${tier.minQty.toLocaleString('id-ID')}+: ${idr(tier.priceAfterDiscount)}`).join(' · ') || '—'}
                    </td>
                  </tr>
                ))}
                {services.length === 0 && <tr><td colSpan={5} className="text-center text-[color:var(--ink-3)]">Belum ada layanan aktif.</td></tr>}
              </Table>
            </Panel>
            <Panel title="Cara pakai">
              <ol className="list-decimal space-y-1.5 pl-5 text-[13px]">
                <li>Isi saldo lewat menu <b>Top-up</b> — bayar QRIS sebesar nominal + kode unik.</li>
                <li>Kirim OTP dari menu <b>Kirim OTP</b>, atau dari server Anda lewat <code>POST /api/otp/v1/send-otp</code> dengan header <code>Authorization: Bearer otpk_live_…</code>.</li>
                <li>Simpan <code>reference</code> dari respons, lalu verifikasi kode pengguna lewat <code>POST /api/otp/v1/orders/{'{reference}'}/verify</code>.</li>
                <li>Kode tidak pernah dikembalikan oleh API dan tidak tersimpan dalam bentuk asli — hanya hash SHA-256.</li>
              </ol>
            </Panel>
          </div>
        )}

        {tab === 'send' && (
          <Panel title="Kirim OTP">
            <form onSubmit={sendOtp} className="grid gap-3 sm:grid-cols-2">
              <Field label="Layanan">
                <select className="input" value={sendForm.serviceCode} onChange={(e) => setSendForm({ ...sendForm, serviceCode: e.target.value })}>
                  {services.map((service) => <option key={service.code} value={service.code}>{service.name} — {idr(service.price)}</option>)}
                </select>
              </Field>
              <Field label="Nomor tujuan" hint="08…, 8…, atau 62…"><input className="input" value={sendForm.phone} onChange={(e) => setSendForm({ ...sendForm, phone: e.target.value })} placeholder="081234567890" required /></Field>
              <Field label="Jumlah" hint="Setiap OTP dipotong dari saldo"><input className="input" type="number" min={1} max={1000} value={sendForm.qty} onChange={(e) => setSendForm({ ...sendForm, qty: Number(e.target.value) || 1 })} /></Field>
              <Field label="Metadata JSON (opsional)" hint="Dikembalikan apa adanya di order"><input className="input font-mono text-xs" value={sendForm.metadata} onChange={(e) => setSendForm({ ...sendForm, metadata: e.target.value })} placeholder={`{"orderId":"INV-0042"}`} /></Field>
              <div className="flex items-end sm:col-span-2">
                <button type="submit" className="btn-primary">Kirim OTP</button>
              </div>
            </form>
            <p className="mt-3 text-[13px] text-[color:var(--ink-2)]">
              Saldo dipotong saat OTP dibuat. Bila pengiriman gagal, saldo dikembalikan penuh dan order ditutup sebagai gagal.
            </p>
          </Panel>
        )}

        {tab === 'orders' && (
          <Panel title="Order OTP">
            <Table head={['Referensi', 'Layanan', 'Nomor', 'Status', 'Biaya', 'Dikirim', 'Dibuat']}>
              {orders.map((order) => (
                <tr key={order.reference}>
                  <td><code className="block truncate font-mono text-xs">{order.reference}</code></td>
                  <td className="text-xs">{order.serviceCode}</td>
                  <td className="font-mono text-xs">{order.phone}</td>
                  <td><Badge tone={ORDER_TONE[order.status] || 'grey'}>{ORDER_LABEL[order.status] || order.status}</Badge></td>
                  <td className="tabular-nums">{idr(order.price)}</td>
                  <td className="text-xs">{dateTime(order.sentAt)}</td>
                  <td className="text-xs">{shortDate(order.createdAt)}</td>
                </tr>
              ))}
              {orders.length === 0 && <tr><td colSpan={7} className="text-center text-[color:var(--ink-3)]">Belum ada order.</td></tr>}
            </Table>
          </Panel>
        )}

        {tab === 'topup' && (
          <div className="grid gap-4">
            <Panel title="Isi saldo">
              <form onSubmit={createTopup} className="grid gap-3 sm:grid-cols-2">
                <Field label="Nominal top-up (Rp)" hint="Minimal Rp10.000, maksimal Rp20.000.000">
                  <input className="input" type="number" min={10_000} max={20_000_000} step={1000} value={topupAmount} onChange={(e) => setTopupAmount(e.target.value)} required />
                </Field>
                <div className="flex items-end">
                  <button type="submit" className="btn-primary">Buat QRIS</button>
                </div>
              </form>
              <p className="mt-3 text-[13px] text-[color:var(--ink-2)]">
                Nominal yang dibayar = jumlah top-up + kode unik (1–999). Kode unik bukan biaya: saldo yang masuk tetap sebesar nominal top-up.
              </p>
            </Panel>
            <Panel title="Riwayat top-up">
              <Table head={['Referensi', 'Nominal', 'Dibayar', 'Kode unik', 'Status', 'Kedaluwarsa', 'Aksi']}>
                {topups.map((topup) => (
                  <tr key={topup.reference}>
                    <td><code className="block truncate font-mono text-xs">{topup.reference}</code></td>
                    <td className="tabular-nums">{idr(topup.amount)}</td>
                    <td className="tabular-nums">{idr(topup.totalAmount)}</td>
                    <td className="font-mono text-xs">{topup.uniqueCode}</td>
                    <td>
                      <Badge tone={topup.status === 'PAID' ? 'green' : topup.status === 'PENDING' ? 'blue' : 'red'}>
                        {topup.status === 'PAID' ? 'Lunas' : topup.status === 'PENDING' ? 'Menunggu' : 'Dibatalkan'}
                      </Badge>
                    </td>
                    <td className="text-xs">{dateTime(topup.expiresAt)}</td>
                    <td>
                      {topup.status === 'PENDING' && (
                        <button type="button" className="btn-outline px-2 py-1 text-[11px]" onClick={() => void cancelTopup(topup.reference)}>Batal</button>
                      )}
                    </td>
                  </tr>
                ))}
                {topups.length === 0 && <tr><td colSpan={7} className="text-center text-[color:var(--ink-3)]">Belum ada top-up.</td></tr>}
              </Table>
            </Panel>
            {pending.length > 0 && (
              <Panel title="QRIS aktif">
                {pending.map((topup) => (
                  <div key={topup.reference} className="mb-4 last:mb-0">
                    <div className="text-[13px]">
                      Bayar <b>{idr(topup.totalAmount)}</b> untuk top-up {idr(topup.amount)} · kode unik <b className="font-mono">{topup.uniqueCode}</b> · berlaku sampai {dateTime(topup.expiresAt)}
                    </div>
                    {topup.qrisPayload && (
                      <textarea readOnly value={topup.qrisPayload} className="input mt-2 min-h-24 font-mono text-[11px]" onFocus={(e) => e.currentTarget.select()} />
                    )}
                  </div>
                ))}
              </Panel>
            )}
          </div>
        )}

        {tab === 'ledger' && (
          <Panel title="Mutasi saldo">
            <Table head={['Waktu', 'Jenis', 'Arah', 'Nominal', 'Saldo setelah', 'Referensi']}>
              {ledger.map((entry, index) => (
                <tr key={`${entry.reference || entry.type}-${index}`}>
                  <td className="text-xs">{dateTime(entry.createdAt)}</td>
                  <td>{LEDGER_LABEL[entry.type] || entry.type}</td>
                  <td className="text-xs">{entry.direction === 'credit' ? 'Masuk' : 'Keluar'}</td>
                  <td className={`tabular-nums ${entry.direction === 'credit' ? 'text-[#0f7b0f]' : 'text-[#a4262c]'}`}>
                    {entry.direction === 'credit' ? '+' : '−'}{idr(entry.amount)}
                  </td>
                  <td className="tabular-nums">{idr(entry.balanceAfter)}</td>
                  <td><code className="block truncate font-mono text-xs">{entry.reference || '—'}</code></td>
                </tr>
              ))}
              {ledger.length === 0 && <tr><td colSpan={6} className="text-center text-[color:var(--ink-3)]">Belum ada mutasi.</td></tr>}
            </Table>
          </Panel>
        )}

        {tab === 'settings' && (
          <Panel title="Pengaturan akun">
            <form onSubmit={saveSettings} className="grid gap-3 sm:grid-cols-2">
              <Field label="Nama akun"><input className="input" value={settings.name} onChange={(e) => setSettings({ ...settings, name: e.target.value })} minLength={2} required /></Field>
              <Field label="Email"><input className="input" type="email" value={settings.email} onChange={(e) => setSettings({ ...settings, email: e.target.value })} /></Field>
              <Field label="URL webhook" hint="Kami kirim otp.sent dan topup.paid ke URL ini, ditandatangani X-Otp-Signature">
                <input className="input" value={settings.webhookUrl} onChange={(e) => setSettings({ ...settings, webhookUrl: e.target.value })} placeholder="https://app-anda.com/webhook/otp" />
              </Field>
              <div className="flex items-end sm:col-span-2">
                <button type="submit" className="btn-primary">Simpan</button>
              </div>
            </form>
            <div className="mt-4 border-t border-[color:var(--line)] pt-3 text-[13px] text-[color:var(--ink-2)]">
              API key aktif berakhiran <code className="font-mono">…{account.apiKeyLast4 || '????'}</code> · webhook {account.webhookConfigured ? 'sudah punya secret' : 'belum punya secret'}
              {account.testMode && ' · mode uji aktif'}
            </div>
          </Panel>
        )}
      </div>
    </SiteLayout>
  );
}
