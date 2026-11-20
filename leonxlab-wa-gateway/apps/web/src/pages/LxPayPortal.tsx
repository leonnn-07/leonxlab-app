import { useEffect, useState, type FormEvent } from 'react';
import { PageHeader, Panel, Field, Notice, Badge, Table, idr, shortDate } from './admin/shared';

type MerchantView = {
  merchantId: string;
  name: string;
  waNumber?: string | null;
  status: string;
  feeMode: string;
  feePercent: number;
  balance: number;
  provider: string;
  providerReady: boolean;
  qrisConfigured: boolean;
  qrisPayload?: string | null;
  apiWebhookUrl?: string | null;
  apiKeyLast4?: string | null;
  createdAt: string;
};

type TransactionRow = {
  reference: string;
  status: string;
  amount: number;
  amountWithCode: number;
  feeAmount: number;
  netAmount: number;
  channel: string;
  createdAt: string;
  expiresAt?: string | null;
};

type WithdrawalRow = {
  reference: string;
  status: string;
  amount: number;
  feeAmount: number;
  netAmount: number;
  bankCode: string;
  accountIdentifier: string;
  createdAt: string;
};

export function LxPayPortal() {
  const [merchant, setMerchant] = useState<MerchantView | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState({ text: '', tone: 'info' as 'info' | 'error' | 'success' });
  const [tab, setTab] = useState<'overview' | 'pay' | 'transactions' | 'withdraw' | 'settings'>('overview');
  const [txs, setTxs] = useState<TransactionRow[]>([]);
  const [wds, setWds] = useState<WithdrawalRow[]>([]);
  const [payForm, setPayForm] = useState({ amount: '', reference: '' });
  const [wdForm, setWdForm] = useState({ amount: '', bankCode: '', accountIdentifier: '', accountName: '' });

  async function load() {
    setLoading(true);
    try {
      const me = await fetch('/api/lxpay/portal/me', { credentials: 'include' }).then((r) => r.ok ? r.json() : null);
      setMerchant(me?.merchant ?? null);
      if (me?.merchant) {
        const data = await fetch('/api/lxpay/portal/transactions', { credentials: 'include' }).then((r) => r.ok ? r.json() : null);
        setTxs((data?.transactions || []).map((t: any) => ({
          reference: t.reference, status: t.status, amount: t.amount, amountWithCode: t.amountWithCode,
          feeAmount: t.feeAmount, netAmount: t.netAmount, channel: t.channel, createdAt: t.createdAt, expiresAt: t.expiresAt,
        })));
        setWds((data?.withdrawals || []).map((w: any) => ({
          reference: w.reference, status: w.status, amount: w.amount, feeAmount: w.feeAmount,
          netAmount: w.netAmount, bankCode: w.bankCode, accountIdentifier: w.accountIdentifier, createdAt: w.createdAt,
        })));
      }
    } catch { /* keep message empty */ }
    setLoading(false);
  }

  useEffect(() => { void load(); }, []);

  async function createTransaction(event: FormEvent) {
    event.preventDefault();
    if (!merchant) return;
    const amount = Number(payForm.amount);
    if (!amount || amount < 500) return setMessage({ text: 'Masukkan nominal minimal Rp500.', tone: 'error' });
    try {
      const res = await fetch('/api/lxpay/portal/transactions', {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount, reference: payForm.reference || undefined }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.message || 'Gagal membuat transaksi');
      setMessage({ text: `Transaksi dibuat. Bayar ${idr(body.pay.amountWithCode)} via QRIS.`, tone: 'success' });
      setPayForm({ amount: '', reference: '' });
      void load();
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Gagal membuat transaksi.', tone: 'error' });
    }
  }

  async function requestWithdrawal(event: FormEvent) {
    event.preventDefault();
    if (!merchant) return;
    const amount = Number(wdForm.amount);
    if (!amount || amount < 10_000) return setMessage({ text: 'Minimal penarikan Rp10.000.', tone: 'error' });
    try {
      const res = await fetch('/api/lxpay/portal/withdrawals', {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount, bankCode: wdForm.bankCode, accountIdentifier: wdForm.accountIdentifier, accountName: wdForm.accountName || undefined }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.message || 'Gagal menarik dana');
      setMessage({ text: `Penarikan ${idr(body.withdrawal.netAmount)} diajukan (referensi ${body.withdrawal.reference}).`, tone: 'success' });
      setWdForm({ amount: '', bankCode: '', accountIdentifier: '', accountName: '' });
      void load();
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Gagal menarik dana.', tone: 'error' });
    }
  }

  async function saveSettings() {
    if (!merchant) return;
    try {
      const res = await fetch('/api/lxpay/portal/settings', {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          feeMode: merchant.feeMode,
          feePercent: Number(merchant.feePercent) || 0,
          qrisPayload: merchant.qrisPayload || undefined,
          apiWebhookUrl: merchant.apiWebhookUrl || undefined,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.message || 'Gagal menyimpan pengaturan');
      setMessage({ text: 'Pengaturan merchant tersimpan.', tone: 'success' });
      void load();
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Gagal menyimpan pengaturan.', tone: 'error' });
    }
  }

  async function cancelWithdrawal(reference: string) {
    try {
      const res = await fetch(`/api/lxpay/portal/withdrawals/${encodeURIComponent(reference)}/cancel`, { method: 'POST', credentials: 'include' });
      const body = await res.json();
      if (!res.ok) throw new Error(body.message || 'Gagal membatalkan');
      setMessage({ text: 'Penarikan dibatalkan, saldo dikembalikan.', tone: 'success' });
      void load();
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Gagal membatalkan penarikan.', tone: 'error' });
    }
  }

  if (loading) return <PageHeader title="LxPay Merchant" description="Memuat…" />;
  if (!merchant) {
    return (
      <>
        <PageHeader title="LxPay Merchant" description="Daftar sebagai merchant untuk menerima pembayaran lewat LxPay." />
        {message.text && <Notice text={message.text} tone={message.tone} />}
        <Panel title="Daftar sebagai merchant">
          <form onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            void fetch('/api/lxpay/portal/register', {
              method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ name: form.get('name'), businessName: form.get('businessName') || undefined, waNumber: form.get('waNumber'), feeMode: form.get('feeMode') }),
            }).then(async (r) => {
              const body = await r.json();
              if (!r.ok) throw new Error(body.message || 'Pendaftaran gagal');
              setMessage({ text: body.apiKey ? `Daftar berhasil. API key (tampilkan sekali): ${body.apiKey}` : 'Sudah terdaftar.', tone: 'success' });
              void load();
            }).catch((error) => setMessage({ text: error instanceof Error ? error.message : 'Pendaftaran gagal.', tone: 'error' }));
          }} className="grid gap-3 sm:grid-cols-2">
            <Field label="Nama toko / merchant"><input className="input" name="name" required /></Field>
            <Field label="Nama usaha (opsional)"><input className="input" name="businessName" /></Field>
            <Field label="Nomor WhatsApp (628…)"><input className="input" name="waNumber" required /></Field>
            <Field label="Siapa yang membayar pajak 1%"><select className="input" name="feeMode">
              <option value="customer">Pelanggan (nominal ditambah)</option>
              <option value="platform">Platform (dikurangi dari saldo)</option>
            </select></Field>
            <div className="sm:col-span-2 flex items-end gap-2">
              <button type="submit" className="btn-primary">Daftar</button>
            </div>
          </form>
        </Panel>
      </>
    );
  }

  return (
    <>
      <PageHeader title="LxPay Merchant" description={`Selamat datang, ${merchant.name}. Kelola pembayaran dan penarikan Anda.`} actions={merchant.apiKeyLast4 ? <span className="text-xs text-[color:var(--ink-3)]">API key: …{merchant.apiKeyLast4}</span> : undefined} />
      {message.text && <Notice text={message.text} tone={message.tone} />}
      <div className="grid gap-4 xl:grid-cols-4 mb-4">
        <Panel flush>
          <div className="text-[13px] text-[color:var(--ink-2)]">Saldo Anda</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{idr(merchant.balance)}</div>
        </Panel>
        <Panel flush>
          <div className="text-[13px] text-[color:var(--ink-2)]">Status</div>
          <div className="mt-1">{merchant.status === 'active' ? <Badge tone="green">Aktif</Badge> : <Badge tone="red">Nonaktif</Badge>}</div>
        </Panel>
        <Panel flush>
          <div className="text-[13px] text-[color:var(--ink-2)]">Mode biaya</div>
          <div className="mt-1">{merchant.feeMode === 'customer' ? 'Pelanggan membayar pajak' : 'Platform memikik pajak'}</div>
        </Panel>
        <Panel flush>
          <div className="text-[13px] text-[color:var(--ink-2)]">QRIS</div>
          <div className="mt-1">{merchant.qrisConfigured ? <Badge tone="green">Tersedia</Badge> : <Badge tone="red">Belum diisi</Badge>}</div>
        </Panel>
      </div>

      <nav className="flex gap-2 overflow-x-auto pb-2 mb-4">
        {[
          { id: 'overview', label: 'Ringkasan' },
          { id: 'pay', label: 'Buat Pembayaran' },
          { id: 'transactions', label: 'Transaksi' },
          { id: 'withdraw', label: 'Penarikan' },
          { id: 'settings', label: 'Pengaturan' },
        ].map((item) => (
          <button key={item.id} type="button" onClick={() => setTab(item.id as typeof tab)}
            className={`px-3 py-1.5 text-sm rounded border border-[color:var(--line)] transition-colors ${tab === item.id ? 'bg-black/[0.05] font-semibold' : 'hover:bg-black/[0.03]'}`}>
            {item.label}
          </button>
        ))}
      </nav>

      {tab === 'overview' && (
        <Panel title="Ringkasan">
          <p className="text-[13px] text-[color:var(--ink-2)]">Gunakan LxPay untuk menerima pembayaran pelanggan lewat QRIS statis. Setiap transaksi dikenai pajak 1% (bebas sesuai aturan toko) dan menambahkan kode unik ke nominal pembeli sehingga satu rekening bisa melayani banyak merchant.</p>
        </Panel>
      )}

      {tab === 'pay' && (
        <Panel title="Buat Transaksi Pembayaran">
          <p className="text-[13px] text-[color:var(--ink-2)]">Buat transaksi PENDING untuk pelanggan. Nominal yang dibeli dibulatkan sesuai aturan pajak dan mendapat kode unik yang dicantumkan pada QRIS pembayaran.</p>
          <form onSubmit={createTransaction} className="mt-4 grid gap-3 sm:grid-cols-2">
            <Field label="Nominal (Rp)"><input className="input" type="number" min="500" value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} required /></Field>
            <Field label="Referensi merchant (opsional)"><input className="input" value={payForm.reference} onChange={(e) => setPayForm({ ...payForm, reference: e.target.value })} /></Field>
            <div className="sm:col-span-2 flex items-end gap-2">
              <button type="submit" className="btn-primary">Buat Transaksi</button>
            </div>
          </form>
        </Panel>
      )}

      {tab === 'transactions' && (
        <Panel title="Transaksi">
          <Table head={['Referensi', 'Status', 'Nominal', 'Kode unik', 'Biaya', 'Terima', 'Dibuat']}>
            {txs.map((t) => (
              <tr key={t.reference}>
                <td><code className="font-mono text-xs truncate block">{t.reference}</code></td>
                <td>{t.status === 'PAID' ? <Badge tone="green">Lunas</Badge> : <Badge tone="blue">Menunggu</Badge>}</td>
                <td>{idr(t.amount)}</td>
                <td className="font-mono text-xs">{String(t.amountWithCode).slice(-4)}</td>
                <td>{idr(t.feeAmount)}</td>
                <td>{idr(t.netAmount)}</td>
                <td>{shortDate(t.createdAt)}</td>
              </tr>
            ))}
            {txs.length === 0 && <tr><td colSpan={7} className="text-center text-[color:var(--ink-3)]">Belum ada transaksi.</td></tr>}
          </Table>
        </Panel>
      )}

      {tab === 'withdraw' && (
        <>
          <Panel title="Ajukan Penarikan">
            <p className="text-[13px] text-[color:var(--ink-2)]">Biaya penarikan Rp1.000 ditambah pajak 1% dikurangi dari saldo. Saldo sudah dikurangi saat ajukan; admin menyelesaikan transfer.</p>
            <form onSubmit={requestWithdrawal} className="mt-4 grid gap-3 sm:grid-cols-2">
              <Field label="Jumlah (Rp)"><input className="input" type="number" min="10000" value={wdForm.amount} onChange={(e) => setWdForm({ ...wdForm, amount: e.target.value })} required /></Field>
              <Field label="Kode bank (mis. BCA)"><input className="input" value={wdForm.bankCode} onChange={(e) => setWdForm({ ...wdForm, bankCode: e.target.value })} required /></Field>
              <Field label="No. rekening"><input className="input" value={wdForm.accountIdentifier} onChange={(e) => setWdForm({ ...wdForm, accountIdentifier: e.target.value })} required /></Field>
              <Field label="Nama rekening (opsional)"><input className="input" value={wdForm.accountName} onChange={(e) => setWdForm({ ...wdForm, accountName: e.target.value })} /></Field>
              <div className="sm:col-span-2 flex items-end gap-2">
                <button type="submit" className="btn-primary">Ajukan Penarikan</button>
              </div>
            </form>
          </Panel>
          <Panel title="Penarikan Anda">
            <Table head={['Referensi', 'Status', 'Jumlah', 'Biaya+Pajak', 'Terima', 'Rekening', 'Dibuat', 'Aksi']}>
              {wds.map((w) => (
                <tr key={w.reference}>
                  <td><code className="font-mono text-xs truncate block">{w.reference}</code></td>
                  <td>{w.status === 'COMPLETED' ? <Badge tone="green">Selesai</Badge> : w.status === 'CANCELLED' ? <Badge tone="red">Dibatalkan</Badge> : <Badge tone="blue">Menunggu</Badge>}</td>
                  <td>{idr(w.amount)}</td>
                  <td>{idr(w.feeAmount)}</td>
                  <td>{idr(w.netAmount)}</td>
                  <td>{w.bankCode} {w.accountIdentifier}</td>
                  <td>{shortDate(w.createdAt)}</td>
                  <td className="flex gap-1">
                    {w.status === 'PENDING' && <button type="button" className="btn-outline text-[11px] px-2 py-1" onClick={() => void cancelWithdrawal(w.reference)}>Batal</button>}
                  </td>
                </tr>
              ))}
              {wds.length === 0 && <tr><td colSpan={8} className="text-center text-[color:var(--ink-3)]">Belum ada penarikan.</td></tr>}
            </Table>
          </Panel>
        </>
      )}

      {tab === 'settings' && (
        <Panel title="Pengaturan Merchant">
          <p className="text-[13px] text-[color:var(--ink-2)]">Ubah aturan toko, QRIS milik Anda, dan URL webhook notifikasi.</p>
          <form className="mt-4 grid gap-3 sm:grid-cols-2">
            <Field label="Mode biaya"><select className="input" value={merchant.feeMode} onChange={(e) => setMerchant({ ...merchant, feeMode: e.target.value })}>
              <option value="customer">Pelanggan (nominal ditambah)</option>
              <option value="platform">Platform (dikurangi dari saldo)</option>
            </select></Field>
            <Field label="Pajak (%)"><input className="input" type="number" min="0" max="10" value={merchant.feePercent} onChange={(e) => setMerchant({ ...merchant, feePercent: Number(e.target.value) || 0 })} /></Field>
            <Field label="QRIS payload milik toko (kosongkan = pakai QRIS LxPay)"><textarea className="input min-h-24 font-mono text-xs" value={merchant.qrisPayload || ''} onChange={(e) => setMerchant({ ...merchant, qrisPayload: e.target.value })} /></Field>
            <Field label="Webhook URL (opsional)"><input className="input" value={merchant.apiWebhookUrl || ''} onChange={(e) => setMerchant({ ...merchant, apiWebhookUrl: e.target.value })} /></Field>
            <div className="sm:col-span-2 flex items-end gap-2">
              <button type="button" className="btn-primary" onClick={() => void saveSettings()}>Simpan</button>
            </div>
          </form>
        </Panel>
      )}
    </>
  );
}
