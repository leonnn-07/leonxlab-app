import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AppIcon } from '../../components/site';
import { ProductMediaEditor } from '../../components/ProductMediaEditor';
import { AppFileEditor } from './AppFileEditor';
import { Badge, Field, Notice, PageHeader, Panel, adminFetch, idr } from './shared';

type Product = {
  id: string; slug: string; name: string; description: string; category: string; platform: string; version: string; price: number;
  status: 'draft' | 'published' | 'archived'; features: string | string[]; screenshots: string | string[]; icon: string | null;
  tagline: string | null; publisher: string | null; sortOrder: number; testModeEnabled: number | boolean;
  storeVisible: number | boolean;
  download: { fileName: string | null } | null;
};

const CATEGORIES = ['Desktop Software', 'Event Software', 'SaaS', 'Utilities', 'Other'];
const TABS = [
  { id: 'info', label: 'Info toko' },
  { id: 'media', label: 'Ikon & screenshot' },
  { id: 'file', label: 'File aplikasi' },
] as const;

function list(value: string | string[]) {
  if (Array.isArray(value)) return value;
  try { const parsed = JSON.parse(value || '[]'); return Array.isArray(parsed) ? parsed : []; } catch { return []; }
}

function InfoEditor({ product, onSaved }: { product: Product; onSaved: () => void }) {
  const [form, setForm] = useState(() => ({
    name: product.name, tagline: product.tagline || '', publisher: product.publisher || 'LeonXLab', description: product.description,
    category: product.category, platform: product.platform, version: product.version, price: String(product.price ?? 0),
    status: product.status, features: list(product.features).join('\n'), sortOrder: String(product.sortOrder ?? 0), testModeEnabled: Boolean(Number(product.testModeEnabled)),
    storeVisible: Boolean(Number(product.storeVisible)),
  }));
  const [message, setMessage] = useState({ text: '', tone: 'info' as 'info' | 'error' | 'success' });
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  async function save(event: FormEvent) {
    event.preventDefault();
    try {
      await adminFetch(`/api/products/${product.id}`, { method: 'PATCH', json: {
        name: form.name, tagline: form.tagline, publisher: form.publisher, description: form.description, category: form.category,
        platform: form.platform, version: form.version, price: Number(form.price || 0), status: form.status, sortOrder: Number(form.sortOrder || 0),
        features: form.features.split('\n').map((f) => f.trim()).filter(Boolean), testModeEnabled: form.testModeEnabled, storeVisible: form.storeVisible,
      } });
      setMessage({ text: 'Tersimpan.', tone: 'success' });
      onSaved();
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Gagal menyimpan', tone: 'error' });
    }
  }

  const free = Number(form.price || 0) <= 0;
  return (
    <form onSubmit={(e) => void save(e)} className="grid gap-4 sm:grid-cols-2">
      <Field label="Nama"><input className="input" value={form.name} onChange={(e) => set({ name: e.target.value })} /></Field>
      <Field label="Penerbit"><input className="input" value={form.publisher} onChange={(e) => set({ publisher: e.target.value })} /></Field>
      <div className="sm:col-span-2"><Field label="Tagline" hint="Satu kalimat di bawah nama produk."><input className="input" maxLength={120} value={form.tagline} onChange={(e) => set({ tagline: e.target.value })} /></Field></div>
      <div className="sm:col-span-2"><Field label="Deskripsi"><textarea className="input min-h-28" value={form.description} onChange={(e) => set({ description: e.target.value })} /></Field></div>
      <div className="sm:col-span-2"><Field label="Fitur" hint="Satu fitur per baris."><textarea className="input min-h-24" value={form.features} onChange={(e) => set({ features: e.target.value })} /></Field></div>
      <Field label="Kategori"><select className="input" value={form.category} onChange={(e) => set({ category: e.target.value })}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
      <Field label="Platform"><input className="input" value={form.platform} onChange={(e) => set({ platform: e.target.value })} placeholder="Windows" /></Field>
      <Field label="Versi"><input className="input" value={form.version} onChange={(e) => set({ version: e.target.value })} /></Field>
      <Field label="Harga bulanan (IDR)" hint={free ? 'Rp0 = aplikasi gratis, tampil "Available" dan langsung bisa diunduh.' : 'Paket tahunan = 2× harga bulanan.'}>
        <input className="input" type="number" min={0} value={form.price} onChange={(e) => set({ price: e.target.value })} />
      </Field>
      <Field label="Status">
        <select className="input" value={form.status} onChange={(e) => set({ status: e.target.value as Product['status'] })}>
          <option value="published">Terbit</option><option value="draft">Draft (tersembunyi)</option><option value="archived">Arsip</option>
        </select>
      </Field>
      <Field label="Akses produk" hint="Produk khusus organisasi tetap perlu ditetapkan pada organisasi di menu Organisasi.">
        <select className="input" value={form.storeVisible ? 'store' : 'organization'} onChange={(e) => set({ storeVisible: e.target.value === 'store' })}>
          <option value="store">Toko dan organisasi</option><option value="organization">Khusus organisasi</option>
        </select>
      </Field>
      <Field label="Urutan di toko" hint="Angka kecil tampil lebih dulu."><input className="input" type="number" min={0} value={form.sortOrder} onChange={(e) => set({ sortOrder: e.target.value })} /></Field>
      {!free && (
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" className="h-4 w-4 accent-[#005fb8]" checked={form.testModeEnabled} onChange={(e) => set({ testModeEnabled: e.target.checked })} />
          Tampilkan paket uji pembayaran (nominal minimum) untuk mengetes checkout
        </label>
      )}
      <div className="flex items-center gap-3 sm:col-span-2">
        <button type="submit" className="btn-primary">Simpan perubahan</button>
        <a href={`/products/${product.slug}`} target="_blank" rel="noreferrer" className="btn-ghost">Lihat di toko</a>
      </div>
      <div className="sm:col-span-2"><Notice text={message.text} tone={message.tone} /></div>
    </form>
  );
}

function CreateProduct({ onCreated, onCancel }: { onCreated: (id: string) => void; onCancel: () => void }) {
  const [form, setForm] = useState({ name: '', description: '', category: 'Desktop Software', platform: 'Windows', version: '1.0.0', price: '0' });
  const [error, setError] = useState('');
  async function create(event: FormEvent) {
    event.preventDefault();
    try {
      const body = await adminFetch<{ productId: string }>('/api/products', { method: 'POST', json: { ...form, price: Number(form.price || 0), status: 'draft', features: [], screenshots: [] } });
      onCreated(body.productId);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal membuat produk');
    }
  }
  return (
    <Panel title="Produk baru">
      <form onSubmit={(e) => void create(e)} className="grid gap-4 sm:grid-cols-2">
        <Field label="Nama"><input className="input" required minLength={2} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="DSTC Agitator: Rebuilt Version" /></Field>
        <Field label="Harga (IDR)" hint="0 untuk aplikasi gratis (label Available)."><input className="input" type="number" min={0} value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></Field>
        <div className="sm:col-span-2"><Field label="Deskripsi"><textarea className="input min-h-24" required minLength={10} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field></div>
        <Field label="Kategori"><select className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
        <Field label="Platform"><input className="input" value={form.platform} onChange={(e) => setForm({ ...form, platform: e.target.value })} /></Field>
        <Field label="Versi"><input className="input" value={form.version} onChange={(e) => setForm({ ...form, version: e.target.value })} /></Field>
        <div className="flex items-end gap-2"><button type="submit" className="btn-primary">Buat sebagai draft</button><button type="button" className="btn-ghost" onClick={onCancel}>Batal</button></div>
        {error && <div className="sm:col-span-2"><Notice text={error} tone="error" /></div>}
      </form>
    </Panel>
  );
}

export function ProductsSection() {
  const [products, setProducts] = useState<Product[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('info');
  const [creating, setCreating] = useState(false);
  const [showArchived, setShowArchived] = useState(false);

  const load = useCallback(async () => {
    const rows = await adminFetch<Product[]>('/api/products?all=1');
    setProducts(rows);
    setSelected((current) => current || rows[0]?.id || null);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const product = products.find((p) => p.id === selected);
  const visible = products.filter((p) => showArchived || p.status !== 'archived');

  return (
    <>
      <PageHeader title="Produk" description="Tampilan toko, harga, media, dan file aplikasi." actions={<button className="btn-primary" onClick={() => setCreating(true)}>Produk baru</button>} />
      {creating && <div className="mb-4"><CreateProduct onCancel={() => setCreating(false)} onCreated={(id) => { setCreating(false); setSelected(id); setTab('info'); void load(); }} /></div>}
      <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
        <Panel flush>
          <ul>
            {visible.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => { setSelected(p.id); setTab('info'); }}
                  className={`flex w-full items-center gap-3 border-l-[3px] px-4 py-3 text-left hover:bg-[#f9f9f9] ${p.id === selected ? 'border-l-[color:var(--accent)] bg-[#f0f6fc]' : 'border-l-transparent'}`}>
                  <AppIcon product={p} size={36} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{p.name}</span>
                    <span className="text-xs text-[color:var(--ink-2)]">{Number(p.price) <= 0 ? 'Available' : idr(p.price)}{p.download ? ' · ada installer' : ''}</span>
                  </span>
                  {p.status === 'draft' && <Badge tone="amber">Draft</Badge>}
                </button>
              </li>
            ))}
          </ul>
          <label className="flex items-center gap-2 border-t border-[color:var(--line)] px-4 py-2 text-xs text-[color:var(--ink-2)]">
            <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Tampilkan arsip
          </label>
        </Panel>

        {product && (
          <section className="card min-w-0">
            <div className="flex items-center gap-3 border-b border-[color:var(--line)] px-5 pt-4">
              <AppIcon product={product} size={40} />
              <div className="min-w-0 flex-1 pb-3">
                <div className="truncate text-base font-semibold">{product.name}</div>
                <div className="text-xs text-[color:var(--ink-2)]">/{product.slug}</div>
              </div>
            </div>
            <div className="flex gap-1 border-b border-[color:var(--line)] px-3">
              {TABS.map((t) => (
                <button key={t.id} type="button" onClick={() => setTab(t.id)} className={`relative px-3 py-2.5 text-[13px] ${tab === t.id ? 'font-semibold' : 'text-[color:var(--ink-2)] hover:text-[color:var(--ink)]'}`}>
                  {t.label}
                  {tab === t.id && <span className="absolute inset-x-3 bottom-0 h-[3px] rounded-full bg-[color:var(--accent)]" />}
                </button>
              ))}
            </div>
            <div className="p-5">
              {tab === 'info' && <InfoEditor key={product.id} product={product} onSaved={() => void load()} />}
              {tab === 'media' && <ProductMediaEditor product={product} onChanged={() => void load()} />}
              {tab === 'file' && <AppFileEditor key={product.id} productId={product.id} />}
            </div>
          </section>
        )}
      </div>
    </>
  );
}
