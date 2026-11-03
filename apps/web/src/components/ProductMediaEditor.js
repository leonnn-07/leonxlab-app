import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import React from 'react';
function parseShots(value) {
    if (Array.isArray(value))
        return value;
    try {
        const parsed = JSON.parse(value || '[]');
        return Array.isArray(parsed) ? parsed : [];
    }
    catch {
        return [];
    }
}
function readAsDataUrl(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
    });
}
/** Admin editor for a product's store media: icon and screenshots. */
export function ProductMediaEditor({ product, onChanged }) {
    const [busy, setBusy] = React.useState('');
    const [error, setError] = React.useState('');
    const shots = parseShots(product.screenshots);
    const upload = async (kind, files) => {
        if (!files?.length)
            return;
        setError('');
        for (const file of Array.from(files)) {
            if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
                setError('Gunakan PNG, JPG atau WEBP.');
                continue;
            }
            if (file.size > 5 * 1024 * 1024) {
                setError(`${file.name} lebih dari 5 MB.`);
                continue;
            }
            setBusy(kind === 'icon' ? 'Mengunggah ikon…' : `Mengunggah ${file.name}…`);
            const response = await fetch(`/api/products/${product.id}/media`, {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ kind, data: await readAsDataUrl(file) }),
            });
            if (!response.ok)
                setError((await response.json().catch(() => ({}))).error || `Upload gagal (HTTP ${response.status})`);
        }
        setBusy('');
        onChanged();
    };
    const patchShots = async (screenshots) => {
        setBusy('Menyimpan…');
        await fetch(`/api/products/${product.id}`, { method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ screenshots }) });
        setBusy('');
        onChanged();
    };
    const removeShot = async (url) => {
        setBusy('Menghapus…');
        await fetch(`/api/products/${product.id}/screenshots`, { method: 'DELETE', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) });
        setBusy('');
        onChanged();
    };
    const moveShot = (index, delta) => {
        const next = [...shots];
        const target = index + delta;
        if (target < 0 || target >= next.length)
            return;
        [next[index], next[target]] = [next[target], next[index]];
        void patchShots(next);
    };
    return (_jsxs("div", { className: "space-y-5", children: [_jsxs("div", { className: "flex items-center gap-4", children: [_jsx("div", { className: "h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-[color:var(--line)] bg-[#f3f3f3]", children: product.icon ? _jsx("img", { src: product.icon, alt: "", className: "h-full w-full object-cover" }) : _jsx("div", { className: "grid h-full place-items-center text-xs text-[color:var(--ink-3)]", children: "Ikon" }) }), _jsxs("div", { className: "text-[13px]", children: [_jsx("div", { className: "font-semibold", children: "Ikon" }), _jsx("div", { className: "text-[color:var(--ink-2)]", children: "Persegi, minimal 256\u00D7256 px, PNG/JPG/WEBP." }), _jsxs("label", { className: "btn-outline mt-2 cursor-pointer", children: ["Ganti ikon", _jsx("input", { type: "file", accept: "image/png,image/jpeg,image/webp", className: "hidden", onChange: (e) => { void upload('icon', e.target.files); e.target.value = ''; } })] })] })] }), _jsxs("div", { children: [_jsxs("div", { className: "flex items-center justify-between text-[13px]", children: [_jsxs("span", { className: "font-semibold", children: ["Screenshot (", shots.length, "/12)"] }), _jsxs("label", { className: "btn-outline cursor-pointer", children: ["Tambah screenshot", _jsx("input", { type: "file", multiple: true, accept: "image/png,image/jpeg,image/webp", className: "hidden", onChange: (e) => { void upload('screenshot', e.target.files); e.target.value = ''; } })] })] }), shots.length === 0
                        ? _jsx("p", { className: "mt-2 text-[13px] text-[color:var(--ink-2)]", children: "Belum ada screenshot. Rasio 16:9 terlihat paling baik di halaman produk." })
                        : (_jsx("div", { className: "mt-3 flex gap-3 overflow-x-auto pb-1", children: shots.map((url, index) => (_jsxs("div", { className: "w-44 shrink-0", children: [_jsx("img", { src: url, alt: "", className: "aspect-video w-full rounded border border-[color:var(--line)] object-cover" }), _jsxs("div", { className: "mt-1 flex justify-between text-xs", children: [_jsxs("span", { children: [_jsx("button", { type: "button", disabled: index === 0, onClick: () => moveShot(index, -1), className: "rounded px-1.5 hover:bg-black/[0.04] disabled:opacity-30", children: "Kiri" }), _jsx("button", { type: "button", disabled: index === shots.length - 1, onClick: () => moveShot(index, 1), className: "rounded px-1.5 hover:bg-black/[0.04] disabled:opacity-30", children: "Kanan" })] }), _jsx("button", { type: "button", onClick: () => void removeShot(url), className: "text-[#a4262c] hover:underline", children: "Hapus" })] })] }, url))) }))] }), (busy || error) && _jsx("p", { className: `text-[13px] ${error ? 'text-[#a4262c]' : 'text-[color:var(--ink-2)]'}`, children: error || busy })] }));
}
