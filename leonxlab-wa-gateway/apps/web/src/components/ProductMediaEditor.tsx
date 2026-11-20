import React from 'react';

type Product = { id: string; name: string; icon?: string | null; screenshots?: string | string[] };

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

/** Admin editor for a product's store media: icon and screenshots. */
export function ProductMediaEditor({ product, onChanged }: { product: Product; onChanged: () => void }) {
  const [busy, setBusy] = React.useState('');
  const [error, setError] = React.useState('');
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
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, data: await readAsDataUrl(file) }),
      });
      if (!response.ok) setError((await response.json().catch(() => ({}))).error || `Upload gagal (HTTP ${response.status})`);
    }
    setBusy('');
    onChanged();
  };

  const patchShots = async (screenshots: string[]) => {
    setBusy('Menyimpan…');
    await fetch(`/api/products/${product.id}`, { method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ screenshots }) });
    setBusy('');
    onChanged();
  };

  const removeShot = async (url: string) => {
    setBusy('Menghapus…');
    await fetch(`/api/products/${product.id}/screenshots`, { method: 'DELETE', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) });
    setBusy('');
    onChanged();
  };

  const moveShot = (index: number, delta: number) => {
    const next = [...shots];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    void patchShots(next);
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-4">
        <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-[color:var(--line)] bg-[#f3f3f3]">
          {product.icon ? <img src={product.icon} alt="" className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center text-xs text-[color:var(--ink-3)]">Ikon</div>}
        </div>
        <div className="text-[13px]">
          <div className="font-semibold">Ikon</div>
          <div className="text-[color:var(--ink-2)]">Persegi, minimal 256×256 px, PNG/JPG/WEBP.</div>
          <label className="btn-outline mt-2 cursor-pointer">
            Ganti ikon
            <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { void upload('icon', e.target.files); e.target.value = ''; }} />
          </label>
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between text-[13px]">
          <span className="font-semibold">Screenshot ({shots.length}/12)</span>
          <label className="btn-outline cursor-pointer">
            Tambah screenshot
            <input type="file" multiple accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { void upload('screenshot', e.target.files); e.target.value = ''; }} />
          </label>
        </div>
        {shots.length === 0
          ? <p className="mt-2 text-[13px] text-[color:var(--ink-2)]">Belum ada screenshot. Rasio 16:9 terlihat paling baik di halaman produk.</p>
          : (
            <div className="mt-3 flex gap-3 overflow-x-auto pb-1">
              {shots.map((url, index) => (
                <div key={url} className="w-44 shrink-0">
                  <img src={url} alt="" className="aspect-video w-full rounded border border-[color:var(--line)] object-cover" />
                  <div className="mt-1 flex justify-between text-xs">
                    <span>
                      <button type="button" disabled={index === 0} onClick={() => moveShot(index, -1)} className="rounded px-1.5 hover:bg-black/[0.04] disabled:opacity-30">Kiri</button>
                      <button type="button" disabled={index === shots.length - 1} onClick={() => moveShot(index, 1)} className="rounded px-1.5 hover:bg-black/[0.04] disabled:opacity-30">Kanan</button>
                    </span>
                    <button type="button" onClick={() => void removeShot(url)} className="text-[#a4262c] hover:underline">Hapus</button>
                  </div>
                </div>
              ))}
            </div>
          )}
      </div>
      {(busy || error) && <p className={`text-[13px] ${error ? 'text-[#a4262c]' : 'text-[color:var(--ink-2)]'}`}>{error || busy}</p>}
    </div>
  );
}
