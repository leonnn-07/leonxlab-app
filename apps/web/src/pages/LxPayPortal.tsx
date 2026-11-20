import { useEffect, useState, type FormEvent } from 'react';
import { PageHeader, Panel, Field, Notice, Badge, Table, idr, shortDate, dateTime } from './admin/shared';
import { SiteLayout } from '../components/site';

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
  qrisPayload?: string | null;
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
  const [lastTx, setLastTx] = useState<{ reference: string; amountWithCode: number; qrisPayload: string } | null>(null);

  // Refresh balances and transaction lists periodically while the tab is open.
  useEffect(() => {
    const timer = window.setInterval(() => { void load(); }, 15_000);
    return () => window.clearInterval(timer);
  }, []);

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
          qrisPayload: t.qrisPayload || null,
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
      setLastTx({ reference: body.transaction.reference, amountWithCode: body.pay.amountWithCode, qrisPayload: body.pay.qrisPayload || '' });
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

  if (loading) return <SiteLayout><div className="container-page py-8"><div className="h-64 animate-pulse rounded-lg bg-[#e6e6e6]" /></div></SiteLayout>;
  if (!merchant) {
    return (
      <SiteLayout>
        <div className="container-page py-8">
          <PageHeader title="LxPay Merchant" description="Daftar sebagai merchant untuk menerima pembayaran lewat LxPay." />
          {message.text && <Notice text={message.text} tone={message.tone} />}
          <Panel title="Daftar sebagai merchant">
            <p className="text-[13px] text-[color:var(--ink-2)] mb-4">Satu merchant per nomor WhatsApp. Setelah mendaftar Anda langsung bisa membuat transaksi QRIS dan mendapat API key untuk integrasi <a href="/docs/lxpay" className="link">API LxPay</a>.</p>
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
        </div>
      </SiteLayout>
    );
  }

  return (
    <SiteLayout>
      <div className="container-page py-8">
        <PageHeader title="LxPay Merchant" description={`Selamat datang, ${merchant.name}. Kelola pembayaran dan penarikan Anda.`} actions={<>
          {merchant.apiKeyLast4 ? <span className="text-xs text-[color:var(--ink-3)] self-center">API key: …{merchant.apiKeyLast4}</span> : null}
          <a href="/docs/lxpay" className="btn-outline">Dokumentasi API</a>
        </>} />
        {message.text && <Notice text={message.text} tone={message.tone} />}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4 mb-4">
          <Panel flush>
            <div className="text-[13px] text-[color:var(--ink-2)]">Saldo tersedia</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums">{idr(merchant.balance)}</div>
            <div className="mt-1 text-xs text-[color:var(--ink-3)]">Biaya penarikan {idr(1000)}</div>
          </Panel>
          <Panel flush>
            <div className="text-[13px] text-[color:var(--ink-2)]">Status merchant</div>
            <div className="mt-1">{merchant.status === 'active' ? <Badge tone="green">Aktif</Badge> : <Badge tone="red">Nonaktif</Badge>}</div>
          </Panel>
          <Panel flush>
            <div className="text-[13px] text-[color:var(--ink-2)]">Mode biaya</div>
            <div className="mt-1">{merchant.feeMode === 'customer' ? 'Pelanggan membayar pajak' : 'Platform memikul pajak'}</div>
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
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Cara kerja LxPay">
              <ol className="list-decimal space-y-2 pl-5 text-[13px] text-[color:var(--ink-2)]">
                <li>Buat transaksi dengan nominal tagihan Anda di tab <b>Buat Pembayaran</b> atau lewat API.</li>
                <li>Pelanggan membayar via QRIS sebesar nominal + kode unik (3–4 digit terakhir berbeda setiap transaksi).</li>
                <li>Pembayaran terdeteksi otomatis; saldo Anda bertambah sebesar nominal dikurangi pajak.</li>
                <li>Tarik saldo ke rekening bank kapan pun minimal Rp10.000 (biaya Rp1.000).</li>
              </ol>
            </Panel>
            <Panel title="Transaksi terakhir">
              {txs.length === 0 ? <p className="text-[13px] text-[color:var(--ink-2)]">Belum ada transaksi.</p> : (
                <ul className="divide-y divide-[color:var(--line)] text-[13px]">
                  {txs.slice(0, 5).map((t) => (
                    <li key={t.reference} className="flex items-center justify-between gap-3 py-2">
                      <span className="font-mono text-xs truncate">{t.reference}</span>
                      <span className="tabular-nums">{idr(t.amountWithCode)}</span>
                      {t.status === 'PAID' ? <Badge tone="green">Lunas</Badge> : <Badge tone="blue">Menunggu</Badge>}
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        )}

        {tab === 'pay' && (
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Buat Transaksi Pembayaran">
              <p className="text-[13px] text-[color:var(--ink-2)]">Buat transaksi PENDING untuk pelanggan. Nominal diberi pajak sesuai aturan toko dan kode unik sehingga pembayaran bisa di-match otomatis.</p>
              <form onSubmit={createTransaction} className="mt-4 grid gap-3 sm:grid-cols-2">
                <Field label="Nominal (Rp)"><input className="input" type="number" min="500" value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} required /></Field>
                <Field label="Referensi merchant (opsional)"><input className="input" value={payForm.reference} onChange={(e) => setPayForm({ ...payForm, reference: e.target.value })} /></Field>
                <div className="sm:col-span-2 flex items-end gap-2">
                  <button type="submit" className="btn-primary">Buat Transaksi</button>
                </div>
              </form>
            </Panel>
            <Panel title="QRIS pembayaran">
              {lastTx ? (
                <div className="flex flex-col items-center gap-3 py-2">
                  <img src={`https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(lastTx.qrisPayload)}`} alt="QRIS pembayaran" width={220} height={220} className="rounded border border-[color:var(--line)] bg-white p-2" />
                  <div className="text-center">
                    <div className="text-[13px] text-[color:var(--ink-2)]">Bayar tepat sebesar</div>
                    <div className="text-2xl font-semibold tabular-nums">{idr(lastTx.amountWithCode)}</div>
                    <div className="mt-1 font-mono text-xs text-[color:var(--ink-2)]">{lastTx.reference}</div>
                  </div>
                </div>
              ) : (
                <p className="text-[13px] text-[color:var(--ink-2)]">Buat transaksi untuk melihat QRIS di sini.</p>
              )}
            </Panel>
          </div>
        )}

      {tab === 'transactions' && (
        <Panel title="Transaksi">
          <Table head={['Referensi', 'Status', 'Nominal', 'Bayar', 'Kode unik', 'Biaya', 'Terima', 'Dibuat', 'QR']}>
            {txs.map((t) => (
              <tr key={t.reference}>
                <td><code className="font-mono text-xs truncate block">{t.reference}</code></td>
                <td>{t.status === 'PAID' ? <Badge tone="green">Lunas</Badge> : t.status === 'EXPIRED' ? <Badge tone="amber">Berakhir</Badge> : <Badge tone="blue">Menunggu</Badge>}</td>
                <td>{idr(t.amount)}</td>
                <td>{idr(t.amountWithCode)}</td>
                <td className="font-mono text-xs">{String(t.amountWithCode).slice(-4)}</td>
                <td>{idr(t.feeAmount)}</td>
                <td>{idr(t.netAmount)}</td>
                <td><span title={dateTime(t.createdAt)}>{shortDate(t.createdAt)}</span></td>
                <td>{t.status === 'PENDING' && t.qrisPayload ? (
                  <a href={`https://api.qrserver.com/v1/create-qr-code/?size=400x400&data=${encodeURIComponent(t.qrisPayload)}`} target="_blank" rel="noreferrer" className="link text-xs">Lihat</a>
                ) : '—'}</td>
              </tr>
            ))}
            {txs.length === 0 && <tr><td colSpan={9} className="text-center text-[color:var(--ink-3)]">Belum ada transaksi.</td></tr>}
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
            <Table head={['Referensi', 'Status', 'Jumlah', 'Biaya', 'Terima', 'Rekening', 'Dibuat', 'Aksi']}>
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
          <p className="text-[13px] text-[color:var(--ink-2)]">Ubah aturan toko, QRIS milik Anda, dan URL webhook notifikasi. Webhook menerima event <code>transaction.paid</code> dengan tanda tangan di header <code>X-Lxpay-Signature</code> — lihat <a href="/docs/lxpay" className="link">dokumentasi API</a>.</p>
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
      </div>
    </SiteLayout>
  );
}
