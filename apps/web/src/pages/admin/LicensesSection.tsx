import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { AppIcon } from '../../components/site';
import { Badge, Field, Notice, PageHeader, Panel, Table, adminFetch, localWa, shortDate, statusBadge } from './shared';

type License = {
  id: string; licenseId: string; compactCode: string | null; title: string | null; organizer: string | null; year: number | null;
  environment: string; licenseType: string; status: string; effectiveStatus?: string; expiresAt: string | null; createdAt: string;
  productName: string | null; productSlug: string | null; productIcon: string | null; customerName: string | null; customerPhone: string | null; orderId: string | null;
};
type Entitlement = {
  id: string; kind: 'license' | 'license-manager' | 'releasehub' | 'app'; productName: string; productIcon: string | null; title: string | null;
  identifier: string; status: 'active' | 'expired' | 'revoked'; expiresAt: string | null; orderId: string | null; source: 'order' | 'admin';
  phone: string | null; customerName: string | null; createdAt: string;
};

const KIND: Record<Entitlement['kind'], string> = { license: 'Kode lisensi', 'license-manager': 'Akun API', releasehub: 'Project', app: 'Akses unduhan' };

function EditLicense({ license, onClose, onSaved }: { license: License; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({ title: license.title || '', organizer: license.organizer || '', year: String(license.year || ''), expiresAt: license.expiresAt?.slice(0, 10) || '', status: license.status });
  const [error, setError] = useState('');
  async function save(event: FormEvent) {
    event.preventDefault();
    try {
      await adminFetch(`/api/licenses/${license.id}`, { method: 'PATCH', json: {
        title: form.title, organizer: form.organizer, ...(form.year ? { year: Number(form.year) } : {}),
        expiresAt: form.expiresAt ? new Date(`${form.expiresAt}T23:59:59Z`).toISOString() : null, status: form.status,
      } });
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal menyimpan');
    }
  }
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form onSubmit={(e) => void save(e)} className="w-full max-w-lg rounded-lg bg-white shadow-[0_32px_64px_rgba(0,0,0,0.24)]">
        <div className="border-b border-[color:var(--line)] px-5 py-4">
          <div className="text-[13px] text-[color:var(--ink-2)]">{license.productName || 'Lisensi'}</div>
          <h3 className="font-mono text-base font-semibold">{license.compactCode || license.licenseId}</h3>
        </div>
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <Field label="Judul / acara"><input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
          <Field label="Penyelenggara"><input className="input" value={form.organizer} onChange={(e) => setForm({ ...form, organizer: e.target.value })} /></Field>
          <Field label="Tahun"><input className="input" type="number" value={form.year} onChange={(e) => setForm({ ...form, year: e.target.value })} /></Field>
          <Field label="Berlaku sampai" hint="Kosongkan untuk tanpa batas"><input className="input" type="date" value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} /></Field>
          <Field label="Status">
            <select className="input" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              <option value="active">Aktif</option><option value="revoked">Dicabut</option><option value="expired">Berakhir</option>
            </select>
          </Field>
        </div>
        {error && <div className="px-5 pb-3"><Notice text={error} tone="error" /></div>}
        <div className="flex justify-end gap-2 border-t border-[color:var(--line)] bg-[#f9f9f9] px-5 py-3">
          <button type="button" className="btn-outline" onClick={onClose}>Batal</button>
          <button type="submit" className="btn-primary">Simpan</button>
        </div>
      </form>
    </div>
  );
}

