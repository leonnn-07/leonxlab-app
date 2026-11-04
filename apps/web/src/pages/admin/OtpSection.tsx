import { useEffect, useState, type FormEvent } from 'react';
import { adminFetch, Badge, Field, Notice, Panel, PageHeader, Stat, Table, idr, dateTime, shortDate } from './shared';

type AccountRow = {
  accountId: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  status: string;
  balance: number;
  discountPercent: number;
  testMode: boolean;
  webhookConfigured: boolean;
  apiKeyLast4?: string | null;
  totalSent: number;
  createdAt: string;
};

type ServiceRow = {
  code: string;
  name: string;
  channel: string;
  status: string;
  basePrice: number;
  costPrice: number;
  priceFrom: number;
  tiers: { minQty: number; unitPrice: number }[];
};

type TopupRow = {
  reference: string;
  accountId: string;
  amount: number;
  totalAmount: number;
  uniqueCode: number;
  status: string;
  createdAt: string;
  expiresAt?: string | null;
};

type Overview = {
  accounts: AccountRow[];
  services: ServiceRow[];
  pendingTopups: TopupRow[];
  stats: {
    windowDays: number;
    orders: number;
    delivered: number;
    failed: number;
    revenue: number;
    margin: number;
    topups: number;
    outstandingBalance: number;
    costPricesConfigured: number;
  };
  webhookReady: boolean;
};

type EditState = { code: string; name: string; basePrice: string; costPrice: string; status: string; senderName: string; template: string; tiers: string };

