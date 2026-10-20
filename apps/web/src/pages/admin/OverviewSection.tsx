import { useEffect, useState } from 'react';
import { PageHeader, Panel, Stat, Table, adminFetch, dateTime, idr, localWa, statusBadge } from './shared';

type Overview = {
  totalCustomers: number; totalOrders: number; paidOrders: number; pendingPayments: number; revenue: number;
  activeLicenses: number; lmAccounts: number; rhProjects: number; appDownloads: number;
  recentOrders: { id: string; dx3Code: string; status: string; title: string; total: number; waNumber: string; createdAt: string; grantedBy: string | null; productName: string }[];
};
type System = { database: string; storage: string; realtime: string; pakasir: boolean };
type Status = { state: string; components: { id: string; name: string; state: string; detail: string }[] };

const DOT: Record<string, string> = { operational: 'bg-[#0f7b0f]', degraded: 'bg-[#c19c00]', down: 'bg-[#c42b1c]', unconfigured: 'bg-[#8a8a8a]' };

export function OverviewSection({ go }: { go: (section: string) => void }) {
  const [data, setData] = useState<Overview | null>(null);
  const [system, setSystem] = useState<System | null>(null);
  const [status, setStatus] = useState<Status | null>(null);

  useEffect(() => {
    void adminFetch<Overview>('/api/admin/overview').then(setData).catch(() => undefined);
    void adminFetch<System>('/api/admin/system').then(setSystem).catch(() => undefined);
    void fetch('/api/status').then((r) => r.json()).then(setStatus).catch(() => undefined);
  }, []);

  return (
    <>
      <PageHeader title="Ringkasan" description="Penjualan, lisensi, dan kesehatan layanan." actions={<button className="btn-primary" onClick={() => go('assign')}>Assign produk</button>} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Pendapatan" value={data ? idr(data.revenue) : '…'} note={data ? `${data.paidOrders} pesanan lunas` : undefined} />
        <Stat label="Menunggu pembayaran" value={data?.pendingPayments ?? '…'} note="Termasuk bukti yang perlu dicek" />
        <Stat label="Pelanggan" value={data?.totalCustomers ?? '…'} />
        <Stat label="Unduhan aplikasi" value={data?.appDownloads ?? '…'} />
        <Stat label="Lisensi aktif" value={data?.activeLicenses ?? '…'} note="DonasiX3 dan produk berlisensi" />
        <Stat label="Akun License Manager" value={data?.lmAccounts ?? '…'} />
        <Stat label="Project ReleaseHub" value={data?.rhProjects ?? '…'} />
        <Stat label="Total pesanan" value={data?.totalOrders ?? '…'} />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[1fr_340px]">
        <Panel title="Pesanan terbaru" actions={<button className="btn-ghost" onClick={() => go('orders')}>Semua pesanan</button>} flush>
          <Table head={['Kode', 'Produk', 'Pelanggan', 'Total', 'Status', 'Waktu']} empty={data && !data.recentOrders.length ? 'Belum ada pesanan' : false}>
            {(data?.recentOrders || []).map((o) => (
              <tr key={o.id}>
                <td><a href={`/orders/${o.id}`} className="link font-mono text-xs">{o.dx3Code}</a></td>
                <td>{o.productName}</td>
                <td><div>{o.title}</div><div className="text-xs text-[color:var(--ink-2)]">{localWa(o.waNumber)}</div></td>
                <td className="tabular-nums">{o.grantedBy ? 'Assign admin' : idr(o.total)}</td>
                <td>{statusBadge(o.status)}</td>
                <td className="whitespace-nowrap text-[color:var(--ink-2)]">{dateTime(o.createdAt)}</td>
              </tr>
            ))}
          </Table>
        </Panel>

        <div className="space-y-4">
          <Panel title="Status layanan" actions={<a href="/status" className="btn-ghost">Buka</a>} flush>
            <ul className="text-[13px]">
              {(status?.components || []).map((c) => (
                <li key={c.id} className="flex items-center gap-2.5 border-t border-[color:var(--line)] px-5 py-2 first:border-t-0">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${DOT[c.state] || DOT.unconfigured}`} />
                  <span className="flex-1">{c.name}</span>
                  <span className="truncate text-xs text-[color:var(--ink-2)]">{c.detail}</span>
                </li>
              ))}
              {!status && <li className="px-5 py-3 text-[color:var(--ink-2)]">Memuat…</li>}
            </ul>
          </Panel>
          {system && (
            <Panel title="Infrastruktur">
              <dl className="grid grid-cols-2 gap-y-2 text-[13px]">
                <dt className="text-[color:var(--ink-2)]">Database</dt><dd>{system.database}</dd>
                <dt className="text-[color:var(--ink-2)]">Storage</dt><dd>{system.storage}</dd>
                <dt className="text-[color:var(--ink-2)]">Realtime</dt><dd>{system.realtime}</dd>
                <dt className="text-[color:var(--ink-2)]">Pakasir</dt><dd>{system.pakasir ? 'aktif' : 'belum dikonfigurasi'}</dd>
              </dl>
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}
