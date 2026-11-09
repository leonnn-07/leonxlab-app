import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AppIcon } from '../../components/site';
import { Notice, PageHeader, Panel, adminFetch, shortDate } from './shared';

type Product = {
  id: string;
  name: string;
  icon: string | null;
  status: string;
  download: { version: string | null; fileName: string | null; fileSize: number | null } | null;
};
type Organization = {
  id: string;
  name: string;
  type: string;
  createdAt: string;
  memberCount: number;
  products: Product[];
};

const TYPE_LABEL: Record<string, string> = {
  group: 'Grup',
  institution: 'Institusi',
  organization: 'Organisasi',
  company: 'Perusahaan',
};

export function OrganizationsSection() {
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [organizationName, setOrganizationName] = useState('');
  const [organizationType, setOrganizationType] = useState('company');
  const [managerPhone, setManagerPhone] = useState('');
  const [message, setMessage] = useState({ text: '', tone: 'info' as 'info' | 'error' | 'success' });

  const selected = organizations.find((organization) => organization.id === selectedId);
  const availableProducts = useMemo(
    () => products.filter((product) => product.status === 'published' && product.download),
    [products],
  );

  async function load() {
    try {
      const [groups, catalog] = await Promise.all([
        adminFetch<Organization[]>('/api/admin/organizations'),
        adminFetch<Product[]>('/api/products?all=1'),
      ]);
      setOrganizations(groups);
      setProducts(catalog);
      setSelectedId((id) => groups.some((organization) => organization.id === id) ? id : groups[0]?.id || '');
      const currentId = selectedId && groups.some((organization) => organization.id === selectedId) ? selectedId : groups[0]?.id;
      const current = groups.find((organization) => organization.id === currentId);
      setSelectedProductIds(current?.products.map((product) => product.id) || []);
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Gagal memuat organisasi', tone: 'error' });
    }
  }

  useEffect(() => { void load(); }, []);

  function chooseOrganization(id: string) {
    setSelectedId(id);
    setSelectedProductIds(organizations.find((organization) => organization.id === id)?.products.map((product) => product.id) || []);
    setMessage({ text: '', tone: 'info' });
  }

  async function saveProducts() {
    if (!selected) return;
    setBusy(true);
    setMessage({ text: '', tone: 'info' });
    try {
      await adminFetch(`/api/admin/organizations/${selected.id}/products`, {
        method: 'PUT',
        json: { productIds: selectedProductIds },
      });
      setMessage({ text: 'Produk organisasi berhasil diperbarui.', tone: 'success' });
      await load();
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Gagal menyimpan produk', tone: 'error' });
    } finally {
      setBusy(false);
    }
  }

  async function createOrganization(event: FormEvent) {
    event.preventDefault();
    setCreating(true);
    setMessage({ text: '', tone: 'info' });
    try {
      const result = await adminFetch<{ id: string }>('/api/admin/organizations', {
        method: 'POST',
        json: { name: organizationName, type: organizationType, managerPhone },
      });
      setOrganizationName('');
      setManagerPhone('');
      setSelectedProductIds([]);
      await load();
      setSelectedId(result.id);
      setMessage({ text: 'Organisasi dibuat dan pengelola menerima undangan di akunnya.', tone: 'success' });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Gagal membuat organisasi', tone: 'error' });
    } finally {
      setCreating(false);
    }
  }

  return (
    <>
      <PageHeader title="Organisasi" description="Tentukan produk unduhan yang tersedia untuk setiap grup, institusi, organisasi, atau perusahaan." />
      <Panel title="Buat organisasi">
        <form className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" onSubmit={(event) => void createOrganization(event)}>
          <label className="block"><span className="label">Nama organisasi</span><input className="input" value={organizationName} onChange={(event) => setOrganizationName(event.target.value)} minLength={2} maxLength={120} required /></label>
          <label className="block"><span className="label">Jenis</span><select className="input" value={organizationType} onChange={(event) => setOrganizationType(event.target.value)}>{Object.entries(TYPE_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label className="block"><span className="label">Nomor WhatsApp pengelola</span><input className="input" value={managerPhone} onChange={(event) => setManagerPhone(event.target.value)} placeholder="0812xxxxxxxx" minLength={8} required /></label>
          <div className="flex items-end"><button className="btn-primary w-full" disabled={creating}>{creating ? 'Membuat…' : 'Buat organisasi'}</button></div>
        </form>
        <div className="mt-3"><Notice text={message.text} tone={message.tone} /></div>
      </Panel>
      {organizations.length === 0
        ? <Panel><p className="text-sm text-[color:var(--ink-2)]">Pengguna juga dapat membuat organisasinya sendiri dari halaman <a className="link" href="/organizations">Organisasi</a>.</p></Panel>
        : <div className="grid gap-4 xl:grid-cols-[320px_1fr]">
          <Panel title="Daftar organisasi" flush>
            <ul>
              {organizations.map((organization) => (
                <li key={organization.id} className="border-t border-[color:var(--line)] first:border-t-0">
                  <button type="button" onClick={() => chooseOrganization(organization.id)}
                    className={`w-full px-4 py-3 text-left hover:bg-[#f9f9f9] ${organization.id === selectedId ? 'bg-[#f0f6fc]' : ''}`}>
                    <span className="block font-semibold">{organization.name}</span>
                    <span className="text-xs text-[color:var(--ink-2)]">
                      {TYPE_LABEL[organization.type] || organization.type} · {organization.memberCount} anggota · {organization.products.length} produk
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </Panel>

          {selected && <Panel title={`Produk untuk ${selected.name}`}>
            <p className="mb-4 text-[13px] text-[color:var(--ink-2)]">
              Anggota organisasi dapat mengunduh produk yang ditetapkan di sini. Perubahan akses akan langsung mencabut tautan tamu untuk produk yang dihapus.
            </p>
            {availableProducts.length === 0
              ? <p className="text-sm text-[color:var(--ink-2)]">Belum ada produk terbit dengan file unduhan.</p>
              : <div className="grid gap-2 sm:grid-cols-2">
                {availableProducts.map((product) => (
                  <label key={product.id} className="flex cursor-pointer items-center gap-3 rounded border border-[color:var(--line-strong)] px-3 py-2.5 hover:bg-[#f9f9f9]">
                    <input type="checkbox" className="h-4 w-4 accent-[#005fb8]" checked={selectedProductIds.includes(product.id)}
                      onChange={(event) => setSelectedProductIds((ids) => event.target.checked ? [...ids, product.id] : ids.filter((id) => id !== product.id))} />
                    <AppIcon product={product} size={36} />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold">{product.name}</span>
                      <span className="block truncate text-xs text-[color:var(--ink-2)]">{product.download?.fileName || 'File unduhan tersedia'}</span>
                    </span>
                  </label>
                ))}
              </div>}
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button type="button" className="btn-primary" disabled={busy} onClick={() => void saveProducts()}>
                {busy ? 'Menyimpan…' : 'Simpan produk'}
              </button>
              <span className="text-xs text-[color:var(--ink-2)]">Dibuat {shortDate(selected.createdAt)}</span>
            </div>
            <div className="mt-3"><Notice text={message.text} tone={message.tone} /></div>
          </Panel>}
        </div>}
    </>
  );
}
