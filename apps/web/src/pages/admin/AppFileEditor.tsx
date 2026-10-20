import { useCallback, useEffect, useState } from 'react';
import { fileSizeLabel } from '../../components/site';
import { Field, Notice, adminFetch, dateTime } from './shared';

type Download = {
  productId: string; version: string | null; fileName: string | null; fileSize: number | null; sourceType: 'storage' | 'url' | null;
  sourceRef: string | null; hasPassword: boolean; access: 'login' | 'granted'; downloads: number; updatedAt: string;
};

function putWithProgress(url: string, file: File, headers: Record<string, string>, onProgress: (ratio: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    xhr.withCredentials = url.startsWith('/');
    for (const [name, value] of Object.entries(headers)) xhr.setRequestHeader(name, value);
    xhr.upload.onprogress = (event) => { if (event.lengthComputable) onProgress(event.loaded / event.total); };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Unggah gagal (HTTP ${xhr.status}) ${xhr.responseText.slice(0, 160)}`)));
    xhr.onerror = () => reject(new Error('Koneksi terputus saat mengunggah'));
    xhr.send(file);
  });
}

/** Installer for a store app: stored privately (or fetched from GitHub by the server), password and access rules. */
export function AppFileEditor({ productId }: { productId: string }) {
  const [download, setDownload] = useState<Download | null>(null);
  const [version, setVersion] = useState('');
  const [url, setUrl] = useState('');
  const [password, setPassword] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const [message, setMessage] = useState({ text: '', tone: 'info' as 'info' | 'error' | 'success' });

  const load = useCallback(async () => {
    const body = await adminFetch<{ download: Download | null }>(`/api/admin/apps/${productId}`);
    setDownload(body.download);
    setVersion(body.download?.version || '');
  }, [productId]);
  useEffect(() => { void load(); }, [load]);

  const done = (text: string) => { setMessage({ text, tone: 'success' }); void load(); };
  const fail = (error: unknown) => setMessage({ text: error instanceof Error ? error.message : 'Gagal', tone: 'error' });

  async function upload(file: File | undefined) {
    if (!file) return;
    setMessage({ text: '', tone: 'info' });
    try {
      setProgress(0);
      const prepared = await adminFetch<{ fileName: string; objectPath: string; uploadUrl: string | null }>(`/api/admin/apps/${productId}/upload-url`, { method: 'POST', json: { fileName: file.name } });
      if (prepared.uploadUrl) {
        await putWithProgress(prepared.uploadUrl, file, { 'Content-Type': 'application/octet-stream' }, setProgress);
        await adminFetch(`/api/admin/apps/${productId}/complete`, { method: 'POST', json: { objectPath: prepared.objectPath, fileName: prepared.fileName, version } });
      } else {
        await putWithProgress(`/api/admin/apps/${productId}/file?fileName=${encodeURIComponent(file.name)}&version=${encodeURIComponent(version)}`, file, { 'Content-Type': 'application/octet-stream' }, setProgress);
      }
      done('Installer terunggah.');
    } catch (error) {
      fail(error);
    } finally {
      setProgress(null);
    }
  }

  async function setSource() {
    try {
      await adminFetch(`/api/admin/apps/${productId}/source-url`, { method: 'POST', json: { url: url.trim(), version } });
      setUrl('');
      done('Sumber file disimpan.');
    } catch (error) {
      fail(error);
    }
  }

  async function saveSettings(patch: Record<string, unknown>, text: string) {
    try {
      await adminFetch(`/api/admin/apps/${productId}`, { method: 'PATCH', json: patch });
      done(text);
    } catch (error) {
      fail(error);
    }
  }

  async function remove() {
    if (!window.confirm('Hapus installer aplikasi ini? Pengguna tidak bisa mengunduh sampai file baru dipasang.')) return;
    try {
      await adminFetch(`/api/admin/apps/${productId}/file`, { method: 'DELETE' });
      done('Installer dihapus.');
    } catch (error) {
      fail(error);
    }
  }

  const hasFile = Boolean(download?.sourceType);

  return (
    <div className="space-y-5">
      <div className="rounded border border-[color:var(--line)] bg-[#f9f9f9] p-4 text-[13px]">
        {hasFile ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-semibold">{download!.fileName}</div>
              <div className="text-[color:var(--ink-2)]">
                {[download!.version && `Versi ${download!.version}`, fileSizeLabel(download!.fileSize), download!.sourceType === 'url' ? 'dari URL (disembunyikan dari pengguna)' : 'storage privat', `${download!.downloads}× diunduh`, `diubah ${dateTime(download!.updatedAt)}`].filter(Boolean).join(' · ')}
              </div>
            </div>
            <button type="button" className="btn-ghost text-[#a4262c]" onClick={() => void remove()}>Hapus file</button>
          </div>
        ) : <span className="text-[color:var(--ink-2)]">Belum ada installer. Produk ini belum bisa diunduh.</span>}
      </div>

      <div className="grid gap-4 sm:grid-cols-[160px_1fr]">
        <Field label="Versi"><input className="input" value={version} onChange={(e) => setVersion(e.target.value)} placeholder="2.0.0" /></Field>
        <div>
          <span className="label">Unggah installer</span>
          <div className="flex flex-wrap items-center gap-2">
            <label className="btn-outline cursor-pointer">
              Pilih file
              <input type="file" className="hidden" accept=".exe,.msi,.msix,.appx,.zip,.7z,.dmg,.pkg,.deb,.rpm,.AppImage" disabled={progress !== null} onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ''; }} />
            </label>
            {hasFile && <button type="button" className="btn-ghost" onClick={() => void saveSettings({ version }, 'Versi disimpan.')}>Simpan versi saja</button>}
          </div>
          {progress !== null && (
            <div className="mt-2">
              <div className="h-1 overflow-hidden rounded-full bg-[#e0e0e0]"><div className="h-full bg-[color:var(--accent)] transition-all" style={{ width: `${Math.round(progress * 100)}%` }} /></div>
              <div className="mt-1 text-xs text-[color:var(--ink-2)]">Mengunggah {Math.round(progress * 100)}%</div>
            </div>
          )}
          <p className="mt-1 text-xs text-[color:var(--ink-2)]">Batas ukuran mengikuti paket Supabase (50 MB di paket gratis). Untuk file lebih besar pakai GitHub Release di bawah.</p>
        </div>
      </div>

      <Field label="Atau ambil dari GitHub Release / URL" hint="Contoh https://github.com/akun/repo/releases/download/v2.0.0/Setup.exe. Repo boleh private bila GITHUB_TOKEN terpasang di server. Link ini tidak pernah terlihat oleh pengguna.">
        <div className="flex gap-2">
          <input className="input" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://github.com/…/releases/download/…" />
          <button type="button" className="btn-outline shrink-0" disabled={!url.trim().startsWith('https://')} onClick={() => void setSource()}>Simpan</button>
        </div>
      </Field>

      <div className="grid gap-4 border-t border-[color:var(--line)] pt-5 sm:grid-cols-2">
        <Field label="Siapa yang boleh mengunduh">
          <select className="input" value={download?.access || 'login'} onChange={(e) => void saveSettings({ access: e.target.value }, 'Akses disimpan.')}>
            <option value="login">Semua pengguna yang sudah masuk</option>
            <option value="granted">Hanya pengguna yang di-assign</option>
          </select>
        </Field>
        <Field label="Password instalasi" hint={download?.hasPassword ? 'Password aktif. Isi untuk mengganti.' : 'Kosong = tanpa password.'}>
          <div className="flex gap-2">
            <input className="input" type="text" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={download?.hasPassword ? '••••••' : 'Minimal 4 karakter'} />
            <button type="button" className="btn-outline shrink-0" disabled={password.length < 4} onClick={() => { void saveSettings({ password }, 'Password disimpan.'); setPassword(''); }}>Simpan</button>
            {download?.hasPassword && <button type="button" className="btn-ghost shrink-0" onClick={() => void saveSettings({ password: null }, 'Password dihapus.')}>Hapus</button>}
          </div>
        </Field>
      </div>
      <Notice text={message.text} tone={message.tone} />
    </div>
  );
}
