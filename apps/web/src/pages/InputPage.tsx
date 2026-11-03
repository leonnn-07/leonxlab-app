import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type FormEvent, type KeyboardEvent } from 'react';
import { GripVertical, LogOut, Pencil, Search, Trash2, Wifi, WifiOff } from 'lucide-react';
import {
  aadFor, decryptRecord, encryptRecord, FirebaseSession, newId, normalizeKey, parseAmount, unwrapDataKey,
  type DonationPlain, type FirebaseConfig, type RemoteDonation,
} from '../input/realtime';

/**
 * DonasiX3 Input App (leonxlab.app/input): fast donation entry for operators on any PC/laptop.
 * Choose a registered Output → PIN → type Wilayah / Nama / Nominal → Enter.
 */

type Directory = { appId: string; title: string | null; organizer: string | null; year: number | null; online: boolean };
type Row = { id: string; name: string; amount: number; region: string; regionId: string | null; createdAt: string; ts: number; so: number; by: string };
type Region = { id: string; name: string };
type Session = { appId: string; title: string; organizer: string; firebase: FirebaseSession; key: CryptoKey };

const rupiah = (n: number) => `Rp${n.toLocaleString('id-ID')}`;

function Login({ onReady }: { onReady: (session: Session) => void }) {
  const [apps, setApps] = useState<Directory[]>([]);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Directory | null>(null);
  const [manualId, setManualId] = useState('');
  const [pin, setPin] = useState('');
  const [operator, setOperator] = useState(() => localStorage.getItem('dx3_operator') || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      fetch(`/api/dx3/apps?q=${encodeURIComponent(query)}`).then((r) => r.json()).then((rows) => setApps(Array.isArray(rows) ? rows : [])).catch(() => setApps([]));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  async function open(event: FormEvent) {
    event.preventDefault();
    const appId = (selected?.appId || manualId).trim().toUpperCase();
    if (!/^DX3-[0-9A-Z]{8}$/.test(appId) || !/^\d{6}$/.test(pin)) return setError('Masukkan App ID dan PIN 6 digit');
    setBusy(true);
    setError('');
    try {
      const response = await fetch(`/api/dx3/apps/${appId}/input-session`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin, operator }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'PIN salah');
      const firebase = new FirebaseSession(body.realtime as FirebaseConfig);
      await firebase.signIn(body.token);
      const wrapped = await firebase.request<any>('GET', `dx3/${appId}/keys`);
      if (!wrapped) throw new Error('Output App belum menyiapkan kunci data. Pastikan DonasiX3 di Output sedang online.');
      const key = await unwrapDataKey(wrapped, pin, appId);
      localStorage.setItem('dx3_operator', operator);
      onReady({ appId, title: body.app.title || appId, organizer: body.app.organizer || '', firebase, key });
    } catch (loginError) {
      setError(loginError instanceof Error ? loginError.message : 'Gagal masuk');
    } finally {
      setBusy(false);
      setPin('');
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10 text-slate-900">
      <div className="mx-auto grid max-w-5xl gap-6 md:grid-cols-[1fr_380px]">
        <section>
          <p className="text-xs uppercase tracking-[0.25em] text-blue-700">DonasiX3 · Input App</p>
          <h1 className="mt-2 text-3xl font-bold">Pilih Output (acara)</h1>
          <div className="mt-5 flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3">
            <Search className="h-4 w-4 text-slate-500" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cari nama acara, penyelenggara, atau App ID" className="w-full bg-transparent py-3 outline-none" />
          </div>
          <div className="mt-4 space-y-3">
            {apps.length === 0 && <p className="rounded-xl border border-slate-200 bg-white p-5 text-slate-500">Tidak ada Output yang aktif. Masukkan App ID secara manual di kanan.</p>}
            {apps.map((app) => (
              <button key={app.appId} onClick={() => { setSelected(app); setManualId(''); }}
                className={`flex w-full items-center justify-between gap-4 rounded-xl border p-4 text-left transition ${selected?.appId === app.appId ? 'border-blue-500 bg-blue-50' : 'border-slate-200 bg-white hover:border-slate-400'}`}>
                <div>
                  <div className="font-semibold">{app.title || app.appId}</div>
                  <div className="text-sm text-slate-500">{[app.organizer, app.year].filter(Boolean).join(' · ')}</div>
                  <div className="mt-1 font-mono text-xs text-slate-500">{app.appId}</div>
                </div>
                <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${app.online ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>{app.online ? '● Online' : '○ Offline'}</span>
              </button>
            ))}
          </div>
        </section>
        <form onSubmit={(e) => void open(e)} className="h-fit space-y-4 rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="text-lg font-bold">Masuk</h2>
          <label className="block text-sm text-slate-500">App ID
            <input value={selected?.appId || manualId} onChange={(e) => { setSelected(null); setManualId(e.target.value.toUpperCase()); }} placeholder="DX3-XXXXXXXX"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2.5 font-mono text-slate-900 outline-none focus:border-blue-500" />
          </label>
          <label className="block text-sm text-slate-500">PIN (dari layar DonasiX3 Output)
            <input value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" type="password" autoComplete="off" placeholder="••••••"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2.5 font-mono text-xl tracking-[0.4em] text-slate-900 outline-none focus:border-blue-500" />
          </label>
          <label className="block text-sm text-slate-500">Nama operator (opsional)
            <input value={operator} maxLength={30} onChange={(e) => setOperator(e.target.value)} placeholder="Meja 1"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2.5 text-slate-900 outline-none focus:border-blue-500" />
          </label>
          {error && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <button disabled={busy} className="w-full rounded-lg bg-blue-600 py-3 font-bold text-white hover:bg-blue-700 disabled:opacity-50">{busy ? 'Memverifikasi…' : 'Buka Input'}</button>
          <p className="text-xs text-slate-500">Data donasi dienkripsi di perangkat ini sebelum dikirim. 5× PIN salah = dikunci 15 menit.</p>
        </form>
      </div>
    </main>
  );
}

function Workspace({ session, onLogout }: { session: Session; onLogout: () => void }) {
  const [rows, setRows] = useState<Map<string, Row>>(new Map());
  const [regions, setRegions] = useState<Map<string, Region>>(new Map());
  const [online, setOnline] = useState(true);
  const [region, setRegion] = useState('');
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [highlight, setHighlight] = useState(0);
  const [showSuggest, setShowSuggest] = useState(false);
  const [editing, setEditing] = useState<{ id: string; name: string; amount: string; region: string } | null>(null);
  const [error, setError] = useState('');
  const [dragId, setDragId] = useState<string | null>(null);
  const regionRef = useRef<HTMLInputElement>(null);
  const raw = useRef(new Map<string, RemoteDonation>());
  const operator = localStorage.getItem('dx3_operator') || 'input';
  const base = `dx3/${session.appId}`;

  const applyDonation = useCallback(async (id: string, record: RemoteDonation | null) => {
    if (!record || record.del) {
      raw.current.delete(id);
      setRows((current) => { const next = new Map(current); next.delete(id); return next; });
      return;
    }
    raw.current.set(id, record);
    try {
      const plain = await decryptRecord<DonationPlain>(session.key, aadFor(session.appId, 'donations', id), record);
      setRows((current) => new Map(current).set(id, { id, name: plain.n, amount: plain.a, region: plain.r, regionId: plain.ri, createdAt: plain.t, ts: record.ts, so: record.so ?? record.ts, by: record.by || '' }));
    } catch {
      // unreadable (different key) — ignore
    }
  }, [session]);

  const applyRegion = useCallback(async (id: string, record: any) => {
    if (!record || record.del) {
      setRegions((current) => { const next = new Map(current); next.delete(id); return next; });
      return;
    }
    try {
      const plain = await decryptRecord<{ n: string }>(session.key, aadFor(session.appId, 'regions', id), record);
      setRegions((current) => new Map(current).set(id, { id, name: plain.n }));
    } catch {
      // ignore
    }
  }, [session]);

  useEffect(() => {
    const handle = (apply: (id: string, record: any) => Promise<void>) => (event: 'put' | 'patch', path: string, data: any) => {
      const parts = path.split('/').filter(Boolean);
      if (parts.length === 0) {
        for (const [id, record] of Object.entries(data || {})) void apply(id, record);
      } else if (parts.length === 1) {
        void apply(parts[0], event === 'patch' ? { ...(raw.current.get(parts[0]) || {}), ...data } : data);
      } else {
        void apply(parts[0], { ...(raw.current.get(parts[0]) || {}), [parts[1]]: data });
      }
    };
    const stopDonations = session.firebase.stream(`${base}/donations`, handle(applyDonation), setOnline);
    const stopRegions = session.firebase.stream(`${base}/regions`, handle(applyRegion), () => undefined);
    return () => { stopDonations(); stopRegions(); };
  }, [session, base, applyDonation, applyRegion]);

  const sorted = useMemo(() => [...rows.values()].sort((a, b) => b.so - a.so), [rows]);
  const total = useMemo(() => sorted.reduce((sum, row) => sum + row.amount, 0), [sorted]);
  const regionList = useMemo(() => [...regions.values()].sort((a, b) => a.name.localeCompare(b.name)), [regions]);
  const suggestions = useMemo(() => {
    const q = normalizeKey(region);
    return q ? regionList.filter((r) => r.name.includes(q)).slice(0, 8) : regionList.slice(0, 8);
  }, [region, regionList]);
  const parsed = parseAmount(amount);

  async function resolveRegion(input: string) {
    const normalized = normalizeKey(input);
    if (!normalized) return { id: null, name: '' };
    const existing = regionList.find((r) => normalizeKey(r.name) === normalized);
    if (existing) return { id: existing.id, name: existing.name };
    const id = newId('r');
    await session.firebase.request('PUT', `${base}/regions/${id}`, { ...(await encryptRecord(session.key, aadFor(session.appId, 'regions', id), { n: normalized })), so: Date.now() });
    return { id, name: normalized };
  }

  async function writeDonation(id: string, plain: DonationPlain, extra: { ts: number; so: number }) {
    const envelope = await encryptRecord(session.key, aadFor(session.appId, 'donations', id), plain);
    await session.firebase.request('PUT', `${base}/donations/${id}`, { ...envelope, ...extra, by: `input:${operator}`.slice(0, 40) });
  }

  async function submit(event?: FormEvent) {
    event?.preventDefault();
    if (!name.trim() || !parsed) return;
    setError('');
    try {
      const resolved = await resolveRegion(region);
      const now = Date.now();
      await writeDonation(newId(), { n: name.trim().slice(0, 120), a: parsed, r: resolved.name, ri: resolved.id, t: new Date(now).toISOString() }, { ts: now, so: now });
      setName('');
      setAmount('');
      setRegion('');
      regionRef.current?.focus();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Gagal menyimpan');
    }
  }

  async function saveEdit() {
    if (!editing) return;
    const value = parseAmount(editing.amount);
    const current = rows.get(editing.id);
    if (!value || !current) return;
    const resolved = await resolveRegion(editing.region);
    await writeDonation(editing.id, { n: editing.name.trim(), a: value, r: resolved.name, ri: resolved.id, t: current.createdAt }, { ts: current.ts, so: current.so }).catch((e) => setError(e.message));
    setEditing(null);
  }

  async function remove(row: Row) {
    if (!window.confirm(`Hapus donasi ${row.name} ${rupiah(row.amount)}?`)) return;
    await session.firebase.request('PATCH', `${base}/donations/${row.id}`, { del: true }).catch((e) => setError(e.message));
  }

  async function drop(event: DragEvent, targetId: string) {
    event.preventDefault();
    if (!dragId || dragId === targetId) return;
    const list = sorted.filter((r) => r.id !== dragId);
    const index = list.findIndex((r) => r.id === targetId);
    const above = list[index - 1];
    const below = list[index];
    // Higher sortOrder = higher in the list; place the dragged row just above the target.
    const so = above ? (above.so + below.so) / 2 : below.so + 1000;
    setDragId(null);
    await session.firebase.request('PATCH', `${base}/donations/${dragId}`, { so }).catch((e) => setError(e.message));
  }

  function regionKeys(event: KeyboardEvent<HTMLInputElement>) {
    if (!showSuggest || !suggestions.length) return;
    if (event.key === 'ArrowDown') { event.preventDefault(); setHighlight((h) => (h + 1) % suggestions.length); }
    if (event.key === 'ArrowUp') { event.preventDefault(); setHighlight((h) => (h - 1 + suggestions.length) % suggestions.length); }
    if (event.key === 'Enter' && region.trim()) {
      event.preventDefault();
      setRegion(suggestions[highlight]?.name || region);
      setShowSuggest(false);
      (event.currentTarget.form?.elements.namedItem('name') as HTMLInputElement | null)?.focus();
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="flex items-center gap-4 border-b border-slate-200 bg-white px-6 py-3">
        <div className="min-w-0">
          <div className="truncate font-bold">{session.title}</div>
          <div className="text-xs text-slate-500">{session.organizer} · <span className="font-mono">{session.appId}</span> · operator {operator}</div>
        </div>
        <span className="flex-1" />
        <span className={`flex items-center gap-2 text-sm ${online ? 'text-emerald-700' : 'text-amber-700'}`}>{online ? <Wifi className="h-4 w-4" /> : <WifiOff className="h-4 w-4" />}{online ? 'Tersambung' : 'Menyambung ulang…'}</span>
        <div className="text-right"><div className="text-xs text-slate-500">{sorted.length} donasi</div><div className="font-bold text-emerald-700">{rupiah(total)}</div></div>
        <button onClick={onLogout} className="flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm hover:border-slate-400"><LogOut className="h-4 w-4" />Keluar</button>
      </header>

      <form onSubmit={(e) => void submit(e)} className="grid gap-3 border-b border-slate-200 bg-white px-6 py-4 md:grid-cols-[1fr_1.4fr_1fr_auto]">
        <div className="relative">
          <label className="text-xs text-slate-500">Wilayah</label>
          <input ref={regionRef} autoFocus value={region} onChange={(e) => { setRegion(e.target.value); setHighlight(0); setShowSuggest(true); }}
            onFocus={() => setShowSuggest(true)} onBlur={() => window.setTimeout(() => setShowSuggest(false), 150)} onKeyDown={regionKeys}
            placeholder="ketik: get…" className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-3 text-lg uppercase outline-none focus:border-blue-500" />
          {showSuggest && suggestions.length > 0 && (
            <div className="absolute z-10 mt-1 w-full overflow-hidden rounded-lg border border-slate-300 bg-white shadow-xl">
              {suggestions.map((s, i) => (
                <button type="button" key={s.id} onMouseDown={() => { setRegion(s.name); setShowSuggest(false); }}
                  className={`block w-full px-3 py-2 text-left ${i === highlight ? 'bg-blue-50 text-blue-700' : 'hover:bg-slate-100'}`}>{s.name}</button>
              ))}
            </div>
          )}
        </div>
        <div>
          <label className="text-xs text-slate-500">Nama</label>
          <input name="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Budi" maxLength={120}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-3 text-lg outline-none focus:border-blue-500" />
        </div>
        <div>
          <label className="text-xs text-slate-500">Nominal {parsed ? <span className="text-emerald-700">· {rupiah(parsed)}</span> : null}</label>
          <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="500000 / 500rb"
            className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-3 text-lg outline-none focus:border-blue-500" />
        </div>
        <button disabled={!name.trim() || !parsed} className="self-end rounded-lg bg-blue-600 px-6 py-3 text-lg font-bold text-white hover:bg-blue-700 disabled:opacity-40">Enter ↵</button>
      </form>
      {error && <p className="mx-6 mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <div className="px-6 py-4">
        <table className="w-full text-left text-sm">
          <thead className="text-xs uppercase tracking-wider text-slate-500">
            <tr><th className="w-8" /><th className="w-12 py-2">No</th><th>Wilayah</th><th>Nama</th><th className="text-right">Nominal</th><th className="w-24 text-right">Waktu</th><th className="w-24 text-right">Aksi</th></tr>
          </thead>
          <tbody>
            {sorted.map((row, index) => editing?.id === row.id ? (
              <tr key={row.id} className="border-t border-slate-200 bg-blue-50/50">
                <td /><td className="py-2 text-slate-500">{index + 1}</td>
                <td><input value={editing.region} onChange={(e) => setEditing({ ...editing, region: e.target.value })} className="w-full rounded border border-slate-300 bg-slate-50 px-2 py-1" /></td>
                <td><input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} className="w-full rounded border border-slate-300 bg-slate-50 px-2 py-1" /></td>
                <td><input value={editing.amount} onChange={(e) => setEditing({ ...editing, amount: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') void saveEdit(); }} className="w-full rounded border border-slate-300 bg-slate-50 px-2 py-1 text-right" /></td>
                <td /><td className="text-right"><button onClick={() => void saveEdit()} className="rounded bg-blue-600 px-2 py-1 font-semibold text-white">Simpan</button></td>
              </tr>
            ) : (
              <tr key={row.id} draggable onDragStart={() => setDragId(row.id)} onDragOver={(e) => e.preventDefault()} onDrop={(e) => void drop(e, row.id)}
                className={`border-t border-slate-200 ${dragId === row.id ? 'opacity-40' : ''} hover:bg-white`}>
                <td className="cursor-grab text-slate-400"><GripVertical className="h-4 w-4" /></td>
                <td className="py-2 text-slate-500">{index + 1}</td>
                <td className="text-slate-700">{row.region || '—'}</td>
                <td className="font-semibold">{row.name}</td>
                <td className="text-right font-semibold tabular-nums">{rupiah(row.amount)}</td>
                <td className="text-right text-slate-500">{new Date(row.createdAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}</td>
                <td className="text-right">
                  <button title="Edit" onClick={() => setEditing({ id: row.id, name: row.name, amount: String(row.amount), region: row.region })} className="p-1 text-slate-500 hover:text-blue-700"><Pencil className="h-4 w-4" /></button>
                  <button title="Hapus" onClick={() => void remove(row)} className="p-1 text-slate-500 hover:text-red-700"><Trash2 className="h-4 w-4" /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {sorted.length === 0 && <p className="py-10 text-center text-slate-500">Belum ada donasi. Data dari semua meja input muncul di sini secara realtime.</p>}
      </div>
    </main>
  );
}

export function InputPage() {
  const [session, setSession] = useState<Session | null>(null);
  return session ? <Workspace session={session} onLogout={() => setSession(null)} /> : <Login onReady={setSession} />;
}
