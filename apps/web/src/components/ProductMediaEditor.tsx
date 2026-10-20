import React from 'react';

type Product = { id: string; name: string; icon?: string | null; screenshots?: string | string[]; tagline?: string | null; publisher?: string | null };

function parseShots(value: Product['screenshots']): string[] {
  if (Array.isArray(value)) return value;
  try { const parsed = JSON.parse(value || '[]'); return Array.isArray(parsed) ? parsed : []; } catch { return []; }
}

function readAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

/** Admin editor for a product's store listing: icon, screenshots, tagline and publisher. */
export function ProductMediaEditor({ product, onChanged }: { product: Product; onChanged: () => void }) {
  const [busy, setBusy] = React.useState('');
  const [error, setError] = React.useState('');
  const [tagline, setTagline] = React.useState(product.tagline || '');
  const [publisher, setPublisher] = React.useState(product.publisher || 'LeonXLab');
  const shots = parseShots(product.screenshots);

  const upload = async (kind: 'icon' | 'screenshot', files: FileList | null) => {
    if (!files?.length) return;
    setError('');
    for (const file of Array.from(files)) {
      if (!/^image\/(png|jpeg|webp)$/.test(file.type)) { setError('Gunakan PNG, JPG atau WEBP.'); continue; }
      if (file.size > 5 * 1024 * 1024) { setError(`${file.name} lebih dari 5 MB.`); continue; }
      setBusy(kind === 'icon' ? 'Mengunggah ikon…' : `Mengunggah ${file.name}…`);
      const response = await fetch(`/api/products/${product.id}/media`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, data: await readAsDataUrl(file) }),
      });
      if (!response.ok) setError((await response.json().catch(() => ({}))).error || `Upload gagal (HTTP ${response.status})`);
    }
    setBusy('');
    onChanged();
  };

  const patch = async (body: Record<string, unknown>) => {
    setBusy('Menyimpan…');
    const response = await fetch(`/api/products/${product.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!response.ok) setError('Gagal menyimpan.');
    setBusy('');
    onChanged();
  };

  const removeShot = async (url: string) => {
    setBusy('Menghapus…');
    await fetch(`/api/products/${product.id}/screenshots`, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) });
    setBusy('');
    onChanged();
  };

  const moveShot = (index: number, delta: number) => {
    const next = [...shots];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    void patch({ screenshots: next });
  };

  return (
    <div className="mt-3 space-y-3 rounded border border-slate-200 bg-white p-3">
      <div className="flex items-start gap-3">
        <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
          {product.icon ? <img src={product.icon} alt="" className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center text-xs text-slate-400">Ikon</div>}
        </div>
        <div className="text-xs text-slate-600">
          <div className="font-medium text-slate-800">Ikon produk</div>
          <div>Persegi, minimal 256×256 px.</div>
          <div className="mt-1.5 flex gap-2">
            <label className="cursor-pointer rounded border border-slate-300 bg-slate-50 px-2 py-1 hover:bg-slate-100">
              Pilih gambar
              <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { void upload('icon', e.target.files); e.target.value = ''; }} />
            </label>
            {product.icon && <button type="button" onClick={() => void patch({ icon: null })} className="rounded px-2 py-1 text-red-600 hover:bg-red-50">Hapus</button>}
          </div>
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-slate-800">Screenshot ({shots.length}/12)</span>
          <label className="cursor-pointer rounded border border-slate-300 bg-slate-50 px-2 py-1 text-slate-700 hover:bg-slate-100">
            Tambah
            <input type="file" multiple accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { void upload('screenshot', e.target.files); e.target.value = ''; }} />
          </label>
        </div>
        {shots.length > 0 && (
          <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
            {shots.map((url, index) => (
              <div key={url} className="w-36 shrink-0">
                <img src={url} alt="" className="aspect-video w-full rounded border border-slate-200 object-cover" />
                <div className="mt-1 flex justify-between text-[11px]">
                  <span className="space-x-1">
                    <button type="button" disabled={index === 0} onClick={() => moveShot(index, -1)} className="rounded px-1 hover:bg-slate-100 disabled:opacity-30">←</button>
                    <button type="button" disabled={index === shots.length - 1} onClick={() => moveShot(index, 1)} className="rounded px-1 hover:bg-slate-100 disabled:opacity-30">→</button>
                  </span>
                  <button type="button" onClick={() => void removeShot(url)} className="text-red-600 hover:underline">Hapus</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-xs text-slate-600">Tagline
          <input value={tagline} maxLength={120} onChange={(e) => setTagline(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-2 py-1 text-sm text-slate-800" />
        </label>
        <label className="text-xs text-slate-600">Penerbit
          <input value={publisher} maxLength={80} onChange={(e) => setPublisher(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-2 py-1 text-sm text-slate-800" />
        </label>
      </div>
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => void patch({ tagline, publisher })} className="rounded bg-slate-900 px-3 py-1 text-xs text-white">Simpan info</button>
        {busy && <span className="text-xs text-slate-500">{busy}</span>}
        {error && <span className="text-xs text-red-600">{error}</span>}
      </div>
    </div>
  );
}
