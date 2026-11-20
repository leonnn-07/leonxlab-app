import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { OtpLogin } from '../components/OtpLogin';
import { AppIcon, CopyButton, SiteLayout, fileSizeLabel } from '../components/site';

type User = { name: string; isAdmin: boolean };
type Invitation = { id: string; organizationId: string; organizationName: string; organizationType: string; role: string };
type Organization = { id: string; name: string; type: string; role: 'manager' | 'member' };
type Product = {
  id: string;
  slug: string;
  name: string;
  icon: string | null;
  version: string | null;
  fileName: string | null;
  fileSize: number | null;
  requiresPassword: boolean;
};
type Member = { id: string; name: string | null; phone: string; role: string; status: string };
type GuestLink = { id: string; productId: string; productName: string; createdAt: string; expiresAt: string; revokedAt: string | null };
type Detail = {
  organization: Organization;
  membership: { role: string };
  products: Product[];
  members: Member[];
  links: GuestLink[];
};

const TYPES = [
  { value: 'company', label: 'Perusahaan' },
  { value: 'institution', label: 'Institusi' },
  { value: 'organization', label: 'Organisasi' },
  { value: 'group', label: 'Grup' },
];

async function request<T>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const response = await fetch(url, {
    credentials: 'include',
    ...init,
    headers: { ...(init?.json !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(init?.headers || {}) },
    body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
  });
  const text = await response.text();
  let body: any = {};
  try { body = text ? JSON.parse(text) : {}; } catch { body = {}; }
  if (!response.ok) throw new Error(body.error || body.message || `HTTP ${response.status}`);
  return body as T;
}

function shortDateTime(iso: string) {
  return new Date(iso).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
}

function feedback(error: unknown) {
  return error instanceof Error ? error.message : 'Permintaan gagal diproses.';
}

