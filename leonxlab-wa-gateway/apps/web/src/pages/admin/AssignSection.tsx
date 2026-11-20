import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AppIcon } from '../../components/site';
import { Field, Notice, PageHeader, Panel, adminFetch, localWa, shortDate } from './shared';

type Product = { id: string; slug: string; name: string; price: number; icon: string | null; status: string };
type Customer = { id: string; name: string; phone: string | null };
type Issued = { kind: string; productName: string; identifier: string; orderId?: string; expiresAt?: string | null };

const DURATIONS = [
  { days: 30, label: '30 hari' },
  { days: 90, label: '3 bulan' },
  { days: 180, label: '6 bulan' },
  { days: 365, label: '1 tahun' },
  { days: 3650, label: '10 tahun' },
];

/** Admin: give any product to any user (including yourself), several units at once. */
export function AssignSection({ adminPhone }: { adminPhone: string }) {
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [form, setForm] = useState({ phone: '', name: '', productId: '', quantity: 1, days: 30, title: '', organizer: '', notify: false });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState({ text: '', tone: 'info' as 'info' | 'error' | 'success' });
  const [issued, setIssued] = useState<Issued[]>([]);

  useEffect(() => {
    void adminFetch<Product[]>('/api/products').then((rows) => {
      const visible = rows.filter((p) => p.status !== 'archived');
      setProducts(visible);
      setForm((f) => ({ ...f, productId: f.productId || visible[0]?.id || '' }));
    });
    void adminFetch<Customer[]>('/api/customers').then(setCustomers).catch(() => undefined);
  }, []);

  const product = products.find((p) => p.id === form.productId);
  const isApp = product ? Number(product.price) <= 0 : false;
  const slug = product?.slug || '';
  const unit = slug === 'releasehub' ? 'project' : slug === 'license-manager' ? 'periode' : 'lisensi';
  const titleLabel = slug === 'releasehub' ? 'Nama project' : slug === 'donasix3' ? 'Nama acara' : slug === 'license-manager' ? 'Nama aplikasi / bisnis' : 'Catatan';
  const titlePlaceholder = slug === 'releasehub' ? 'Project → Project 1, Project 2, …' : slug === 'donasix3' ? 'Makan Malam Jamuan Penggalangan Dana' : '';

  const knownByPhone = useMemo(() => new Map(customers.filter((c) => c.phone).map((c) => [c.phone as string, c.name])), [customers]);

  function setPhone(phone: string) {
    const digits = phone.replace(/\D/g, '');
    const wa = digits.startsWith('0') ? `62${digits.slice(1)}` : digits;
    setForm((f) => ({ ...f, phone, name: f.name || knownByPhone.get(wa) || '' }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage({ text: '', tone: 'info' });
    try {
      const result = await adminFetch<{ issued: Issued[] }>('/api/admin/grants', { method: 'POST', json: {
        phone: form.phone, name: form.name || undefined, productId: form.productId, quantity: isApp ? 1 : form.quantity, days: form.days,
        title: form.title || undefined, organizer: form.organizer || undefined, notify: form.notify,
      } });
      setIssued(result.issued);
      setMessage({ text: `${product?.name} diberikan ke ${form.name || localWa(form.phone)}.`, tone: 'success' });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Gagal', tone: 'error' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader title="Assign produk" description="Berikan aplikasi, lisensi, langganan, atau project ke pengguna mana pun, termasuk Anda sendiri, tanpa pembayaran." />
      <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
        <Panel title="Detail">
          <form onSubmit={(e) => void submit(e)} className="grid gap-4 sm:grid-cols-2">
            <Field label="Nomor WhatsApp pengguna" hint="Pengguna masuk ke leonxlab.app dengan nomor ini.">
              <div className="flex gap-2">
                <input className="input" list="known-customers" value={form.phone} onChange={(e) => setPhone(e.target.value)} placeholder="0812xxxxxxxx" required />
                <button type="button" className="btn-outline shrink-0" onClick={() => setForm((f) => ({ ...f, phone: localWa(adminPhone), name: f.name || 'Admin' }))}>Saya</button>
              </div>
              <datalist id="known-customers">{customers.filter((c) => c.phone).map((c) => <option key={c.id} value={localWa(c.phone)}>{c.name}</option>)}</datalist>
            </Field>
            <Field label="Nama pengguna"><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Opsional" /></Field>

            <div className="sm:col-span-2">
              <span className="label">Produk</span>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {products.map((p) => (
                  <label key={p.id} className={`flex cursor-pointer items-center gap-3 rounded border px-3 py-2.5 ${form.productId === p.id ? 'border-[color:var(--accent)] bg-[#f0f6fc]' : 'border-[color:var(--line-strong)] hover:bg-[#f9f9f9]'}`}>
                    <input type="radio" name="product" className="sr-only" checked={form.productId === p.id} onChange={() => setForm({ ...form, productId: p.id, quantity: 1 })} />
                    <AppIcon product={p} size={32} />
                    <span className="min-w-0"><span className="block truncate text-sm font-semibold">{p.name}</span><span className="text-xs text-[color:var(--ink-2)]">{Number(p.price) <= 0 ? 'Aplikasi · Available' : `Rp${Number(p.price).toLocaleString('id-ID')}`}</span></span>
                  </label>
                ))}
              </div>
            </div>

            {!isApp && (
              <>
                <Field label={`Jumlah ${unit}`} hint={slug === 'license-manager' ? 'Satu akun per nomor; jumlah > 1 menambah masa aktif.' : slug === 'releasehub' ? 'Setiap unit menjadi project terpisah.' : 'Setiap unit menjadi kode lisensi terpisah.'}>
                  <input className="input" type="number" min={1} max={20} value={form.quantity} onChange={(e) => setForm({ ...form, quantity: Math.max(1, Math.min(20, Number(e.target.value) || 1)) })} />
                </Field>
                <Field label="Masa aktif">
                  <select className="input" value={form.days} onChange={(e) => setForm({ ...form, days: Number(e.target.value) })}>
                    {DURATIONS.map((d) => <option key={d.days} value={d.days}>{d.label}</option>)}
                  </select>
                </Field>
              </>
            )}
            <Field label={titleLabel} hint={!isApp && form.quantity > 1 ? 'Nomor urut ditambahkan otomatis.' : undefined}>
              <input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder={titlePlaceholder} />
            </Field>
            {slug === 'donasix3' && <Field label="Penyelenggara"><input className="input" value={form.organizer} onChange={(e) => setForm({ ...form, organizer: e.target.value })} placeholder="Panitia / gereja / organisasi" /></Field>}

            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input type="checkbox" className="h-4 w-4 accent-[#005fb8]" checked={form.notify} onChange={(e) => setForm({ ...form, notify: e.target.checked })} />
              Kirim detail ke WhatsApp pengguna
            </label>
            <div className="flex items-center gap-3 sm:col-span-2">
              <button type="submit" className="btn-primary btn-lg" disabled={busy || !form.productId || form.phone.replace(/\D/g, '').length < 9}>
                {busy ? 'Memproses…' : isApp ? 'Beri akses' : `Assign ${form.quantity} ${unit}`}
              </button>
            </div>
            <div className="sm:col-span-2"><Notice text={message.text} tone={message.tone} /></div>
          </form>
        </Panel>

        <Panel title="Hasil" flush>
          {issued.length === 0
            ? <p className="px-5 py-6 text-[13px] text-[color:var(--ink-2)]">Kode, Account ID, atau Project ID yang dibuat tampil di sini. Pengguna juga melihatnya di halaman Akun.</p>
            : (
              <ul>
                {issued.map((item) => (
                  <li key={item.identifier + (item.orderId || '')} className="border-t border-[color:var(--line)] px-5 py-3 first:border-t-0">
                    <div className="text-[13px] text-[color:var(--ink-2)]">{item.productName}{item.expiresAt ? ` · s.d. ${shortDate(item.expiresAt)}` : ''}</div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-sm font-semibold">{item.identifier}</span>
                      {item.orderId && <a href={`/orders/${item.orderId}`} target="_blank" rel="noreferrer" className="link text-[13px]">Detail & API key</a>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
        </Panel>
      </div>
    </>
  );
}
