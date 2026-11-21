import { useCallback, useEffect, useState } from 'react';
import { AppIcon, CopyButton, SiteLayout, fileSizeLabel, type DownloadInfo } from '../components/site';
import { OtpLogin } from '../components/OtpLogin';
import { DownloadDialog } from '../components/DownloadDialog';

interface SessionUser { id: string; name: string; phone?: string; email?: string; isAdmin?: boolean }
interface Entitlement {
  id: string;
  kind: 'license' | 'license-manager' | 'releasehub' | 'app';
  productName: string;
  productSlug: string | null;
  productIcon: string | null;
  title: string | null;
  identifier: string;
  status: 'active' | 'expired' | 'revoked';
  expiresAt: string | null;
  orderId: string | null;
  source: 'order' | 'admin';
}
type Download = DownloadInfo & { slug: string; name: string; icon: string | null };

const KIND_LABEL: Record<Entitlement['kind'], string> = {
  license: 'Kode lisensi',
  'license-manager': 'Account ID',
  releasehub: 'Project ID',
  app: 'Akses aplikasi',
};
const STATUS: Record<Entitlement['status'], { text: string; cls: string }> = {
  active: { text: 'Aktif', cls: 'bg-[#dff6dd] text-[#0f7b0f]' },
  expired: { text: 'Berakhir', cls: 'bg-[#fff4ce] text-[#8a5a00]' },
  revoked: { text: 'Dicabut', cls: 'bg-[#fde7e9] text-[#a4262c]' },
};

// Placeholder addresses assigned by the backend before real emails existed (phone digits / WA number).
const isPlaceholderEmail = (email?: string | null) => !email || /^\d+@(wa\.)?leonxlab\.app$/.test(email);
const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());

/** Accounts without a real email are asked for one before anything else: email is the OTP
 *  backup channel and where invoices and payment receipts are delivered. */
function EmailGate({ user, onSaved }: { user: SessionUser; onSaved: () => void }) {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function save() {
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch('/api/auth/me', { method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email.trim() }) });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.message || 'Gagal menyimpan email');
      onSaved();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Gagal menyimpan email');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); void save(); }} className="card mx-auto max-w-md p-6 sm:p-8">
      <h1 className="mt-4 text-2xl font-extrabold">Tambahkan email</h1>
      <p className="mt-1 text-sm text-slate-600">Halo{user.name ? `, ${user.name}` : ''}! Akun Anda belum memiliki alamat email. Email diperlukan untuk menerima kode OTP cadangan saat WhatsApp bermasalah, invoice, dan bukti pembayaran.</p>
      <div className="mt-6">
        <label className="label" htmlFor="gate-email">Alamat email</label>
        <input id="gate-email" className="input" type="email" value={email} autoFocus placeholder="nama@email.com" onChange={(e) => setEmail(e.target.value)} />
      </div>
      <button disabled={busy || !isEmail(email)} className="btn-primary btn-lg mt-6 w-full">Simpan &amp; lanjutkan</button>
      {message && <p className="mt-4 rounded-xl bg-slate-100 px-3 py-2 text-sm text-slate-700">{message}</p>}
    </form>
  );
}

function EntitlementRow({ item }: { item: Entitlement }) {
  const action = item.kind === 'releasehub'
    ? { href: '/console/releasehub', label: 'Buka konsol' }
    : item.kind === 'license-manager' ? { href: '/docs/license-manager', label: 'Dokumentasi' } : null;
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[color:var(--line)] px-5 py-4 first:border-t-0">
      <AppIcon product={{ name: item.productName, icon: item.productIcon }} size={40} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">{item.productName}</span>
          {item.title && <span className="text-[13px] text-[color:var(--ink-2)]">· {item.title}</span>}
          <span className={`rounded px-2 py-0.5 text-xs font-semibold ${STATUS[item.status].cls}`}>{STATUS[item.status].text}</span>
        </div>
        <div className="mt-0.5 text-[13px] text-[color:var(--ink-2)]">
          {KIND_LABEL[item.kind]}{item.kind !== 'app' && <>: <span className="font-mono text-[color:var(--ink)]">{item.identifier}</span></>}
          {' · '}{item.expiresAt ? `berlaku s.d. ${new Date(item.expiresAt).toLocaleDateString('id-ID', { dateStyle: 'medium' })}` : 'tanpa batas waktu'}
          {item.source === 'admin' && ' · dari LeonXLab'}
        </div>
      </div>
      <div className="flex gap-2">
        {item.kind !== 'app' && <CopyButton value={item.identifier} />}
        {item.orderId && item.kind !== 'app' && <a href={`/orders/${item.orderId}`} className="btn-outline">Detail</a>}
        {action && <a href={action.href} className="btn-ghost">{action.label}</a>}
      </div>
    </li>
  );
}