export function LicensesSection({ go }: { go: (section: string) => void }) {
  const [licenses, setLicenses] = useState<License[] | null>(null);
  const [items, setItems] = useState<Entitlement[] | null>(null);
  const [editing, setEditing] = useState<License | null>(null);
  const [query, setQuery] = useState('');
  const [message, setMessage] = useState({ text: '', tone: 'info' as 'info' | 'error' | 'success' });

  const load = useCallback(async () => {
    try {
      const [l, e] = await Promise.all([adminFetch<License[]>('/api/licenses'), adminFetch<Entitlement[]>('/api/admin/entitlements')]);
      setLicenses(l);
      setItems(e);
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Gagal memuat', tone: 'error' });
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const q = query.trim().toLowerCase();
  const shownLicenses = useMemo(() => (licenses || []).filter((l) => !q || `${l.productName} ${l.compactCode} ${l.licenseId} ${l.title} ${l.organizer} ${l.customerName} ${l.customerPhone}`.toLowerCase().includes(q)), [licenses, q]);
  // Licence codes already have their own table above; this one covers subscriptions, projects and app access.
  const shownItems = useMemo(() => (items || []).filter((i) => i.kind !== 'license' && (!q || `${i.productName} ${i.identifier} ${i.title} ${i.customerName} ${i.phone}`.toLowerCase().includes(q))), [items, q]);

  async function removeLicense(license: License) {
    if (!window.confirm(`Hapus lisensi ${license.compactCode || license.licenseId}? Aplikasi yang memakainya akan berhenti.`)) return;
    try {
      await adminFetch(`/api/licenses/${license.id}`, { method: 'DELETE' });
      await load();
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Gagal', tone: 'error' });
    }
  }

  async function act(item: Entitlement, action: 'revoke' | 'activate' | 'extend', days?: number) {
    if (action === 'revoke' && !window.confirm(`Cabut ${item.productName} (${item.identifier}) milik ${item.customerName || localWa(item.phone)}?`)) return;
    try {
      await adminFetch('/api/admin/entitlements/action', { method: 'POST', json: { id: item.id, action, ...(days ? { days } : {}) } });
      setMessage({ text: action === 'extend' ? `Diperpanjang ${days} hari.` : action === 'revoke' ? 'Dicabut.' : 'Diaktifkan kembali.', tone: 'success' });
      await load();
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Gagal', tone: 'error' });
    }
  }

  return (
    <>
      <PageHeader
        title="Lisensi"
        description="Kode lisensi per aplikasi, serta lisensi aplikasi yang dimiliki setiap pengguna."
        actions={<><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cari aplikasi, kode, pengguna" className="input w-64" /><button className="btn-primary" onClick={() => go('assign')}>Assign produk</button></>}
      />
      <div className="mb-3"><Notice text={message.text} tone={message.tone} /></div>

      <Panel title={`Kode lisensi (${shownLicenses.length})`} flush>
        <Table head={['Aplikasi', 'Kode', 'Acara / judul', 'Pengguna', 'Env', 'Status', 'Berlaku s.d.', '']} empty={licenses && !shownLicenses.length ? 'Tidak ada lisensi' : false}>
          {shownLicenses.map((l) => (
            <tr key={l.id}>
              <td><div className="flex items-center gap-2"><AppIcon product={{ name: l.productName || '?', icon: l.productIcon }} size={24} /><span className="font-semibold">{l.productName || '—'}</span></div></td>
              <td><div className="font-mono text-xs">{l.compactCode || '—'}</div><div className="font-mono text-[11px] text-[color:var(--ink-3)]">{l.licenseId}</div></td>
              <td><div>{l.title || '—'}</div><div className="text-xs text-[color:var(--ink-2)]">{[l.organizer, l.year].filter(Boolean).join(' · ')}</div></td>
              <td>{l.customerName || l.customerPhone ? <><div>{l.customerName}</div><div className="text-xs text-[color:var(--ink-2)]">{localWa(l.customerPhone)}</div></> : <span className="text-[color:var(--ink-3)]">—</span>}</td>
              <td>{l.environment === 'development' ? <Badge tone="blue">DEV</Badge> : <Badge tone="grey">PROD</Badge>}</td>
              <td>{statusBadge(l.effectiveStatus || l.status)}</td>
              <td className="whitespace-nowrap">{l.expiresAt ? shortDate(l.expiresAt) : 'Tanpa batas'}</td>
              <td className="whitespace-nowrap text-right">
                <button className="btn-ghost px-2" onClick={() => setEditing(l)}>Ubah</button>
                <button className="btn-ghost px-2 text-[#a4262c]" onClick={() => void removeLicense(l)}>Hapus</button>
              </td>
            </tr>
          ))}
        </Table>
      </Panel>

      <div className="mt-4">
        <Panel title={`User App License (${shownItems.length})`} actions={<span className="text-xs text-[color:var(--ink-2)]">Langganan, project, dan akses aplikasi per pengguna</span>} flush>
          <Table head={['Pengguna', 'Aplikasi', 'Jenis', 'ID', 'Status', 'Berlaku s.d.', 'Sumber', '']} empty={items && !shownItems.length ? 'Belum ada' : false}>
            {shownItems.map((i) => (
              <tr key={i.id}>
                <td><div>{i.customerName || '—'}</div><div className="text-xs text-[color:var(--ink-2)]">{localWa(i.phone)}</div></td>
                <td><div className="flex items-center gap-2"><AppIcon product={{ name: i.productName, icon: i.productIcon }} size={24} /><div><div className="font-semibold">{i.productName}</div>{i.title && <div className="text-xs text-[color:var(--ink-2)]">{i.title}</div>}</div></div></td>
                <td>{KIND[i.kind]}</td>
                <td className="font-mono text-xs">{i.kind === 'app' ? '—' : i.identifier}</td>
                <td>{statusBadge(i.status)}</td>
                <td className="whitespace-nowrap">{i.expiresAt ? shortDate(i.expiresAt) : 'Tanpa batas'}</td>
                <td>{i.source === 'admin' ? <Badge tone="blue">Assign admin</Badge> : i.orderId ? <a href={`/orders/${i.orderId}`} target="_blank" rel="noreferrer" className="link">Pesanan</a> : 'Pesanan'}</td>
                <td className="whitespace-nowrap text-right">
                  {i.kind !== 'app' && <button className="btn-ghost px-2" onClick={() => void act(i, 'extend', 30)}>+30 hari</button>}
                  {i.status === 'revoked'
                    ? <button className="btn-ghost px-2" onClick={() => void act(i, 'activate')}>Aktifkan</button>
                    : <button className="btn-ghost px-2 text-[#a4262c]" onClick={() => void act(i, 'revoke')}>Cabut</button>}
                </td>
              </tr>
            ))}
          </Table>
        </Panel>
      </div>
      {editing && <EditLicense license={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void load(); }} />}
    </>
  );
}
