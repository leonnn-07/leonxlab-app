import { useCallback, useEffect, useState } from 'react';
import { SiteLayout } from '../components/site';

type State = 'operational' | 'degraded' | 'down' | 'unconfigured';
type Component = { id: string; name: string; description: string; state: State; latencyMs: number | null; detail: string };
type Report = { state: State; checkedAt: string; uptimeSeconds: number; components: Component[] };

const LABEL: Record<State, string> = { operational: 'Normal', degraded: 'Terganggu', down: 'Tidak berfungsi', unconfigured: 'Tidak aktif' };
const DOT: Record<State, string> = { operational: 'bg-[#0f7b0f]', degraded: 'bg-[#c19c00]', down: 'bg-[#c42b1c]', unconfigured: 'bg-[#8a8a8a]' };
const BANNER: Record<State, { text: string; cls: string }> = {
  operational: { text: 'Semua layanan berjalan normal', cls: 'border-l-[#0f7b0f]' },
  degraded: { text: 'Sebagian layanan terganggu', cls: 'border-l-[#c19c00]' },
  down: { text: 'Ada layanan yang tidak berfungsi', cls: 'border-l-[#c42b1c]' },
  unconfigured: { text: 'Status belum tersedia', cls: 'border-l-[#8a8a8a]' },
};
const REFRESH_SECONDS = 20;

function uptime(seconds: number) {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return d ? `${d} hari ${h} jam` : h ? `${h} jam ${m} menit` : `${m} menit`;
}

export function StatusPage() {
  const [report, setReport] = useState<Report | null>(null);
  const [failed, setFailed] = useState(false);
  const [countdown, setCountdown] = useState(REFRESH_SECONDS);

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/status', { cache: 'no-store' });
      if (!response.ok) throw new Error(String(response.status));
      setReport(await response.json());
      setFailed(false);
    } catch {
      setFailed(true);
    }
    setCountdown(REFRESH_SECONDS);
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const timer = window.setInterval(() => {
      setCountdown((value) => {
        if (value > 1) return value - 1;
        if (document.visibilityState === 'visible') void load();
        return REFRESH_SECONDS;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [load]);

  // If the API itself is unreachable the page still renders (it is served statically).
  const overall: State = failed ? 'down' : report?.state || 'unconfigured';
  const banner = failed ? { text: 'API tidak dapat dihubungi', cls: BANNER.down.cls } : BANNER[overall];

  return (
    <SiteLayout>
      <div className="container-page max-w-3xl py-8">
        <h1 className="text-2xl font-semibold">Status layanan</h1>
        <p className="mt-1 text-[13px] text-[color:var(--ink-2)]">Pemeriksaan langsung terhadap setiap layanan LeonXLab. Diperbarui otomatis.</p>

        <section className={`card mt-6 border-l-4 p-5 ${report || failed ? banner.cls : ''}`}>
          {report || failed ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-lg font-semibold">{banner.text}</div>
              <div className="text-[13px] text-[color:var(--ink-2)]">
                {report && <>Diperiksa {new Date(report.checkedAt).toLocaleTimeString('id-ID')} · </>}pembaruan dalam {countdown} dtk
              </div>
            </div>
          ) : <div className="h-7 animate-pulse rounded bg-[#ebebeb]" />}
        </section>

        <section className="card mt-4 overflow-hidden">
          {(report?.components || []).map((c) => (
            <div key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-[color:var(--line)] px-5 py-4 first:border-t-0">
              <div className="min-w-0 flex-1">
                <div className="font-semibold">{c.name}</div>
                <div className="text-[13px] text-[color:var(--ink-2)]">{c.description}</div>
              </div>
              <div className="text-right">
                <div className="flex items-center justify-end gap-2 text-[13px] font-semibold">
                  <span className={`h-2.5 w-2.5 rounded-full ${DOT[c.state]}`} aria-hidden />
                  {LABEL[c.state]}
                </div>
                <div className="text-xs text-[color:var(--ink-2)]">{c.detail}{c.latencyMs !== null && c.latencyMs > 0 ? ` · ${c.latencyMs} ms` : ''}</div>
              </div>
            </div>
          ))}
          {!report && !failed && [0, 1, 2, 3].map((i) => <div key={i} className="m-5 h-8 animate-pulse rounded bg-[#ebebeb]" />)}
          {failed && !report && <p className="p-5 text-[13px]">Server API tidak merespons. Toko dan pembayaran mungkin tidak dapat digunakan untuk sementara.</p>}
        </section>

        {report && <p className="mt-4 text-xs text-[color:var(--ink-2)]">Server berjalan selama {uptime(report.uptimeSeconds)}. Data JSON: <a href="/api/status" className="link">/api/status</a></p>}
      </div>
    </SiteLayout>
  );
}
