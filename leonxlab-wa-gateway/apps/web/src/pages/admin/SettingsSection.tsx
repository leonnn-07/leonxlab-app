import { useEffect, useState, type FormEvent } from 'react';
import { Badge, Field, Notice, PageHeader, Panel, adminFetch, dateTime } from './shared';

type PaymentInfo = {
  status?: string;
  pakasir?: { configured: boolean; slug: string | null; webhookSecretConfigured: boolean; webhookUrl: string };
};
type System = { database: string; storage: string; realtime: string; pakasir: boolean; keepAlive?: { at?: string; database?: boolean } | null };
type BotStatus = { ready?: boolean; pairing?: boolean; message?: string };

export function PaymentsSection() {
  const [info, setInfo] = useState<PaymentInfo | null>(null);
  const [form, setForm] = useState({ merchantId: '', browserId: '', bearerToken: '', refreshCookie: '', amountScale: '100' });
  const [message, setMessage] = useState({ text: '', tone: 'info' as 'info' | 'error' | 'success' });

  useEffect(() => { void adminFetch<PaymentInfo>('/api/admin/payment-integration').then(setInfo).catch(() => undefined); }, []);

  async function save(event: FormEvent) {
    event.preventDefault();
    try {
      await adminFetch('/api/admin/payment-integration', { method: 'PUT', json: { ...form, amountScale: Number(form.amountScale || 100) } });
      setForm((f) => ({ ...f, bearerToken: '', refreshCookie: '' }));
      setMessage({ text: 'Tersimpan. Poller GoPay mengecek setiap 15 detik.', tone: 'success' });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Gagal', tone: 'error' });
    }
  }

  const p = info?.pakasir;
  return (
    <>
      <PageHeader title="Pembayaran" description="Pakasir sebagai gateway utama, GoPay QRIS sebagai cadangan." />
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Pakasir (utama)">
          {p ? (
            <dl className="grid grid-cols-[140px_1fr] gap-y-2.5 text-[13px]">
              <dt className="text-[color:var(--ink-2)]">Status</dt><dd>{p.configured ? <Badge tone="green">Aktif · {p.slug}</Badge> : <Badge tone="amber">Belum dikonfigurasi</Badge>}</dd>
              <dt className="text-[color:var(--ink-2)]">Webhook secret</dt><dd>{p.webhookSecretConfigured ? 'Terpasang' : 'Belum diisi'}</dd>
              <dt className="text-[color:var(--ink-2)]">Webhook URL</dt><dd><code className="select-all break-all rounded bg-[#f3f3f3] px-1.5 py-0.5 text-xs">{p.webhookUrl}</code></dd>
            </dl>
          ) : <p className="text-[13px] text-[color:var(--ink-2)]">Memuat…</p>}
          <p className="mt-4 text-xs text-[color:var(--ink-2)]">Kunci Pakasir diatur lewat Config Vars Heroku (PAKASIR_SLUG, PAKASIR_API_KEY, PAKASIR_WEBHOOK_SECRET).</p>
        </Panel>
        <Panel title={`GoPay QRIS (cadangan)${info?.status ? ` · ${info.status}` : ''}`}>
          <form onSubmit={(e) => void save(e)} className="grid gap-3 sm:grid-cols-2">
            <Field label="Merchant ID"><input className="input" value={form.merchantId} onChange={(e) => setForm({ ...form, merchantId: e.target.value })} /></Field>
            <Field label="Browser ID"><input className="input" value={form.browserId} onChange={(e) => setForm({ ...form, browserId: e.target.value })} /></Field>
            <div className="sm:col-span-2"><Field label="Bearer token baru"><textarea className="input min-h-20 font-mono text-xs" value={form.bearerToken} onChange={(e) => setForm({ ...form, bearerToken: e.target.value })} /></Field></div>
            <div className="sm:col-span-2"><Field label="refresh_token baru" hint="Tanpa awalan Cookie:."><textarea className="input min-h-20 font-mono text-xs" value={form.refreshCookie} onChange={(e) => setForm({ ...form, refreshCookie: e.target.value })} /></Field></div>
            <Field label="Amount scale"><input className="input" inputMode="numeric" value={form.amountScale} onChange={(e) => setForm({ ...form, amountScale: e.target.value })} /></Field>
            <div className="flex items-end"><button type="submit" className="btn-primary">Simpan</button></div>
            <div className="sm:col-span-2"><Notice text={message.text} tone={message.tone} /></div>
            <p className="text-xs text-[color:var(--ink-2)] sm:col-span-2">Token hanya disimpan di server. Jangan menempelkan token aktif di chat atau repository.</p>
          </form>
        </Panel>
      </div>
    </>
  );
}

export function SystemSection() {
  const [system, setSystem] = useState<System | null>(null);
  const [bot, setBot] = useState<BotStatus | null>(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    void adminFetch<System>('/api/admin/system').then(setSystem).catch(() => undefined);
    void fetch('/bot/status')
      .then(async (response) => {
        const body = await response.json().catch(() => ({}));
        if (!response.ok) return { ...body, message: 'WhatsApp sedang tidak tersedia.' };
        return body;
      })
      .then(setBot)
      .catch(() => setBot({ message: 'WhatsApp sedang tidak tersedia.' }));
  }, []);

  async function keepAlive() {
    try {
      const result = await adminFetch<{ database?: boolean }>('/api/admin/keepalive', { method: 'POST' });
      setMessage(result.database ? 'Database merespons. Supabase tetap aktif.' : 'Database tidak merespons.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Gagal');
    }
  }

  return (
    <>
      <PageHeader title="Sistem" description="WhatsApp bot, database, dan pemeliharaan." />
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="WhatsApp bot" actions={<a href="/whatsapp-setup" className="btn-outline">Hubungkan / scan QR</a>}>
          <div className="text-[13px]">
            {bot?.ready ? <Badge tone="green">Terhubung</Badge> : bot?.message ? <><Badge tone="red">Tidak tersedia</Badge><p className="mt-2 text-[color:var(--ink-2)]">{bot.message}</p></> : <Badge tone="amber">{bot?.pairing ? 'Menunggu scan QR' : 'Menyambung ulang'}</Badge>}
            <p className="mt-3 text-[color:var(--ink-2)]">Bot mengirim OTP, notifikasi lisensi, dan meneruskan gambar/video dari pelanggan ke nomor owner dengan ID tiket. Balas dengan <code>#ID pesan</code>.</p>
          </div>
        </Panel>
        <Panel title="Infrastruktur" actions={<button className="btn-outline" onClick={() => void keepAlive()}>Ping database</button>}>
          {system ? (
            <dl className="grid grid-cols-[140px_1fr] gap-y-2.5 text-[13px]">
              <dt className="text-[color:var(--ink-2)]">Database</dt><dd>{system.database}</dd>
              <dt className="text-[color:var(--ink-2)]">Storage</dt><dd>{system.storage}</dd>
              <dt className="text-[color:var(--ink-2)]">Realtime</dt><dd>{system.realtime}</dd>
              <dt className="text-[color:var(--ink-2)]">Keep-alive terakhir</dt><dd>{system.keepAlive?.at ? `${dateTime(system.keepAlive.at)} · ${system.keepAlive.database ? 'OK' : 'gagal'}` : 'belum berjalan'}</dd>
            </dl>
          ) : <p className="text-[13px] text-[color:var(--ink-2)]">Memuat…</p>}
          {message && <div className="mt-3"><Notice text={message} /></div>}
        </Panel>
      </div>
    </>
  );
}
