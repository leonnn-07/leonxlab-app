import { useCallback, useEffect, useMemo, useState } from 'react';
import { Notice, PageHeader, Panel, Table, adminFetch, dateTime, idr, localWa, statusBadge } from './shared';

type Order = {
  id: string; dx3Code: string; status: string; title: string; organizer: string; total: number; waNumber: string; createdAt: string;
  productName: string; licenseCode: string | null; paymentProvider: string | null; proofUrl: string | null; grantedBy: string | null;
};

const FILTERS = [
  { id: 'all', label: 'Semua' },
  { id: 'action', label: 'Perlu tindakan' },
  { id: 'PAID', label: 'Lunas' },
  { id: 'grant', label: 'Assign admin' },
  { id: 'closed', label: 'Batal / kedaluwarsa' },
] as const;

export function OrdersSection() {
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('all');
  const [query, setQuery] = useState('');
  const [message, setMessage] = useState({ text: '', tone: 'info' as 'info' | 'error' | 'success' });

  const load = useCallback(() => adminFetch<Order[]>('/api/orders').then(setOrders).catch((e) => setMessage({ text: e.message, tone: 'error' })), []);
  useEffect(() => { void load(); }, [load]);

  const shown = useMemo(() => (orders || []).filter((o) => {
    if (filter === 'action' && !['WAITING_PAYMENT', 'PAYMENT_SUBMITTED'].includes(o.status)) return false;
    if (filter === 'PAID' && (o.status !== 'PAID' || o.grantedBy)) return false;
    if (filter === 'grant' && !o.grantedBy) return false;
    if (filter === 'closed' && !['CANCELLED', 'EXPIRED', 'REFUNDED'].includes(o.status)) return false;
    const q = query.trim().toLowerCase();
    return !q || `${o.dx3Code} ${o.title} ${o.organizer} ${o.waNumber} ${o.productName} ${o.licenseCode || ''}`.toLowerCase().includes(q);
  }), [orders, filter, query]);

  async function act(order: Order, action: 'approve' | 'cancel') {
    if (action === 'cancel' && !window.confirm(`Batalkan pesanan ${order.dx3Code}?`)) return;
    if (action === 'approve' && !window.confirm(`Tandai ${order.dx3Code} lunas dan terbitkan lisensinya?`)) return;
    try {
      if (action === 'approve') {
        const result = await adminFetch<{ compactCode: string }>(`/api/orders/${order.id}/approve`, { method: 'POST' });
        setMessage({ text: `Lunas. Kode: ${result.compactCode}`, tone: 'success' });
      } else {
        await adminFetch(`/api/orders/${order.id}/status`, { method: 'POST', json: { status: 'CANCELLED' } });
        setMessage({ text: 'Pesanan dibatalkan.', tone: 'info' });
      }
      await load();
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Gagal', tone: 'error' });
    }
  }

  return (
    <>
      <PageHeader title="Pesanan" description="Semua pembelian dan assign dari admin." actions={<button className="btn-outline" onClick={() => void load()}>Muat ulang</button>} />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => (
          <button key={f.id} onClick={() => setFilter(f.id)} className={`rounded-full border px-3 py-1 text-[13px] ${filter === f.id ? 'border-[color:var(--accent)] bg-[color:var(--accent)] text-white' : 'border-[color:var(--line-strong)] bg-white hover:bg-[#f9f9f9]'}`}>{f.label}</button>
        ))}
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cari kode, nama, nomor, lisensi" className="input ml-auto w-full max-w-xs" />
      </div>
      <div className="mb-3"><Notice text={message.text} tone={message.tone} /></div>
      <Panel flush>
        <Table head={['Kode', 'Produk', 'Pelanggan', 'Total', 'Status', 'Lisensi', 'Dibuat', '']} empty={orders && !shown.length ? 'Tidak ada pesanan' : false}>
          {shown.map((o) => (
            <tr key={o.id}>
              <td><a href={`/orders/${o.id}`} target="_blank" rel="noreferrer" className="link font-mono text-xs">{o.dx3Code}</a></td>
              <td>{o.productName}</td>
              <td><div>{o.title}</div><div className="text-xs text-[color:var(--ink-2)]">{o.organizer} · {localWa(o.waNumber)}</div></td>
              <td className="tabular-nums">{o.grantedBy ? <span className="text-[color:var(--ink-2)]">Assign</span> : idr(o.total)}<div className="text-xs text-[color:var(--ink-2)]">{o.paymentProvider || ''}</div></td>
              <td>{statusBadge(o.status)}</td>
              <td className="font-mono text-xs">{o.licenseCode || '—'}</td>
              <td className="whitespace-nowrap text-[color:var(--ink-2)]">{dateTime(o.createdAt)}</td>
              <td className="whitespace-nowrap text-right">
                {o.proofUrl && <a href={`/api/orders/${o.id}/proof`} target="_blank" rel="noreferrer" className="btn-ghost px-2">Bukti</a>}
                {['WAITING_PAYMENT', 'PAYMENT_SUBMITTED'].includes(o.status) && (
                  <>
                    <button className="btn-ghost px-2 text-[#0f7b0f]" onClick={() => void act(o, 'approve')}>Tandai lunas</button>
                    <button className="btn-ghost px-2 text-[#a4262c]" onClick={() => void act(o, 'cancel')}>Batalkan</button>
                  </>
                )}
              </td>
            </tr>
          ))}
        </Table>
      </Panel>
    </>
  );
}
