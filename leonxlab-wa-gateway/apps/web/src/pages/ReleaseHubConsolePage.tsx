import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CopyButton, SiteLayout } from '../components/site';

type Note = { type: 'added' | 'changed' | 'fixed' | 'removed' | 'security'; text: string };
type Version = {
  version: string; channel: string; status: 'draft' | 'published'; mandatory: boolean; notes: Note[]; publishedAt: string | null; createdAt: string;
  file: { name: string; url: string; size: number; sha256: string | null; silentArgs: string; source: 'r2' | 'migration_required' } | null;
};
type Project = { projectId: string; name: string; webhookUrl: string | null; status: string; expiresAt: string };
type Delivery = { version: string; url: string; status: number | null; error: string | null; createdAt: string };

const KEY_STORAGE = 'releasehub_api_key';
const NOTE_TYPES: Note['type'][] = ['added', 'changed', 'fixed', 'removed', 'security'];
const NOTE_LABEL: Record<Note['type'], string> = { added: 'Baru', changed: 'Diubah', fixed: 'Perbaikan', removed: 'Dihapus', security: 'Keamanan' };

const size = (bytes: number) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
const date = (iso: string | null) => (iso ? new Date(iso).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : '–');
const sameNotes = (actual: unknown, expected: Note[]) => JSON.stringify(actual) === JSON.stringify(expected);

function readKey() {
  try { return sessionStorage.getItem(KEY_STORAGE) || ''; } catch { return ''; }
}