export function OrganizationsPage() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [detail, setDetail] = useState<Detail | null>(null);
  const [name, setName] = useState('');
  const [type, setType] = useState('company');
  const [invitePhone, setInvitePhone] = useState('');
  const [inviteRole, setInviteRole] = useState<'member' | 'manager'>('member');
  const [expiresInHours, setExpiresInHours] = useState(24);
  const [generatedUrl, setGeneratedUrl] = useState('');
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    try {
      const sessionResponse = await fetch('/api/auth/me', { credentials: 'include' });
      if (!sessionResponse.ok) {
        if (sessionResponse.status === 401 || sessionResponse.status === 404) {
          setUser(null);
          setOrganizations([]);
          setInvitations([]);
          return;
        }
        throw new Error(`Gagal memuat akun (HTTP ${sessionResponse.status})`);
      }
      const session = await sessionResponse.json() as { user?: User };
      if (!session.user) {
        setUser(null);
        return;
      }
      setUser(session.user);
      const data = await request<{ organizations: Organization[]; invitations: Invitation[] }>('/api/organizations');
      setOrganizations(data.organizations);
      setInvitations(data.invitations);
      setSelectedId((id) => data.organizations.some((organization) => organization.id === id) ? id : data.organizations[0]?.id || '');
    } catch (error) {
      setMessage(feedback(error));
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    let active = true;
    void request<Detail>(`/api/organizations/${selectedId}`)
      .then((data) => { if (active) setDetail(data); })
      .catch((error) => { if (active) setMessage(feedback(error)); });
    return () => { active = false; };
  }, [selectedId]);

  async function createOrganization(event: FormEvent) {
    event.preventDefault();
    setBusy('create');
    setMessage('');
    try {
      const result = await request<{ id: string }>('/api/organizations', { method: 'POST', json: { name, type } });
      setName('');
      await load();
      setSelectedId(result.id);
      setMessage('Organisasi berhasil dibuat. Minta admin menetapkan produk yang akan digunakan.');
    } catch (error) {
      setMessage(feedback(error));
    } finally {
      setBusy('');
    }
  }

  async function acceptInvitation(id: string) {
    setBusy(id);
    setMessage('');
    try {
      await request(`/api/organizations/invitations/${id}/accept`, { method: 'POST' });
      await load();
      setMessage('Undangan diterima.');
    } catch (error) {
      setMessage(feedback(error));
    } finally {
      setBusy('');
    }
  }

  async function inviteMember(event: FormEvent) {
    event.preventDefault();
    if (!detail) return;
    setBusy('invite');
    setMessage('');
    try {
      await request(`/api/organizations/${detail.organization.id}/invitations`, {
        method: 'POST',
        json: { phone: invitePhone, role: inviteRole },
      });
      setInvitePhone('');
      const fresh = await request<Detail>(`/api/organizations/${detail.organization.id}`);
      setDetail(fresh);
      setMessage('Undangan tersimpan. Anggota dapat menerimanya setelah masuk menggunakan nomor telepon tersebut.');
    } catch (error) {
      setMessage(feedback(error));
    } finally {
      setBusy('');
    }
  }

  async function removeMember(member: Member) {
    if (!detail || !window.confirm(`Hapus ${member.name || member.phone} dari organisasi?`)) return;
    setBusy(member.id);
    setMessage('');
    try {
      await request(`/api/organizations/${detail.organization.id}/members/${member.id}`, { method: 'DELETE' });
      setDetail(await request<Detail>(`/api/organizations/${detail.organization.id}`));
    } catch (error) {
      setMessage(feedback(error));
    } finally {
      setBusy('');
    }
  }

  async function generateLink(product: Product) {
    if (!detail) return;
    setBusy(product.id);
    setGeneratedUrl('');
    setMessage('');
    try {
      const result = await request<{ url: string; expiresAt: string }>(`/api/organizations/${detail.organization.id}/guest-links`, {
        method: 'POST',
        json: { productId: product.id, expiresInHours },
      });
      setGeneratedUrl(result.url);
      setMessage(`Tautan untuk ${product.name} berlaku sampai ${shortDateTime(result.expiresAt)}.`);
      setDetail(await request<Detail>(`/api/organizations/${detail.organization.id}`));
    } catch (error) {
      setMessage(feedback(error));
    } finally {
      setBusy('');
    }
  }

  async function revokeLink(link: GuestLink) {
    if (!detail || !window.confirm('Cabut tautan unduhan ini sekarang?')) return;
    setBusy(link.id);
    setMessage('');
    try {
      await request(`/api/organizations/${detail.organization.id}/guest-links/${link.id}`, { method: 'DELETE' });
      setDetail(await request<Detail>(`/api/organizations/${detail.organization.id}`));
    } catch (error) {
      setMessage(feedback(error));
    } finally {
      setBusy('');
    }
  }

  return (
    <SiteLayout>
      <main className="container-page max-w-5xl py-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">Organisasi</h1>
            <p className="mt-1 text-[13px] text-[color:var(--ink-2)]">Kelola akses produk bersama, undangan anggota, dan tautan unduhan tamu.</p>
          </div>
          {user?.isAdmin && <a className="btn-outline" href="/admin#organizations">Atur produk organisasi</a>}
        </div>

        {user === undefined && <div className="h-40 animate-pulse rounded-lg bg-[#e6e6e6]" />}
        {user === null && <OtpLogin title="Masuk untuk mengelola organisasi" onDone={() => void load()} />}
        {user && (
          <>
            {message && <p className="mb-4 rounded border border-[color:var(--line)] bg-white px-3 py-2 text-sm">{message}</p>}

            {invitations.length > 0 && <section className="card mb-5 overflow-hidden">
              <h2 className="border-b border-[color:var(--line)] px-5 py-4 font-semibold">Undangan organisasi</h2>
              <ul>
                {invitations.map((invitation) => (
                  <li key={invitation.id} className="flex flex-wrap items-center gap-3 border-t border-[color:var(--line)] px-5 py-3 first:border-t-0">
                    <span className="min-w-0 flex-1"><strong>{invitation.organizationName}</strong> · {TYPES.find((item) => item.value === invitation.organizationType)?.label || invitation.organizationType} · {invitation.role === 'manager' ? 'Pengelola' : 'Anggota'}</span>
                    <button className="btn-primary" disabled={busy === invitation.id} onClick={() => void acceptInvitation(invitation.id)}>
                      {busy === invitation.id ? 'Memproses…' : 'Terima undangan'}
                    </button>
                  </li>
                ))}
              </ul>
            </section>}

            <div className="grid gap-5 lg:grid-cols-[280px_1fr]">
              <aside className="space-y-4">
                <section className="card overflow-hidden">
                  <h2 className="border-b border-[color:var(--line)] px-5 py-4 font-semibold">Organisasi saya</h2>
                  {organizations.length === 0
                    ? <p className="px-5 py-4 text-sm text-[color:var(--ink-2)]">Belum tergabung dalam organisasi.</p>
                    : <ul>{organizations.map((organization) => (
                      <li key={organization.id} className="border-t border-[color:var(--line)] first:border-t-0">
                        <button className={`w-full px-5 py-3 text-left hover:bg-[#f9f9f9] ${selectedId === organization.id ? 'bg-[#f0f6fc]' : ''}`} onClick={() => { setSelectedId(organization.id); setGeneratedUrl(''); }}>
                          <span className="block font-semibold">{organization.name}</span>
                          <span className="text-xs text-[color:var(--ink-2)]">{TYPES.find((item) => item.value === organization.type)?.label || organization.type} · {organization.role === 'manager' ? 'Pengelola' : 'Anggota'}</span>
                        </button>
                      </li>
                    ))}</ul>}
                </section>
                <section className="card p-5">
                  <h2 className="font-semibold">Buat organisasi</h2>
                  <form className="mt-3 space-y-3" onSubmit={(event) => void createOrganization(event)}>
                    <label className="block"><span className="label">Nama</span><input className="input" value={name} onChange={(event) => setName(event.target.value)} minLength={2} maxLength={120} required /></label>
                    <label className="block"><span className="label">Jenis</span><select className="input" value={type} onChange={(event) => setType(event.target.value)}>{TYPES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
                    <button className="btn-primary w-full" disabled={busy === 'create'}>{busy === 'create' ? 'Membuat…' : 'Buat organisasi'}</button>
                  </form>
                </section>
              </aside>

              {detail && (
                <div className="space-y-5">
                  <section className="card overflow-hidden">
                    <div className="border-b border-[color:var(--line)] px-5 py-4">
                      <h2 className="text-lg font-semibold">{detail.organization.name}</h2>
                      <p className="text-[13px] text-[color:var(--ink-2)]">
                        {detail.membership.role === 'manager' ? 'Pengelola organisasi' : 'Anggota organisasi'} · Produk hanya tersedia setelah ditetapkan admin.
                      </p>
                    </div>
                    {detail.products.length === 0
                      ? <p className="px-5 py-5 text-sm text-[color:var(--ink-2)]">Belum ada produk unduhan yang ditetapkan. Hubungi admin LeonXLab.</p>
                      : <div className="divide-y divide-[color:var(--line)]">
                        <div className="flex flex-wrap items-center gap-3 px-5 py-3">
                          <label className="flex items-center gap-2 text-sm"><span>Masa berlaku tautan</span>
                            <select className="input w-auto" value={expiresInHours} onChange={(event) => setExpiresInHours(Number(event.target.value))}>
                              <option value={1}>1 jam</option><option value={24}>24 jam</option><option value={72}>3 hari</option><option value={168}>7 hari</option><option value={720}>30 hari</option>
                            </select>
                          </label>
                          <span className="text-xs text-[color:var(--ink-2)]">Tautan dapat dipakai berulang sampai kedaluwarsa atau dicabut.</span>
                        </div>
                        {detail.products.map((product) => (
                          <div key={product.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
                            <AppIcon product={product} size={40} />
                            <div className="min-w-0 flex-1">
                              <div className="font-semibold">{product.name}</div>
                              <div className="text-[13px] text-[color:var(--ink-2)]">{[product.version && `Versi ${product.version}`, fileSizeLabel(product.fileSize), product.requiresPassword && 'dilindungi password'].filter(Boolean).join(' · ')}</div>
                            </div>
                            <button className="btn-primary" disabled={Boolean(busy)} onClick={() => void generateLink(product)}>
                              {busy === product.id ? 'Membuat…' : 'Buat link tamu'}
                            </button>
                          </div>
                        ))}
                      </div>}
                    {generatedUrl && <div className="border-t border-[color:var(--line)] bg-[#f9f9f9] px-5 py-3">
                      <p className="mb-2 text-xs text-[color:var(--ink-2)]">Simpan atau bagikan tautan ini sekarang. Token penuh tidak ditampilkan lagi setelah halaman dimuat ulang.</p>
                      <div className="flex gap-2"><input className="input min-w-0 font-mono text-xs" readOnly value={generatedUrl} /><CopyButton value={generatedUrl} /></div>
                    </div>}
                  </section>

                  {detail.membership.role === 'manager' && <section className="card overflow-hidden">
                    <div className="border-b border-[color:var(--line)] px-5 py-4"><h2 className="font-semibold">Anggota</h2></div>
                    <form className="grid gap-2 border-b border-[color:var(--line)] bg-[#fafafa] p-4 sm:grid-cols-[1fr_150px_auto]" onSubmit={(event) => void inviteMember(event)}>
                      <input className="input" value={invitePhone} onChange={(event) => setInvitePhone(event.target.value)} placeholder="Nomor WhatsApp, contoh 0812…" minLength={8} required />
                      <select className="input" value={inviteRole} onChange={(event) => setInviteRole(event.target.value as 'member' | 'manager')}><option value="member">Anggota</option><option value="manager">Pengelola</option></select>
                      <button className="btn-outline" disabled={busy === 'invite'}>{busy === 'invite' ? 'Mengundang…' : 'Undang'}</button>
                    </form>
                    <ul>{detail.members.map((member) => (
                      <li key={member.id} className="flex flex-wrap items-center gap-3 border-t border-[color:var(--line)] px-5 py-3 first:border-t-0">
                        <div className="min-w-0 flex-1"><span className="font-medium">{member.name || member.phone}</span><span className="ml-2 text-xs text-[color:var(--ink-2)]">{member.role === 'manager' ? 'Pengelola' : 'Anggota'} · {member.status === 'active' ? 'Aktif' : 'Menunggu undangan'}</span></div>
                        <button className="btn-ghost text-red-700" disabled={busy === member.id} onClick={() => void removeMember(member)}>Hapus</button>
                      </li>
                    ))}</ul>
                  </section>}

                  <section className="card overflow-hidden">
                    <div className="border-b border-[color:var(--line)] px-5 py-4"><h2 className="font-semibold">Tautan unduhan tamu</h2></div>
                    {detail.links.length === 0
                      ? <p className="px-5 py-4 text-sm text-[color:var(--ink-2)]">Belum ada tautan yang dibuat.</p>
                      : <ul>{detail.links.map((link) => {
                        const expired = Date.parse(link.expiresAt) <= Date.now();
                        const inactive = Boolean(link.revokedAt) || expired;
                        return <li key={link.id} className="flex flex-wrap items-center gap-3 border-t border-[color:var(--line)] px-5 py-3 first:border-t-0">
                          <span className="min-w-0 flex-1"><strong>{link.productName}</strong><span className="ml-2 text-xs text-[color:var(--ink-2)]">{inactive ? (link.revokedAt ? 'Dicabut' : 'Kedaluwarsa') : `Berlaku sampai ${shortDateTime(link.expiresAt)}`}</span></span>
                          {!inactive && <button className="btn-ghost text-red-700" disabled={busy === link.id} onClick={() => void revokeLink(link)}>Cabut</button>}
                        </li>;
                      })}</ul>}
                  </section>
                </div>
              )}
            </div>
          </>
        )}
      </main>
    </SiteLayout>
  );
}