export function AccountPage() {
  const [user, setUser] = useState<SessionUser | null | undefined>(undefined);
  const [items, setItems] = useState<Entitlement[]>([]);
  const [downloads, setDownloads] = useState<Download[]>([]);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [saved, setSaved] = useState('');
  const [downloading, setDownloading] = useState<Download | null>(null);

  const load = useCallback(async () => {
    const response = await fetch('/api/auth/me', { credentials: 'include' });
    const data = response.ok ? await response.json() : null;
    if (!data?.user) return setUser(null);
    setUser(data.user);
    setName(data.user.name || '');
    setEmail(isPlaceholderEmail(data.user.email) ? '' : data.user.email || '');
    const owned = await fetch('/api/customers/me/entitlements', { credentials: 'include' });
    const body = owned.ok ? await owned.json() : { items: [], downloads: [] };
    setItems(body.items || []);
    setDownloads(body.downloads || []);
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function saveProfile() {
    const payload: Record<string, string> = { name };
    // Email is sent only when it is a valid non-empty address; clearing it is not allowed
    // (email is the OTP backup channel and the invoice destination).
    if (email.trim() !== '' && isEmail(email)) payload.email = email.trim();
    const response = await fetch('/api/auth/me', { method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const result = await response.json().catch(() => null);
    setSaved(response.ok && result?.ok ? 'Profil tersimpan' : result?.message || 'Gagal menyimpan');
    window.setTimeout(() => setSaved(''), 2500);
  }

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    localStorage.removeItem('leonxlab_phone');
    setUser(null);
  }

  const active = items.filter((i) => i.status === 'active');
  const inactive = items.filter((i) => i.status !== 'active');

  return (
    <SiteLayout>
      <div className="container-page max-w-5xl py-8">
        {user === undefined && <div className="h-40 animate-pulse rounded-lg bg-[#e6e6e6]" />}
        {user === null && <OtpLogin title="Masuk ke akun Anda" onDone={() => void load()} />}
        {user && isPlaceholderEmail(user.email) && <EmailGate user={user} onSaved={() => void load()} />}
        {user && !isPlaceholderEmail(user.email) && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-semibold">Halo, {user.name || 'Pelanggan'}</h1>
                <p className="text-[13px] text-[color:var(--ink-2)]">0{String(user.phone || '').replace(/\D/g, '').replace(/^62/, '')}</p>
              </div>
              <div className="flex gap-2">
                <a href="/organizations" className="btn-outline">Organisasi</a>
                {user.isAdmin && <a href="/admin" className="btn-dark">Dashboard admin</a>}
                <button className="btn-outline" onClick={() => void logout()}>Keluar</button>
              </div>
            </div>

            <div className="mt-6 grid gap-4 lg:grid-cols-[1fr_300px]">
              <div className="min-w-0 space-y-4">
                <section className="card overflow-hidden">
                  <div className="flex items-baseline justify-between border-b border-[color:var(--line)] px-5 py-4">
                    <h2 className="text-base font-semibold">Lisensi saya</h2>
                    <span className="text-[13px] text-[color:var(--ink-2)]">{active.length} aktif</span>
                  </div>
                  {items.length === 0
                    ? <p className="px-5 py-6 text-[13px] text-[color:var(--ink-2)]">Belum ada lisensi, langganan, atau project. <a href="/store" className="link">Lihat aplikasi</a>.</p>
                    : <ul>{[...active, ...inactive].map((item) => <EntitlementRow key={item.id} item={item} />)}</ul>}
                </section>

                {downloads.length > 0 && (
                  <section className="card overflow-hidden">
                    <h2 className="border-b border-[color:var(--line)] px-5 py-4 text-base font-semibold">Unduhan</h2>
                    <ul>
                      {downloads.map((app) => (
                        <li key={app.slug} className="flex items-center gap-4 border-t border-[color:var(--line)] px-5 py-4 first:border-t-0">
                          <AppIcon product={app} size={40} />
                          <div className="min-w-0 flex-1">
                            <div className="font-semibold">{app.name}</div>
                            <div className="text-[13px] text-[color:var(--ink-2)]">{[app.version && `Versi ${app.version}`, fileSizeLabel(app.fileSize), app.requiresPassword && 'butuh password'].filter(Boolean).join(' · ')}</div>
                          </div>
                          <button type="button" className="btn-primary" onClick={() => setDownloading(app)}>Unduh</button>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </div>

              <div className="space-y-4">
                <section className="card p-5">
                  <h2 className="text-base font-semibold">Profil</h2>
                  <label className="label mt-4" htmlFor="acc-name">Nama</label>
                  <input id="acc-name" className="input" value={name} onChange={(e) => setName(e.target.value)} />
                  <label className="label mt-3" htmlFor="acc-email">Email</label>
                  <input id="acc-email" className="input" type="email" value={email} placeholder="nama@email.com" onChange={(e) => setEmail(e.target.value)} />
                  <p className="mt-1 text-xs text-[color:var(--ink-3)]">Untuk OTP cadangan, invoice, dan bukti pembayaran.</p>
                  <button className="btn-primary mt-3 w-full" disabled={!name.trim() || (email.trim() !== '' && !isEmail(email))} onClick={() => void saveProfile()}>Simpan</button>
                  {saved && <p className="mt-2 text-center text-[13px] text-[color:var(--ink-2)]">{saved}</p>}
                </section>
                <a href="/orders" className="card card-hover block p-5">
                  <div className="font-semibold">Riwayat pesanan</div>
                  <div className="text-[13px] text-[color:var(--ink-2)]">Status pembayaran dan kode lisensi</div>
                </a>
              </div>
            </div>
          </>
        )}
      </div>
      {downloading && <DownloadDialog app={{ slug: downloading.slug, name: downloading.name, icon: downloading.icon, download: downloading }} onClose={() => setDownloading(null)} />}
    </SiteLayout>
  );
}
