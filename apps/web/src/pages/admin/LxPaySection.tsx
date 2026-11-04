import { useEffect, useState, type FormEvent } from 'react';
import { adminFetch, Badge, Field, Notice, Panel, PageHeader, Stat, Table, idr, shortDate } from './shared';

type MerchantRow = {
  merchantId: string;
  name: string;
  businessName?: string | null;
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
  isPlatform: boolean;
  holdsStore: boolean;
  apiKeyLast4?: string | null;
  createdAt: string;
};

type WithdrawalRow = {
  reference: string;
  merchantId: string;
  status: string;
  amount: number;
  feeAmount: number;
  netAmount: number;
  bankCode: string;
  accountIdentifier: string;
  accountName?: string | null;
  createdAt: string;
};

type Overview = {
  platform: MerchantRow;
  providers: { name: string; configured: boolean; active: boolean }[];
  qrisConfigured: boolean;
  merchants: MerchantRow[];
  pendingWithdrawals: WithdrawalRow[];
};

const PAYMENT_PROVIDERS = ['qrisstatik', 'midtrans', 'duitku', 'xendit', 'doku', 'ipaymu', 'faspay', 'fasypay'];

export function LxPaySection() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [message, setMessage] = useState({ text: '', tone: 'info' as 'info' | 'error' | 'success' });
  const [editing, setEditing] = useState<string | null>(null); // merchantId being edited
  const [editForm, setEditForm] = useState({ feeMode: 'customer', feePercent: 1, uniqueCodeEnabled: true, provider: 'qrisstatik', qrisPayload: '', apiWebhookUrl: '' });
  const [stmtMerchant, setStmtMerchant] = useState('');
  const [statement, setStatement] = useState('');
  const [stmtResult, setStmtResult] = useState<{ settled: any[]; unmatched: any[] } | null>(null);

  useEffect(() => {
    void adminFetch<Overview>('/api/lxpay/admin/overview').then(setOverview).catch(() => setOverview(null));
  }, []);

  async function saveMerchant(merchantId: string, event: FormEvent) {
    event.preventDefault();
    try {
      await adminFetch(`/api/lxpay/admin/merchants/${encodeURIComponent(merchantId)}/settings`, { method: 'POST', json: editForm });
      setEditing(null);
      setMessage({ text: 'Pengaturan merchant tersimpan.', tone: 'success' });
      void adminFetch<Overview>('/api/lxpay/admin/overview').then(setOverview);
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Gagal menyimpan.', tone: 'error' });
    }
  }

  async function rotateKey(merchantId: string) {
    try {
      const { apiKey } = await adminFetch<{ apiKey: string }>(`/api/lxpay/admin/merchants/${encodeURIComponent(merchantId)}/register-api-key`, { method: 'POST' });
      setMessage({ text: `API key baru: ${apiKey} (tampilkan sekali ini ke merchant)`, tone: 'success' });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Gagal rotasi kunci API.', tone: 'error' });
    }
  }

  async function settle() {
    if (!stmtMerchant) return setMessage({ text: 'Pilih merchant terlebih dahulu.', tone: 'error' });
    try {
      const result = await adminFetch<{ settled: any[]; unmatched: any[]; merchant: any }>(`/api/lxpay/admin/merchants/${encodeURIComponent(stmtMerchant)}/settle`, { method: 'POST', json: { statement } });
      setStmtResult(result);
      setMessage({ text: `Selesai: ${result.settled.length} transaksi tercatat, ${result.unmatched.length} baris tidak cocok.`, tone: result.unmatched.length ? 'amber' as any : 'success' });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Settlement gagal.', tone: 'error' });
    }
  }

  async function completeWithdrawal(reference: string) {
    try {
      await adminFetch(`/api/lxpay/admin/withdrawals/${encodeURIComponent(reference)}/complete`, { method: 'POST' });
      setMessage({ text: 'Penarikan ditandai selesai.', tone: 'success' });
      void adminFetch<Overview>('/api/lxpay/admin/overview').then(setOverview);
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Gagal menyelesaikan penarikan.', tone: 'error' });
    }
  }

  async function cancelWithdrawal(reference: string) {
    try {
      await adminFetch(`/api/lxpay/admin/withdrawals/${encodeURIComponent(reference)}/cancel`, { method: 'POST' });
      setMessage({ text: 'Penarikan dibatalkan, saldo dikembalikan.', tone: 'success' });
      void adminFetch<Overview>('/api/lxpay/admin/overview').then(setOverview);
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Gagal membatalkan penarikan.', tone: 'error' });
    }
  }

  if (!overview) return <PageHeader title="LxPay Gateway" description="Memuat…" />;
  const { platform, providers, qrisConfigured, merchants, pendingWithdrawals } = overview;

  return (
    <>
      <PageHeader title="LxPay Gateway" description="Pembayaran sendiri LeonXLab: merchant self-register, QRIS statis, settlement via mutasi rekening, dan penarikan." />
      {message.text && <Notice text={message.text} tone={message.tone} />}
      <div className="grid gap-4 xl:grid-cols-4 mb-4">
        <Stat label="Saldo platform (LxPay)" value={idr(platform.balance)} note="Sisa float untuk menangani selisih kode unik" />
        <Stat label="Merchant terdaftar" value={merchants.length} note={platform.isPlatform ? 'termasuk toko LeonXLab' : ''} />
        <Stat label="QRIS tersedia" value={qrisConfigured ? 'Ya' : 'Belum'} note={platform.qrisConfigured ? 'QRIS milik toko aktif' : 'Isi config.qrisString / qrisPayload merchant'} />
        <Stat label="Penarikan menunggu" value={pendingWithdrawals.length} note="Selesaikan atau batalkan dari admin" />
      </div>

      <Panel title="Provider pembayaran">
        <div className="grid gap-2 sm:grid-cols-3 text-[13px]">
          {providers.map((p) => (
            <div key={p.name} className="flex items-center gap-2 rounded border border-[color:var(--line)] bg-white p-3">
              <Badge tone={p.configured ? (p.active ? 'green' : 'grey') : 'red'}>{p.name}</Badge>
              <span className="ml-auto text-[color:var(--ink-3)]">{p.configured ? (p.active ? 'Dikonfigurasi' : 'Dikonfigurasi, belum dipakai') : 'Belum ada kredensial (LXPAY_*)'}</span>
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs text-[color:var(--ink-2)]">Aktifkan provider lewat Config Vars Heroku: `LXPAY_MIDTRANS_KEY`, `LXPAY_MIDTRANS_SECRET`, dst. QRIS statis selalu tersedia jika `QRIS_STRING` diisi.</p>
      </Panel>

      <Panel title="Daftar merchant">
        <Table head={['Merchant', 'WA', 'Mode biaya', 'Pajak', 'Saldo', 'Provider', 'Siap', 'Aksi']}>
          {merchants.map((m) => (
            <tr key={m.merchantId}>
              <td>{m.name}{m.isPlatform ? ' (LxPay toko)' : ''}{m.holdsStore ? ' · toko' : ''}</td>
              <td>{m.waNumber || '—'}</td>
              <td>{m.feeMode}</td>
              <td>{m.feePercent}%</td>
              <td>{idr(m.balance)}</td>
              <td>{m.provider}</td>
              <td>{m.providerReady ? <Badge tone="green">Ya</Badge> : <Badge tone="red">Tidak</Badge>}</td>
              <td>
                {m.isPlatform ? <span className="text-xs text-[color:var(--ink-3)]">sistem</span> : (
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="btn-outline text-[11px] px-2 py-1" onClick={() => { setEditForm({ feeMode: m.feeMode, feePercent: m.feePercent, uniqueCodeEnabled: true, provider: m.provider, qrisPayload: m.qrisPayload || '', apiWebhookUrl: m.apiWebhookUrl || '' }); setEditing(m.merchantId); }}>Atur</button>
                    <button type="button" className="btn-outline text-[11px] px-2 py-1" onClick={() => void rotateKey(m.merchantId)}>Kunci API</button>
                  </div>
                )}
              </td>
            </tr>
          ))}
          {merchants.length === 0 && <tr><td colSpan={8} className="text-center text-[color:var(--ink-3)]">Belum ada merchant terdaftar.</td></tr>}
        </Table>
        {editing && (
          <div className="mt-4 card p-4">
            <h3 className="text-sm font-semibold mb-3">Pengaturan merchant: {merchants.find((m) => m.merchantId === editing)?.name}</h3>
            <form onSubmit={(e) => saveMerchant(editing!, e)} className="grid gap-3 sm:grid-cols-2">
              <Field label="Siapa yang membayar pajak 1%"><select className="input" value={editForm.feeMode} onChange={(e) => setEditForm({ ...editForm, feeMode: e.target.value })}>
                <option value="customer">Pelanggan (nominal ditambah)</option>
                <option value="platform">Platform (dikurangi dari merchant)</option>
              </select></Field>
              <Field label="Pajak (%)"><input className="input" type="number" min="0" max="10" value={editForm.feePercent} onChange={(e) => setEditForm({ ...editForm, feePercent: Number(e.target.value) || 0 })} /></Field>
              <Field label="Provider"><select className="input" value={editForm.provider} onChange={(e) => setEditForm({ ...editForm, provider: e.target.value })}>
                {PAYMENT_PROVIDERS.map((p) => <option key={p} value={p}>{p}</option>)}
              </select></Field>
              <Field label="QRIS payload milik merchant (kosongkan = pakai QRIS toko)"><textarea className="input min-h-24 font-mono text-xs" value={editForm.qrisPayload} onChange={(e) => setEditForm({ ...editForm, qrisPayload: e.target.value })} /></Field>
              <Field label="Webhook URL merchant (opsional)"><input className="input" value={editForm.apiWebhookUrl} onChange={(e) => setEditForm({ ...editForm, apiWebhookUrl: e.target.value })} /></Field>
              <div className="sm:col-span-2 flex items-end gap-2">
                <button type="submit" className="btn-primary">Simpan</button>
                <button type="button" className="btn-outline" onClick={() => setEditing(null)}>Batal</button>
              </div>
            </form>
          </div>
        )}
      </Panel>

      <Panel title="Settlement (mutasi rekening toko)">
        <p className="text-[13px] text-[color:var(--ink-2)]">Tempel satu baris mutasi per baris (contoh: `2026-05-20 Rp1.234.000 QRIS`). Setiap nominal dicocokkan FIFO dengan transaksi PENDING yang sama dalam 24 jam terakhir.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label="Merchant"><select className="input" value={stmtMerchant} onChange={(e) => setStmtMerchant(e.target.value)}>
            <option value="">— pilih merchant —</option>
            {merchants.map((m) => <option key={m.merchantId} value={m.merchantId}>{m.name} ({m.merchantId})</option>)}
          </select></Field>
          <Field label="Baris mutasi"><textarea className="input min-h-32 font-mono text-xs" value={statement} onChange={(e) => setStatement(e.target.value)} /></Field>
        </div>
        <div className="mt-3 flex items-end gap-2">
          <button type="button" className="btn-primary" disabled={!stmtMerchant} onClick={() => void settle()}>Proses settlement</button>
          {stmtResult && (
            <div className="ml-auto text-[13px] text-[color:var(--ink-2)]">{stmtResult.settled.length} tercatat · {stmtResult.unmatched.length} tidak cocok</div>
          )}
        </div>
        {stmtResult?.unmatched.length && (
          <div className="mt-3 overflow-x-auto text-[12px]">
            <Table head={['Baris', 'Nominal', 'Keterangan']}>
              {stmtResult.unmatched.map((u, i) => (
                <tr key={i}><td>{u.line}</td><td>{u.amount ? idr(u.amount) : '—'}</td><td>{u.reason}</td></tr>
              ))}
            </Table>
          </div>
        )}
      </Panel>

      <Panel title="Penarikan merchant (menunggu)">
        <Table head={['Referensi', 'Merchant', 'Jumlah', 'Biaya+Pajak', 'Terima', 'Rekening', 'Dibuat', 'Aksi']}>
          {pendingWithdrawals.map((w) => (
            <tr key={w.reference}>
              <td><code className="font-mono text-xs truncate block">{w.reference}</code></td>
              <td>{w.merchantId}</td>
              <td>{idr(w.amount)}</td>
              <td>{idr(w.feeAmount)}</td>
              <td>{idr(w.netAmount)}</td>
              <td>{w.bankCode} {w.accountIdentifier}</td>
              <td>{shortDate(w.createdAt)}</td>
              <td className="flex gap-1">
                <button type="button" className="btn-outline text-[11px] px-2 py-1" onClick={() => void completeWithdrawal(w.reference)}>Selesai</button>
                <button type="button" className="btn-outline text-[11px] px-2 py-1" onClick={() => void cancelWithdrawal(w.reference)}>Batal</button>
              </td>
            </tr>
          ))}
          {pendingWithdrawals.length === 0 && <tr><td colSpan={8} className="text-center text-[color:var(--ink-3)]">Tidak ada penarikan menunggu.</td></tr>}
        </Table>
      </Panel>
    </>
  );
}
