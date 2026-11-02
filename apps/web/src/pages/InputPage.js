import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GripVertical, LogOut, Pencil, Search, Trash2, Wifi, WifiOff } from 'lucide-react';
import { aadFor, decryptRecord, encryptRecord, FirebaseSession, newId, normalizeKey, parseAmount, unwrapDataKey, } from '../input/realtime';
const rupiah = (n) => `Rp${n.toLocaleString('id-ID')}`;
function Login({ onReady }) {
    const [apps, setApps] = useState([]);
    const [query, setQuery] = useState('');
    const [selected, setSelected] = useState(null);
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
    async function open(event) {
        event.preventDefault();
        const appId = (selected?.appId || manualId).trim().toUpperCase();
        if (!/^DX3-[0-9A-Z]{8}$/.test(appId) || !/^\d{6}$/.test(pin))
            return setError('Masukkan App ID dan PIN 6 digit');
        setBusy(true);
        setError('');
        try {
            const response = await fetch(`/api/dx3/apps/${appId}/input-session`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin, operator }) });
            const body = await response.json();
            if (!response.ok)
                throw new Error(body.error || 'PIN salah');
            const firebase = new FirebaseSession(body.realtime);
            await firebase.signIn(body.token);
            const wrapped = await firebase.request('GET', `dx3/${appId}/keys`);
            if (!wrapped)
                throw new Error('Output App belum menyiapkan kunci data. Pastikan DonasiX3 di Output sedang online.');
            const key = await unwrapDataKey(wrapped, pin, appId);
            localStorage.setItem('dx3_operator', operator);
            onReady({ appId, title: body.app.title || appId, organizer: body.app.organizer || '', firebase, key });
        }
        catch (loginError) {
            setError(loginError instanceof Error ? loginError.message : 'Gagal masuk');
        }
        finally {
            setBusy(false);
            setPin('');
        }
    }
    return (_jsx("main", { className: "min-h-screen bg-slate-50 px-4 py-10 text-slate-900", children: _jsxs("div", { className: "mx-auto grid max-w-5xl gap-6 md:grid-cols-[1fr_380px]", children: [_jsxs("section", { children: [_jsx("p", { className: "text-xs uppercase tracking-[0.25em] text-blue-700", children: "DonasiX3 \u00B7 Input App" }), _jsx("h1", { className: "mt-2 text-3xl font-bold", children: "Pilih Output (acara)" }), _jsxs("div", { className: "mt-5 flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3", children: [_jsx(Search, { className: "h-4 w-4 text-slate-500" }), _jsx("input", { value: query, onChange: (e) => setQuery(e.target.value), placeholder: "Cari nama acara, penyelenggara, atau App ID", className: "w-full bg-transparent py-3 outline-none" })] }), _jsxs("div", { className: "mt-4 space-y-3", children: [apps.length === 0 && _jsx("p", { className: "rounded-xl border border-slate-200 bg-white p-5 text-slate-500", children: "Tidak ada Output yang aktif. Masukkan App ID secara manual di kanan." }), apps.map((app) => (_jsxs("button", { onClick: () => { setSelected(app); setManualId(''); }, className: `flex w-full items-center justify-between gap-4 rounded-xl border p-4 text-left transition ${selected?.appId === app.appId ? 'border-blue-500 bg-blue-50' : 'border-slate-200 bg-white hover:border-slate-400'}`, children: [_jsxs("div", { children: [_jsx("div", { className: "font-semibold", children: app.title || app.appId }), _jsx("div", { className: "text-sm text-slate-500", children: [app.organizer, app.year].filter(Boolean).join(' · ') }), _jsx("div", { className: "mt-1 font-mono text-xs text-slate-500", children: app.appId })] }), _jsx("span", { className: `rounded-full px-2.5 py-1 text-xs font-semibold ${app.online ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`, children: app.online ? '● Online' : '○ Offline' })] }, app.appId)))] })] }), _jsxs("form", { onSubmit: (e) => void open(e), className: "h-fit space-y-4 rounded-2xl border border-slate-200 bg-white p-6", children: [_jsx("h2", { className: "text-lg font-bold", children: "Masuk" }), _jsxs("label", { className: "block text-sm text-slate-500", children: ["App ID", _jsx("input", { value: selected?.appId || manualId, onChange: (e) => { setSelected(null); setManualId(e.target.value.toUpperCase()); }, placeholder: "DX3-XXXXXXXX", className: "mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2.5 font-mono text-slate-900 outline-none focus:border-blue-500" })] }), _jsxs("label", { className: "block text-sm text-slate-500", children: ["PIN (dari layar DonasiX3 Output)", _jsx("input", { value: pin, onChange: (e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6)), inputMode: "numeric", type: "password", autoComplete: "off", placeholder: "\u2022\u2022\u2022\u2022\u2022\u2022", className: "mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2.5 font-mono text-xl tracking-[0.4em] text-slate-900 outline-none focus:border-blue-500" })] }), _jsxs("label", { className: "block text-sm text-slate-500", children: ["Nama operator (opsional)", _jsx("input", { value: operator, maxLength: 30, onChange: (e) => setOperator(e.target.value), placeholder: "Meja 1", className: "mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2.5 text-slate-900 outline-none focus:border-blue-500" })] }), error && _jsx("p", { className: "rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700", children: error }), _jsx("button", { disabled: busy, className: "w-full rounded-lg bg-blue-600 py-3 font-bold text-white hover:bg-blue-700 disabled:opacity-50", children: busy ? 'Memverifikasi…' : 'Buka Input' }), _jsx("p", { className: "text-xs text-slate-500", children: "Data donasi dienkripsi di perangkat ini sebelum dikirim. 5\u00D7 PIN salah = dikunci 15 menit." })] })] }) }));
}
function Workspace({ session, onLogout }) {
    const [rows, setRows] = useState(new Map());
    const [regions, setRegions] = useState(new Map());
    const [online, setOnline] = useState(true);
    const [region, setRegion] = useState('');
    const [name, setName] = useState('');
    const [amount, setAmount] = useState('');
    const [highlight, setHighlight] = useState(0);
    const [showSuggest, setShowSuggest] = useState(false);
    const [editing, setEditing] = useState(null);
    const [error, setError] = useState('');
    const [dragId, setDragId] = useState(null);
    const regionRef = useRef(null);
    const raw = useRef(new Map());
    const operator = localStorage.getItem('dx3_operator') || 'input';
    const base = `dx3/${session.appId}`;
    const applyDonation = useCallback(async (id, record) => {
        if (!record || record.del) {
            raw.current.delete(id);
            setRows((current) => { const next = new Map(current); next.delete(id); return next; });
            return;
        }
        raw.current.set(id, record);
        try {
            const plain = await decryptRecord(session.key, aadFor(session.appId, 'donations', id), record);
            setRows((current) => new Map(current).set(id, { id, name: plain.n, amount: plain.a, region: plain.r, regionId: plain.ri, createdAt: plain.t, ts: record.ts, so: record.so ?? record.ts, by: record.by || '' }));
        }
        catch {
            // unreadable (different key) — ignore
        }
    }, [session]);
    const applyRegion = useCallback(async (id, record) => {
        if (!record || record.del) {
            setRegions((current) => { const next = new Map(current); next.delete(id); return next; });
            return;
        }
        try {
            const plain = await decryptRecord(session.key, aadFor(session.appId, 'regions', id), record);
            setRegions((current) => new Map(current).set(id, { id, name: plain.n }));
        }
        catch {
            // ignore
        }
    }, [session]);
    useEffect(() => {
        const handle = (apply) => (event, path, data) => {
            const parts = path.split('/').filter(Boolean);
            if (parts.length === 0) {
                for (const [id, record] of Object.entries(data || {}))
                    void apply(id, record);
            }
            else if (parts.length === 1) {
                void apply(parts[0], event === 'patch' ? { ...(raw.current.get(parts[0]) || {}), ...data } : data);
            }
            else {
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
    async function resolveRegion(input) {
        const normalized = normalizeKey(input);
        if (!normalized)
            return { id: null, name: '' };
        const existing = regionList.find((r) => normalizeKey(r.name) === normalized);
        if (existing)
            return { id: existing.id, name: existing.name };
        const id = newId('r');
        await session.firebase.request('PUT', `${base}/regions/${id}`, { ...(await encryptRecord(session.key, aadFor(session.appId, 'regions', id), { n: normalized })), so: Date.now() });
        return { id, name: normalized };
    }
    async function writeDonation(id, plain, extra) {
        const envelope = await encryptRecord(session.key, aadFor(session.appId, 'donations', id), plain);
        await session.firebase.request('PUT', `${base}/donations/${id}`, { ...envelope, ...extra, by: `input:${operator}`.slice(0, 40) });
    }
    async function submit(event) {
        event?.preventDefault();
        if (!name.trim() || !parsed)
            return;
        setError('');
        try {
            const resolved = await resolveRegion(region);
            const now = Date.now();
            await writeDonation(newId(), { n: name.trim().slice(0, 120), a: parsed, r: resolved.name, ri: resolved.id, t: new Date(now).toISOString() }, { ts: now, so: now });
            setName('');
            setAmount('');
            setRegion('');
            regionRef.current?.focus();
        }
        catch (submitError) {
            setError(submitError instanceof Error ? submitError.message : 'Gagal menyimpan');
        }
    }
    async function saveEdit() {
        if (!editing)
            return;
        const value = parseAmount(editing.amount);
        const current = rows.get(editing.id);
        if (!value || !current)
            return;
        const resolved = await resolveRegion(editing.region);
        await writeDonation(editing.id, { n: editing.name.trim(), a: value, r: resolved.name, ri: resolved.id, t: current.createdAt }, { ts: current.ts, so: current.so }).catch((e) => setError(e.message));
        setEditing(null);
    }
    async function remove(row) {
        if (!window.confirm(`Hapus donasi ${row.name} ${rupiah(row.amount)}?`))
            return;
        await session.firebase.request('PATCH', `${base}/donations/${row.id}`, { del: true }).catch((e) => setError(e.message));
    }
    async function drop(event, targetId) {
        event.preventDefault();
        if (!dragId || dragId === targetId)
            return;
        const list = sorted.filter((r) => r.id !== dragId);
        const index = list.findIndex((r) => r.id === targetId);
        const above = list[index - 1];
        const below = list[index];
        // Higher sortOrder = higher in the list; place the dragged row just above the target.
        const so = above ? (above.so + below.so) / 2 : below.so + 1000;
        setDragId(null);
        await session.firebase.request('PATCH', `${base}/donations/${dragId}`, { so }).catch((e) => setError(e.message));
    }
    function regionKeys(event) {
        if (!showSuggest || !suggestions.length)
            return;
        if (event.key === 'ArrowDown') {
            event.preventDefault();
            setHighlight((h) => (h + 1) % suggestions.length);
        }
        if (event.key === 'ArrowUp') {
            event.preventDefault();
            setHighlight((h) => (h - 1 + suggestions.length) % suggestions.length);
        }
        if (event.key === 'Enter' && region.trim()) {
            event.preventDefault();
            setRegion(suggestions[highlight]?.name || region);
            setShowSuggest(false);
            event.currentTarget.form?.elements.namedItem('name')?.focus();
        }
    }
    return (_jsxs("main", { className: "min-h-screen bg-slate-50 text-slate-900", children: [_jsxs("header", { className: "flex items-center gap-4 border-b border-slate-200 bg-white px-6 py-3", children: [_jsxs("div", { className: "min-w-0", children: [_jsx("div", { className: "truncate font-bold", children: session.title }), _jsxs("div", { className: "text-xs text-slate-500", children: [session.organizer, " \u00B7 ", _jsx("span", { className: "font-mono", children: session.appId }), " \u00B7 operator ", operator] })] }), _jsx("span", { className: "flex-1" }), _jsxs("span", { className: `flex items-center gap-2 text-sm ${online ? 'text-emerald-700' : 'text-amber-700'}`, children: [online ? _jsx(Wifi, { className: "h-4 w-4" }) : _jsx(WifiOff, { className: "h-4 w-4" }), online ? 'Tersambung' : 'Menyambung ulang…'] }), _jsxs("div", { className: "text-right", children: [_jsxs("div", { className: "text-xs text-slate-500", children: [sorted.length, " donasi"] }), _jsx("div", { className: "font-bold text-emerald-700", children: rupiah(total) })] }), _jsxs("button", { onClick: onLogout, className: "flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm hover:border-slate-400", children: [_jsx(LogOut, { className: "h-4 w-4" }), "Keluar"] })] }), _jsxs("form", { onSubmit: (e) => void submit(e), className: "grid gap-3 border-b border-slate-200 bg-white px-6 py-4 md:grid-cols-[1fr_1.4fr_1fr_auto]", children: [_jsxs("div", { className: "relative", children: [_jsx("label", { className: "text-xs text-slate-500", children: "Wilayah" }), _jsx("input", { ref: regionRef, autoFocus: true, value: region, onChange: (e) => { setRegion(e.target.value); setHighlight(0); setShowSuggest(true); }, onFocus: () => setShowSuggest(true), onBlur: () => window.setTimeout(() => setShowSuggest(false), 150), onKeyDown: regionKeys, placeholder: "ketik: get\u2026", className: "mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-3 text-lg uppercase outline-none focus:border-blue-500" }), showSuggest && suggestions.length > 0 && (_jsx("div", { className: "absolute z-10 mt-1 w-full overflow-hidden rounded-lg border border-slate-300 bg-white shadow-xl", children: suggestions.map((s, i) => (_jsx("button", { type: "button", onMouseDown: () => { setRegion(s.name); setShowSuggest(false); }, className: `block w-full px-3 py-2 text-left ${i === highlight ? 'bg-blue-50 text-blue-700' : 'hover:bg-slate-100'}`, children: s.name }, s.id))) }))] }), _jsxs("div", { children: [_jsx("label", { className: "text-xs text-slate-500", children: "Nama" }), _jsx("input", { name: "name", value: name, onChange: (e) => setName(e.target.value), placeholder: "Budi", maxLength: 120, className: "mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-3 text-lg outline-none focus:border-blue-500" })] }), _jsxs("div", { children: [_jsxs("label", { className: "text-xs text-slate-500", children: ["Nominal ", parsed ? _jsxs("span", { className: "text-emerald-700", children: ["\u00B7 ", rupiah(parsed)] }) : null] }), _jsx("input", { value: amount, onChange: (e) => setAmount(e.target.value), inputMode: "decimal", placeholder: "500000 / 500rb", className: "mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-3 text-lg outline-none focus:border-blue-500" })] }), _jsx("button", { disabled: !name.trim() || !parsed, className: "self-end rounded-lg bg-blue-600 px-6 py-3 text-lg font-bold text-white hover:bg-blue-700 disabled:opacity-40", children: "Enter \u21B5" })] }), error && _jsx("p", { className: "mx-6 mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700", children: error }), _jsxs("div", { className: "px-6 py-4", children: [_jsxs("table", { className: "w-full text-left text-sm", children: [_jsx("thead", { className: "text-xs uppercase tracking-wider text-slate-500", children: _jsxs("tr", { children: [_jsx("th", { className: "w-8" }), _jsx("th", { className: "w-12 py-2", children: "No" }), _jsx("th", { children: "Wilayah" }), _jsx("th", { children: "Nama" }), _jsx("th", { className: "text-right", children: "Nominal" }), _jsx("th", { className: "w-24 text-right", children: "Waktu" }), _jsx("th", { className: "w-24 text-right", children: "Aksi" })] }) }), _jsx("tbody", { children: sorted.map((row, index) => editing?.id === row.id ? (_jsxs("tr", { className: "border-t border-slate-200 bg-blue-50/50", children: [_jsx("td", {}), _jsx("td", { className: "py-2 text-slate-500", children: index + 1 }), _jsx("td", { children: _jsx("input", { value: editing.region, onChange: (e) => setEditing({ ...editing, region: e.target.value }), className: "w-full rounded border border-slate-300 bg-slate-50 px-2 py-1" }) }), _jsx("td", { children: _jsx("input", { value: editing.name, onChange: (e) => setEditing({ ...editing, name: e.target.value }), className: "w-full rounded border border-slate-300 bg-slate-50 px-2 py-1" }) }), _jsx("td", { children: _jsx("input", { value: editing.amount, onChange: (e) => setEditing({ ...editing, amount: e.target.value }), onKeyDown: (e) => { if (e.key === 'Enter')
                                                    void saveEdit(); }, className: "w-full rounded border border-slate-300 bg-slate-50 px-2 py-1 text-right" }) }), _jsx("td", {}), _jsx("td", { className: "text-right", children: _jsx("button", { onClick: () => void saveEdit(), className: "rounded bg-blue-600 px-2 py-1 font-semibold text-white", children: "Simpan" }) })] }, row.id)) : (_jsxs("tr", { draggable: true, onDragStart: () => setDragId(row.id), onDragOver: (e) => e.preventDefault(), onDrop: (e) => void drop(e, row.id), className: `border-t border-slate-200 ${dragId === row.id ? 'opacity-40' : ''} hover:bg-white`, children: [_jsx("td", { className: "cursor-grab text-slate-400", children: _jsx(GripVertical, { className: "h-4 w-4" }) }), _jsx("td", { className: "py-2 text-slate-500", children: index + 1 }), _jsx("td", { className: "text-slate-700", children: row.region || '—' }), _jsx("td", { className: "font-semibold", children: row.name }), _jsx("td", { className: "text-right font-semibold tabular-nums", children: rupiah(row.amount) }), _jsx("td", { className: "text-right text-slate-500", children: new Date(row.createdAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) }), _jsxs("td", { className: "text-right", children: [_jsx("button", { title: "Edit", onClick: () => setEditing({ id: row.id, name: row.name, amount: String(row.amount), region: row.region }), className: "p-1 text-slate-500 hover:text-blue-700", children: _jsx(Pencil, { className: "h-4 w-4" }) }), _jsx("button", { title: "Hapus", onClick: () => void remove(row), className: "p-1 text-slate-500 hover:text-red-700", children: _jsx(Trash2, { className: "h-4 w-4" }) })] })] }, row.id))) })] }), sorted.length === 0 && _jsx("p", { className: "py-10 text-center text-slate-500", children: "Belum ada donasi. Data dari semua meja input muncul di sini secara realtime." })] })] }));
}
export function InputPage() {
    const [session, setSession] = useState(null);
    return session ? _jsx(Workspace, { session: session, onLogout: () => setSession(null) }) : _jsx(Login, { onReady: setSession });
}