async function sha256Hex(file: File) {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function putWithProgress(url: string, file: File, headers: Record<string, string>, onProgress: (ratio: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    for (const [name, value] of Object.entries(headers)) xhr.setRequestHeader(name, value);
    xhr.upload.onprogress = (event) => { if (event.lengthComputable) onProgress(event.loaded / event.total); };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Unggah gagal (HTTP ${xhr.status}) ${xhr.responseText.slice(0, 160)}`)));
    xhr.onerror = () => reject(new Error('Koneksi terputus saat mengunggah'));
    xhr.send(file);
  });
}

function NotesEditor({ notes, onChange }: { notes: Note[]; onChange: (notes: Note[]) => void }) {
  const update = (i: number, patch: Partial<Note>) => onChange(notes.map((n, j) => (j === i ? { ...n, ...patch } : n)));
  return (
    <div className="space-y-2">
      {notes.map((note, i) => (
        <div key={i} className="flex gap-2">
          <select value={note.type} onChange={(e) => update(i, { type: e.target.value as Note['type'] })} className="input w-32 shrink-0">
            {NOTE_TYPES.map((t) => <option key={t} value={t}>{NOTE_LABEL[t]}</option>)}
          </select>
          <input value={note.text} maxLength={500} onChange={(e) => update(i, { text: e.target.value })} placeholder="Apa yang berubah" className="input" />
          <button type="button" onClick={() => onChange(notes.filter((_, j) => j !== i))} className="btn-ghost shrink-0 px-2 text-[#a4262c]">Hapus</button>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...notes, { type: 'added', text: '' }])} className="btn-outline">Tambah baris</button>
    </div>
  );
}

function VersionRow({ v, apiKey, onChanged }: { v: Version; apiKey: string; onChanged: () => void }) {
  const [open, setOpen] = useState(v.status === 'draft' && !v.file);
  const [progress, setProgress] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  const [notes, setNotes] = useState<Note[]>(v.notes);
  const [silentArgs, setSilentArgs] = useState(v.file?.silentArgs ?? '');
  const [mandatory, setMandatory] = useState(v.mandatory);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkSha, setLinkSha] = useState('');
  const auth = { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' };
  const base = `/api/rh/v1/project/versions/${encodeURIComponent(v.version)}`;

  async function call(path: string, init: RequestInit = {}) {
    const response = await fetch(`${base}${path}`, { ...init, headers: auth });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.message || body.error || `HTTP ${response.status}`);
    return body;
  }

  async function upload(file: File | undefined) {
    if (!file) return;
    setMessage('');
    try {
      setProgress(0);
      const prepared = await call('/upload-url', { method: 'POST', body: JSON.stringify({ fileName: file.name }) });
      if (file.size > prepared.maxBytes) throw new Error(`File melebihi ${size(prepared.maxBytes)}`);
      const checksum = sha256Hex(file);
      const target = prepared.upload.url as string;
      const direct = target.startsWith('/api/');
      await putWithProgress(target, file, direct ? { Authorization: `Bearer ${apiKey}` } : { 'Content-Type': 'application/octet-stream' }, setProgress);
      await call('/complete', { method: 'POST', body: JSON.stringify({ sha256: await checksum }) });
      setMessage('File terunggah.');
      onChanged();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unggah gagal');
    } finally {
      setProgress(null);
    }
  }

  async function linkFile() {
    setMessage('Memeriksa URL…');
    try {
      await call('/file-url', { method: 'POST', body: JSON.stringify({ url: linkUrl.trim(), ...(linkSha.trim() ? { sha256: linkSha.trim() } : {}) }) });
      setMessage('File tertaut.');
      setLinkUrl('');
      setLinkSha('');
      onChanged();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Gagal menautkan');
    }
  }

  async function act(label: string, fn: () => Promise<unknown>) {
    setMessage('');
    try { await fn(); setMessage(label); onChanged(); } catch (error) { setMessage(error instanceof Error ? error.message : 'Gagal'); }
  }

  return (
    <li className="border-t border-[color:var(--line)] first:border-t-0">
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-left hover:bg-[#f9f9f9]">
        <span className="font-mono font-semibold">{v.version}</span>
        <span className="text-[13px] text-[color:var(--ink-2)]">{v.channel}</span>
        <span className={`rounded px-2 py-0.5 text-xs font-semibold ${v.status === 'published' ? 'bg-[#dff6dd] text-[#0f7b0f]' : 'bg-[#ebebeb] text-[color:var(--ink-2)]'}`}>{v.status === 'published' ? 'Dipublikasikan' : 'Draft'}</span>
        {v.mandatory && <span className="text-xs font-semibold text-[#8a5a00]">Wajib</span>}
        <span className="ml-auto text-[13px] text-[color:var(--ink-2)]">{v.file ? `${v.file.name} · ${size(v.file.size)}` : 'Belum ada file'}</span>
      </button>
      {open && (
        <div className="space-y-4 bg-[#fafafa] px-5 pb-5 pt-2">
          <div>
            <div className="label">Catatan perubahan</div>
            {v.status === 'draft' ? <NotesEditor notes={notes} onChange={setNotes} /> : (
              <ul className="list-disc pl-5 text-[13px]">{v.notes.map((n, i) => <li key={i}><b>{NOTE_LABEL[n.type]}:</b> {n.text}</li>)}{!v.notes.length && <li>Tidak ada catatan</li>}</ul>
            )}
          </div>
          {v.status === 'draft' && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div><label className="label">Argumen silent install</label><input value={silentArgs} onChange={(e) => setSilentArgs(e.target.value)} placeholder="/S" className="input font-mono" /></div>
              <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" checked={mandatory} onChange={(e) => setMandatory(e.target.checked)} className="h-4 w-4 accent-[#005fb8]" /> Update wajib</label>
            </div>
          )}

          <div>
            <div className="label">Installer</div>
            {v.file && (
              <div className="mb-2 space-y-1 text-[13px]">
                <div className="flex flex-wrap items-center gap-2"><a href={v.file.url} className="link break-all">{v.file.name}</a><span className="text-[color:var(--ink-2)]">{v.file.size ? size(v.file.size) : 'ukuran tidak diketahui'} · {v.file.source === 'r2' ? 'R2 privat' : 'perlu migrasi'}</span></div>
                {v.file.sha256 && <div className="break-all font-mono text-xs text-[color:var(--ink-2)]">SHA-256 {v.file.sha256}</div>}
              </div>
            )}
            {v.status === 'draft' && (
              <label className="btn-outline cursor-pointer">
                {v.file ? 'Ganti file' : 'Pilih installer'}
                <input type="file" className="hidden" accept=".exe,.msi,.msix,.appx,.dmg,.pkg,.deb,.rpm,.AppImage,.zip" onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ''; }} disabled={progress !== null} />
              </label>
            )}
            {v.status === 'draft' && (
              <div className="mt-3 rounded border border-[color:var(--line)] bg-white p-3">
                <div className="text-[13px] font-semibold">Atau tautkan dari GitHub Release</div>
                <p className="text-xs text-[color:var(--ink-2)]">Aset GitHub Release akan disalin ke bucket R2 privat. Link updater hanya dibuat saat diminta dan tidak membagikan URL GitHub.</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <input value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} placeholder="https://github.com/…/releases/download/…" className="input min-w-0 flex-1" />
                  <input value={linkSha} onChange={(e) => setLinkSha(e.target.value)} placeholder="SHA-256 (opsional)" className="input w-48 font-mono" />
                  <button type="button" className="btn-outline" disabled={!linkUrl.trim().startsWith('https://')} onClick={() => void linkFile()}>Tautkan</button>
                </div>
              </div>
            )}
            {progress !== null && (
              <div className="mt-2">
                <div className="h-1 overflow-hidden rounded-full bg-[#e0e0e0]"><div className="h-full bg-[color:var(--accent)] transition-all" style={{ width: `${Math.round(progress * 100)}%` }} /></div>
                <div className="mt-1 text-xs text-[color:var(--ink-2)]">Mengunggah {Math.round(progress * 100)}%</div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2 border-t border-[color:var(--line)] pt-4">
            {v.status === 'draft' && <button type="button" className="btn-outline" onClick={() => void act('Tersimpan.', () => call('', { method: 'PATCH', body: JSON.stringify({ notes: notes.filter((n) => n.text.trim()), silentArgs, mandatory }) }))}>Simpan</button>}
            {v.status === 'draft' && <button type="button" className="btn-primary" disabled={!v.file} onClick={() => void act('Dipublikasikan.', async () => {
              const releaseNotes = notes.map((note) => ({ ...note, text: note.text.trim() })).filter((note) => note.text);
              if (!releaseNotes.length) throw new Error('Tambahkan minimal satu catatan perubahan sebelum publikasi.');

              const saved = await call('', { method: 'PATCH', body: JSON.stringify({ notes: releaseNotes, silentArgs, mandatory }) });
              if (!sameNotes(saved.version?.notes, releaseNotes)) throw new Error('Catatan perubahan belum tersimpan. Versi belum dipublikasikan.');

              const published = await call('/publish', {
                method: 'POST',
                body: JSON.stringify({ notes: releaseNotes, silentArgs, mandatory }),
              });
              if (!sameNotes(published.version?.notes, releaseNotes)) {
                onChanged();
                throw new Error('Versi terbit, tetapi catatan perubahan tidak cocok. Periksa respons API sebelum mencoba lagi.');
              }
            })}>Publikasikan</button>}
            {v.status === 'published' && <button type="button" className="btn-outline" onClick={() => void act('Dikembalikan ke draft.', () => call('/unpublish', { method: 'POST' }))}>Batalkan publikasi</button>}
            <button type="button" className="btn-ghost ml-auto text-[#a4262c]" onClick={() => { if (window.confirm(`Hapus versi ${v.version} beserta file-nya?`)) void act('Dihapus.', () => call('', { method: 'DELETE' })); }}>Hapus versi</button>
          </div>
          {message && <p className="text-[13px]">{message}</p>}
        </div>
      )}
    </li>
  );
}

export function ReleaseHubConsolePage() {
  const [apiKey, setApiKey] = useState(readKey);
  const [keyInput, setKeyInput] = useState('');
  const [project, setProject] = useState<Project | null>(null);
  const [versions, setVersions] = useState<Version[]>([]);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [error, setError] = useState('');
  const [newVersion, setNewVersion] = useState({ version: '', channel: 'stable' });
  const [webhook, setWebhook] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async (key = apiKey) => {
    if (!key) return;
    const response = await fetch('/api/rh/v1/project', { headers: { Authorization: `Bearer ${key}` } });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      setError(body.message || 'API key tidak valid');
      setProject(null);
      return;
    }
    setError('');
    setProject(body.project);
    setVersions(body.versions);
    setDeliveries(body.deliveries || []);
    setWebhook(body.project.webhookUrl || '');
  }, [apiKey]);

  useEffect(() => { void load(); }, [load]);

  function signIn(event: FormEvent) {
    event.preventDefault();
    const key = keyInput.trim();
    try { sessionStorage.setItem(KEY_STORAGE, key); } catch { /* private mode */ }
    setApiKey(key);
  }

  function signOut() {
    try { sessionStorage.removeItem(KEY_STORAGE); } catch { /* ignore */ }
    setApiKey('');
    setProject(null);
  }

  async function manage(path: string, init: RequestInit) {
    const response = await fetch(`/api/rh/v1/project${path}`, { ...init, headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' } });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.message || body.error || `HTTP ${response.status}`);
    return body;
  }

  async function createVersion(event: FormEvent) {
    event.preventDefault();
    setMessage('');
    try {
      await manage('/versions', { method: 'POST', body: JSON.stringify({ version: newVersion.version.trim(), channel: newVersion.channel.trim() || 'stable' }) });
      setNewVersion({ version: '', channel: newVersion.channel });
      await load();
    } catch (createError) {
      setMessage(createError instanceof Error ? createError.message : 'Gagal');
    }
  }

  async function saveWebhook(test = false) {
    setMessage('');
    try {
      if (!test) {
        await manage('', { method: 'PATCH', body: JSON.stringify({ webhookUrl: webhook.trim() || null }) });
        setMessage('Webhook tersimpan.');
      } else {
        const result = await manage('/webhook/test', { method: 'POST' });
        setMessage(result.delivered ? `Webhook terkirim (HTTP ${result.status}).` : `Webhook gagal: ${result.error}`);
      }
      await load();
    } catch (saveError) {
      setMessage(saveError instanceof Error ? saveError.message : 'Gagal');
    }
  }

  if (!apiKey || !project) {
    return (
      <SiteLayout>
        <div className="container-page max-w-md py-16">
          <form onSubmit={signIn} className="card p-6">
            <h1 className="text-xl font-semibold">Konsol ReleaseHub</h1>
            <p className="mt-1 text-[13px] text-[color:var(--ink-2)]">Masuk dengan API key project. API key ada di halaman pesanan ReleaseHub Anda.</p>
            <label className="label mt-5" htmlFor="rh-key">API key</label>
            <input id="rh-key" value={keyInput} onChange={(e) => setKeyInput(e.target.value)} placeholder="rhk_live_…" className="input font-mono" autoComplete="off" />
            {error && <p className="mt-3 text-[13px] text-[#a4262c]">{error}</p>}
            <button type="submit" className="btn-primary mt-4 w-full" disabled={!keyInput.trim().startsWith('rhk_')}>Masuk</button>
            <p className="mt-4 text-[13px] text-[color:var(--ink-2)]">Belum punya project? <a href="/products/releasehub" className="link">Berlangganan ReleaseHub</a>.</p>
          </form>
        </div>
      </SiteLayout>
    );
  }

  const checkUrl = `${window.location.origin}/api/rh/v1/projects/${project.projectId}/latest?current=1.0.0`;

  return (
    <SiteLayout>
      <div className="container-page py-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="eyebrow">ReleaseHub</div>
            <h1 className="text-2xl font-semibold">{project.name}</h1>
            <div className="mt-1 text-[13px] text-[color:var(--ink-2)]">
              <span className="font-mono">{project.projectId}</span> · {project.status === 'active' ? 'Aktif' : 'Berakhir'} hingga {new Date(project.expiresAt).toLocaleDateString('id-ID', { dateStyle: 'long' })}
            </div>
          </div>
          <div className="flex gap-2">
            <a href="/docs/releasehub" className="btn-outline">Dokumentasi</a>
            <button type="button" onClick={signOut} className="btn-ghost">Keluar</button>
          </div>
        </div>

        <div className="mt-6 grid gap-4 lg:grid-cols-[1fr_340px]">
          <section className="card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[color:var(--line)] p-5">
              <h2 className="text-base font-semibold">Versi</h2>
              <form onSubmit={(e) => void createVersion(e)} className="flex flex-wrap gap-2">
                <input value={newVersion.version} onChange={(e) => setNewVersion({ ...newVersion, version: e.target.value })} placeholder="1.2.0" className="input w-28 font-mono" />
                <input value={newVersion.channel} onChange={(e) => setNewVersion({ ...newVersion, channel: e.target.value })} placeholder="stable" className="input w-24" />
                <button type="submit" className="btn-primary" disabled={!newVersion.version.trim()}>Buat versi</button>
              </form>
            </div>
            {message && <p className="border-b border-[color:var(--line)] bg-[#f9f9f9] px-5 py-2 text-[13px]">{message}</p>}
            {versions.length === 0
              ? <p className="p-5 text-[13px] text-[color:var(--ink-2)]">Belum ada versi. Buat versi pertama, unggah installer, lalu publikasikan.</p>
              : <ul>{versions.map((v) => <VersionRow key={v.version} v={v} apiKey={apiKey} onChanged={() => void load()} />)}</ul>}
          </section>

          <div className="space-y-4">
            <section className="card p-5">
              <h2 className="text-base font-semibold">Endpoint cek update</h2>
              <p className="mt-1 text-[13px] text-[color:var(--ink-2)]">Panggil dari aplikasi Anda. Ganti <code>current</code> dengan versi terpasang.</p>
              <div className="mt-3 break-all rounded bg-[#f9f9f9] p-2 font-mono text-xs">{checkUrl}</div>
              <div className="mt-2"><CopyButton value={checkUrl} label="Salin URL" /></div>
            </section>

            <section className="card p-5">
              <h2 className="text-base font-semibold">Webhook</h2>
              <p className="mt-1 text-[13px] text-[color:var(--ink-2)]">Dikirim saat versi dipublikasikan, ditandatangani dengan webhook secret.</p>
              <input value={webhook} onChange={(e) => setWebhook(e.target.value)} placeholder="https://api.contoh.com/releasehub" className="input mt-3" />
              <div className="mt-2 flex gap-2">
                <button type="button" className="btn-primary" onClick={() => void saveWebhook()}>Simpan</button>
                <button type="button" className="btn-outline" disabled={!project.webhookUrl} onClick={() => void saveWebhook(true)}>Kirim tes</button>
              </div>
              {deliveries.length > 0 && (
                <ul className="mt-4 space-y-1.5 border-t border-[color:var(--line)] pt-3 text-xs">
                  {deliveries.slice(0, 6).map((d) => (
                    <li key={d.createdAt + d.version} className="flex justify-between gap-2">
                      <span className="font-mono">{d.version}</span>
                      <span className={d.error ? 'text-[#a4262c]' : 'text-[#0f7b0f]'}>{d.error ? d.error : `HTTP ${d.status}`}</span>
                      <span className="text-[color:var(--ink-2)]">{date(d.createdAt)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      </div>
    </SiteLayout>
  );
}