export function OtpSection() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [message, setMessage] = useState({ text: '', tone: 'info' as 'info' | 'error' | 'success' });
  const [balanceFor, setBalanceFor] = useState<string | null>(null);
  const [balanceForm, setBalanceForm] = useState({ amount: '', direction: 'credit' as 'credit' | 'debit', reason: '' });
  const [editing, setEditing] = useState<EditState | null>(null);
  const [accountFor, setAccountFor] = useState<string | null>(null);
  const [accountForm, setAccountForm] = useState({ discountPercent: '0', status: 'active' });

  async function load() {
    try {
      setOverview(await adminFetch<Overview>('/api/otp/admin/overview'));
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Gagal memuat data LxOTP.', tone: 'error' });
      setOverview(null);
    }
  }

  useEffect(() => { void load(); }, []);

  async function adjustBalance(event: FormEvent) {
    event.preventDefault();
    if (!balanceFor) return;
    const amount = Math.round(Number(balanceForm.amount));
    if (!amount || amount <= 0) return setMessage({ text: 'Nominal harus lebih dari 0.', tone: 'error' });
    try {
      const result = await adminFetch<{ balanceAfter: number }>(`/api/otp/admin/accounts/${encodeURIComponent(balanceFor)}/balance`, {
        method: 'POST', json: { amount, direction: balanceForm.direction, reason: balanceForm.reason || undefined },
      });
      setMessage({ text: `Saldo diperbarui menjadi ${idr(result.balanceAfter)}.`, tone: 'success' });
      setBalanceFor(null);
      setBalanceForm({ amount: '', direction: 'credit', reason: '' });
      await load();
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Gagal menyesuaikan saldo.', tone: 'error' });
    }
  }

  async function saveAccount(event: FormEvent) {
    event.preventDefault();
    if (!accountFor) return;
    try {
      await adminFetch(`/api/otp/admin/accounts/${encodeURIComponent(accountFor)}/settings`, {
        method: 'POST', json: { discountPercent: Number(accountForm.discountPercent) || 0, status: accountForm.status },
      });
      setMessage({ text: 'Pengaturan akun tersimpan.', tone: 'success' });
      setAccountFor(null);
      await load();
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Gagal menyimpan pengaturan akun.', tone: 'error' });
    }
  }

  async function rotateKey(accountId: string) {
    try {
      const { apiKey } = await adminFetch<{ apiKey: string }>(`/api/otp/admin/accounts/${encodeURIComponent(accountId)}/rotate-api-key`, { method: 'POST' });
      setMessage({ text: `API key baru untuk ${accountId}: ${apiKey} (tampilkan sekali ke pemilik akun)`, tone: 'success' });
      await load();
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Gagal memutar API key.', tone: 'error' });
    }
  }

  async function confirmTopup(reference: string) {
    try {
      const result = await adminFetch<{ balanceAfter: number }>(`/api/otp/admin/topups/${encodeURIComponent(reference)}/confirm`, { method: 'POST' });
      setMessage({ text: `Top-up dikonfirmasi, saldo akun menjadi ${idr(result.balanceAfter)}.`, tone: 'success' });
      await load();
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Gagal mengonfirmasi top-up.', tone: 'error' });
    }
  }

  async function cancelTopup(reference: string) {
    try {
      await adminFetch(`/api/otp/admin/topups/${encodeURIComponent(reference)}/cancel`, { method: 'POST' });
      setMessage({ text: 'Top-up dibatalkan.', tone: 'success' });
      await load();
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Gagal membatalkan top-up.', tone: 'error' });
    }
  }

  function startEdit(service: ServiceRow) {
    setEditing({
      code: service.code,
      name: service.name,
      basePrice: String(service.basePrice),
      costPrice: String(service.costPrice),
      status: service.status,
      senderName: '',
      template: '',
      tiers: service.tiers.map((tier) => `${tier.minQty}:${tier.unitPrice}`).join(', '),
    });
  }

  async function saveService(event: FormEvent) {
    event.preventDefault();
    if (!editing) return;
    const tiers = editing.tiers
      .split(',')
      .map((chunk) => chunk.trim())
      .filter(Boolean)
      .map((chunk) => {
        const [minQty, unitPrice] = chunk.split(':').map((part) => Number(part.trim()));
        return { minQty: minQty || 1, unitPrice: unitPrice || 0 };
      });
    try {
      await adminFetch(`/api/otp/admin/services/${encodeURIComponent(editing.code)}`, {
        method: 'POST',
        json: {
          name: editing.name,
          basePrice: Math.round(Number(editing.basePrice)),
          costPrice: Math.round(Number(editing.costPrice)),
          status: editing.status,
          ...(editing.senderName ? { senderName: editing.senderName } : {}),
          ...(editing.template ? { template: editing.template } : {}),
          ...(tiers.length ? { tiers } : {}),
        },
      });
      setMessage({ text: `Layanan ${editing.code} diperbarui.`, tone: 'success' });
      setEditing(null);
      await load();
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Gagal menyimpan layanan.', tone: 'error' });
    }
  }

  async function ensurePlatform() {
    try {
      const { account } = await adminFetch<{ account: AccountRow }>('/api/otp/admin/accounts/platform', { method: 'POST' });
      setMessage({ text: `Akun platform siap: ${account.accountId} (saldo ${idr(account.balance)}).`, tone: 'success' });
      await load();
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Gagal menyiapkan akun platform.', tone: 'error' });
    }
  }

  if (!overview) return <PageHeader title="LxOTP" description="Memuat…" />;
  const { accounts, services, pendingTopups, stats } = overview;

  return (
    <>
      <PageHeader
        title="LxOTP"
        description="Layanan OTP WhatsApp prabayar: saldo akun, konfirmasi top-up, dan harga katalog."
        actions={<><button type="button" className="btn-outline" onClick={() => void ensurePlatform()}>Akun platform</button><button type="button" className="btn-outline" onClick={() => void load()}>Muat ulang</button></>}
      />
      {message.text && <Notice text={message.text} tone={message.tone} />}

      <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label={`Pendapatan ${stats.windowDays} hari`} value={idr(stats.revenue)} note={`margin ${idr(stats.margin)}`} />
        <Stat label="OTP terkirim" value={stats.delivered.toLocaleString('id-ID')} note={`${stats.failed} gagal dari ${stats.orders} order`} />
        <Stat label="Saldo mengendap" value={idr(stats.outstandingBalance)} note={`${accounts.length} akun terdaftar`} />
        <Stat label="Top-up masuk" value={idr(stats.topups)} note={`${pendingTopups.length} menunggu konfirmasi`} />
      </div>

      <div className="mt-4 grid gap-4">
        <Panel title="Top-up menunggu konfirmasi">
          <Table head={['Referensi', 'Akun', 'Nominal', 'Dibayar', 'Kode unik', 'Dibuat', 'Aksi']}>
            {pendingTopups.map((topup) => (
              <tr key={topup.reference}>
                <td><code className="block truncate font-mono text-xs">{topup.reference}</code></td>
                <td className="font-mono text-xs">{topup.accountId}</td>
                <td className="tabular-nums">{idr(topup.amount)}</td>
                <td className="tabular-nums">{idr(topup.totalAmount)}</td>
                <td className="font-mono text-xs">{topup.uniqueCode}</td>
                <td className="text-xs">{dateTime(topup.createdAt)}</td>
                <td className="flex gap-1">
                  <button type="button" className="btn-primary px-2 py-1 text-[11px]" onClick={() => void confirmTopup(topup.reference)}>Konfirmasi</button>
                  <button type="button" className="btn-outline px-2 py-1 text-[11px]" onClick={() => void cancelTopup(topup.reference)}>Batal</button>
                </td>
              </tr>
            ))}
            {pendingTopups.length === 0 && <tr><td colSpan={7} className="text-center text-[color:var(--ink-3)]">Tidak ada top-up menunggu.</td></tr>}
          </Table>
        </Panel>

        <Panel title="Akun OTP">
          <Table head={['Akun', 'Kontak', 'Saldo', 'Diskon', 'Terkirim', 'Status', 'Aksi']}>
            {accounts.map((account) => (
              <tr key={account.accountId}>
                <td>
                  <div className="font-medium">{account.name}</div>
                  <code className="block truncate font-mono text-xs text-[color:var(--ink-2)]">{account.accountId}</code>
                </td>
                <td className="text-xs">
                  <div className="font-mono">{account.phone || '—'}</div>
                  <div className="text-[color:var(--ink-2)]">{account.email || '—'}</div>
                </td>
                <td className="font-semibold tabular-nums">{idr(account.balance)}</td>
                <td className="tabular-nums">{account.discountPercent}%</td>
                <td className="tabular-nums">{account.totalSent.toLocaleString('id-ID')}</td>
                <td>
                  {account.status === 'active' ? <Badge tone="green">Aktif</Badge> : <Badge tone="red">Nonaktif</Badge>}
                  {account.testMode && <div className="mt-1"><Badge tone="amber">Uji</Badge></div>}
                </td>
                <td className="flex flex-wrap gap-1">
                  <button type="button" className="btn-outline px-2 py-1 text-[11px]" onClick={() => { setBalanceFor(account.accountId); setBalanceForm({ amount: '', direction: 'credit', reason: '' }); }}>Saldo</button>
                  <button type="button" className="btn-outline px-2 py-1 text-[11px]" onClick={() => { setAccountFor(account.accountId); setAccountForm({ discountPercent: String(account.discountPercent), status: account.status }); }}>Atur</button>
                  <button type="button" className="btn-outline px-2 py-1 text-[11px]" onClick={() => void rotateKey(account.accountId)}>Key</button>
                </td>
              </tr>
            ))}
            {accounts.length === 0 && <tr><td colSpan={7} className="text-center text-[color:var(--ink-3)]">Belum ada akun OTP.</td></tr>}
          </Table>

          {balanceFor && (
            <form onSubmit={adjustBalance} className="mt-4 grid gap-3 rounded border border-[color:var(--line)] p-4 sm:grid-cols-4">
              <div className="text-[13px] sm:col-span-4">Atur saldo <code className="font-mono">{balanceFor}</code></div>
              <Field label="Nominal (Rp)"><input className="input" type="number" min={1} value={balanceForm.amount} onChange={(e) => setBalanceForm({ ...balanceForm, amount: e.target.value })} required /></Field>
              <Field label="Arah"><select className="input" value={balanceForm.direction} onChange={(e) => setBalanceForm({ ...balanceForm, direction: e.target.value as 'credit' | 'debit' })}>
                <option value="credit">Tambah (credit)</option>
                <option value="debit">Kurangi (debit)</option>
              </select></Field>
              <Field label="Alasan"><input className="input" value={balanceForm.reason} onChange={(e) => setBalanceForm({ ...balanceForm, reason: e.target.value })} placeholder="promo / koreksi" /></Field>
              <div className="flex items-end gap-2">
                <button type="submit" className="btn-primary">Simpan</button>
                <button type="button" className="btn-ghost" onClick={() => setBalanceFor(null)}>Batal</button>
              </div>
            </form>
          )}

          {accountFor && (
            <form onSubmit={saveAccount} className="mt-4 grid gap-3 rounded border border-[color:var(--line)] p-4 sm:grid-cols-3">
              <div className="text-[13px] sm:col-span-3">Pengaturan akun <code className="font-mono">{accountFor}</code></div>
              <Field label="Diskon (%)" hint="0–60, berlaku di atas harga tier"><input className="input" type="number" min={0} max={60} value={accountForm.discountPercent} onChange={(e) => setAccountForm({ ...accountForm, discountPercent: e.target.value })} /></Field>
              <Field label="Status"><select className="input" value={accountForm.status} onChange={(e) => setAccountForm({ ...accountForm, status: e.target.value })}>
                <option value="active">Aktif</option>
                <option value="suspended">Nonaktif</option>
              </select></Field>
              <div className="flex items-end gap-2">
                <button type="submit" className="btn-primary">Simpan</button>
                <button type="button" className="btn-ghost" onClick={() => setAccountFor(null)}>Batal</button>
              </div>
            </form>
          )}
        </Panel>

        <Panel title="Katalog & harga">
          <Table head={['Layanan', 'Kode', 'Harga dasar', 'Modal', 'Mulai dari', 'Tier', 'Status', 'Aksi']}>
            {services.map((service) => (
              <tr key={service.code}>
                <td className="font-medium">{service.name}</td>
                <td><code className="font-mono text-xs">{service.code}</code></td>
                <td className="tabular-nums">{idr(service.basePrice)}</td>
                <td className="tabular-nums">{service.costPrice ? idr(service.costPrice) : <span className="text-[color:var(--ink-3)]">belum diisi</span>}</td>
                <td className="tabular-nums">{idr(service.priceFrom)}</td>
                <td className="text-xs text-[color:var(--ink-2)]">{service.tiers.map((tier) => `${tier.minQty.toLocaleString('id-ID')}+: ${idr(tier.unitPrice)}`).join(' · ') || '—'}</td>
                <td>{service.status === 'active' ? <Badge tone="green">Aktif</Badge> : <Badge tone="grey">Nonaktif</Badge>}</td>
                <td><button type="button" className="btn-outline px-2 py-1 text-[11px]" onClick={() => startEdit(service)}>Ubah</button></td>
              </tr>
            ))}
            {services.length === 0 && <tr><td colSpan={8} className="text-center text-[color:var(--ink-3)]">Katalog kosong.</td></tr>}
          </Table>

          {editing && (
            <form onSubmit={saveService} className="mt-4 grid gap-3 rounded border border-[color:var(--line)] p-4 sm:grid-cols-3">
              <div className="text-[13px] sm:col-span-3">Ubah layanan <code className="font-mono">{editing.code}</code></div>
              <Field label="Nama"><input className="input" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} required /></Field>
              <Field label="Harga dasar (Rp)"><input className="input" type="number" min={1} value={editing.basePrice} onChange={(e) => setEditing({ ...editing, basePrice: e.target.value })} required /></Field>
              <Field label="Harga modal (Rp)" hint="Dasar lantai margin Rp50"><input className="input" type="number" min={0} value={editing.costPrice} onChange={(e) => setEditing({ ...editing, costPrice: e.target.value })} /></Field>
              <Field label="Tier (qty:harga, pisah koma)" hint="Contoh: 1:350, 100:300, 1000:265"><input className="input font-mono text-xs" value={editing.tiers} onChange={(e) => setEditing({ ...editing, tiers: e.target.value })} /></Field>
              <Field label="Nama pengirim"><input className="input" value={editing.senderName} onChange={(e) => setEditing({ ...editing, senderName: e.target.value })} placeholder="LeonXLab" /></Field>
              <Field label="Status"><select className="input" value={editing.status} onChange={(e) => setEditing({ ...editing, status: e.target.value })}>
                <option value="active">Aktif</option>
                <option value="inactive">Nonaktif</option>
              </select></Field>
              <Field label="Template pesan" hint="Wajib memuat {{otp}}; {{minutes}} diisi otomatis"><input className="input sm:col-span-3" value={editing.template} onChange={(e) => setEditing({ ...editing, template: e.target.value })} placeholder="Kode OTP Anda: {{otp}}. Berlaku {{minutes}} menit." /></Field>
              <div className="flex items-end gap-2 sm:col-span-3">
                <button type="submit" className="btn-primary">Simpan</button>
                <button type="button" className="btn-ghost" onClick={() => setEditing(null)}>Batal</button>
              </div>
            </form>
          )}
        </Panel>

        <Panel title="Kesiapan layanan">
          <div className="grid gap-3 text-[13px] sm:grid-cols-2">
            <div>
              WhatsApp bot: {overview.webhookReady ? <Badge tone="green">Siap</Badge> : <Badge tone="amber">Secret internal belum diset</Badge>}
              <p className="mt-1 text-[color:var(--ink-2)]">Pengiriman memakai bot WhatsApp in-dyno lewat <code>POST /api/send-otp</code>.</p>
            </div>
            <div>
              Harga modal: <Badge tone={stats.costPricesConfigured === services.length ? 'green' : 'amber'}>{stats.costPricesConfigured}/{services.length} terisi</Badge>
              <p className="mt-1 text-[color:var(--ink-2)]">Layanan tanpa harga modal tidak punya lantai margin, jadi diskon 60% bisa menjual di bawah biaya.</p>
            </div>
          </div>
          <p className="mt-3 text-[13px] text-[color:var(--ink-2)]">
            Pendaftaran terakhir: {accounts[0] ? `${accounts[0].name} (${shortDate(accounts[0].createdAt)})` : '—'}
          </p>
        </Panel>
      </div>
    </>
  );
}
