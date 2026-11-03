import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useCallback, useEffect, useState } from 'react';
import { fileSizeLabel } from '../../components/site';
import { Field, Notice, adminFetch, dateTime } from './shared';
function putWithProgress(url, file, headers, onProgress) {
    return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('PUT', url);
        xhr.withCredentials = url.startsWith('/');
        for (const [name, value] of Object.entries(headers))
            xhr.setRequestHeader(name, value);
        xhr.upload.onprogress = (event) => { if (event.lengthComputable)
            onProgress(event.loaded / event.total); };
        xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Unggah gagal (HTTP ${xhr.status}) ${xhr.responseText.slice(0, 160)}`)));
        xhr.onerror = () => reject(new Error('Koneksi terputus saat mengunggah'));
        xhr.send(file);
    });
}
/** Installer for a store app: stored privately (or fetched from GitHub by the server), password and access rules. */
export function AppFileEditor({ productId }) {
    const [download, setDownload] = useState(null);
    const [version, setVersion] = useState('');
    const [url, setUrl] = useState('');
    const [password, setPassword] = useState('');
    const [progress, setProgress] = useState(null);
    const [message, setMessage] = useState({ text: '', tone: 'info' });
    const load = useCallback(async () => {
        const body = await adminFetch(`/api/admin/apps/${productId}`);
        setDownload(body.download);
        setVersion(body.download?.version || '');
    }, [productId]);
    useEffect(() => { void load(); }, [load]);
    const done = (text) => { setMessage({ text, tone: 'success' }); void load(); };
    const fail = (error) => setMessage({ text: error instanceof Error ? error.message : 'Gagal', tone: 'error' });
    async function upload(file) {
        if (!file)
            return;
        setMessage({ text: '', tone: 'info' });
        try {
            setProgress(0);
            const prepared = await adminFetch(`/api/admin/apps/${productId}/upload-url`, { method: 'POST', json: { fileName: file.name } });
            if (prepared.uploadUrl) {
                await putWithProgress(prepared.uploadUrl, file, { 'Content-Type': 'application/octet-stream' }, setProgress);
                await adminFetch(`/api/admin/apps/${productId}/complete`, { method: 'POST', json: { objectPath: prepared.objectPath, fileName: prepared.fileName, version } });
            }
            else {
                await putWithProgress(`/api/admin/apps/${productId}/file?fileName=${encodeURIComponent(file.name)}&version=${encodeURIComponent(version)}`, file, { 'Content-Type': 'application/octet-stream' }, setProgress);
            }
            done('Installer terunggah.');
        }
        catch (error) {
            fail(error);
        }
        finally {
            setProgress(null);
        }
    }
    async function setSource() {
        try {
            await adminFetch(`/api/admin/apps/${productId}/source-url`, { method: 'POST', json: { url: url.trim(), version } });
            setUrl('');
            done('Sumber file disimpan.');
        }
        catch (error) {
            fail(error);
        }
    }
    async function saveSettings(patch, text) {
        try {
            await adminFetch(`/api/admin/apps/${productId}`, { method: 'PATCH', json: patch });
            done(text);
        }
        catch (error) {
            fail(error);
        }
    }
    async function remove() {
        if (!window.confirm('Hapus installer aplikasi ini? Pengguna tidak bisa mengunduh sampai file baru dipasang.'))
            return;
        try {
            await adminFetch(`/api/admin/apps/${productId}/file`, { method: 'DELETE' });
            done('Installer dihapus.');
        }
        catch (error) {
            fail(error);
        }
    }
    const hasFile = Boolean(download?.sourceType);
    return (_jsxs("div", { className: "space-y-5", children: [_jsx("div", { className: "rounded border border-[color:var(--line)] bg-[#f9f9f9] p-4 text-[13px]", children: hasFile ? (_jsxs("div", { className: "flex flex-wrap items-center justify-between gap-3", children: [_jsxs("div", { children: [_jsx("div", { className: "font-semibold", children: download.fileName }), _jsx("div", { className: "text-[color:var(--ink-2)]", children: [download.version && `Versi ${download.version}`, fileSizeLabel(download.fileSize), download.sourceType === 'url' ? 'dari URL (disembunyikan dari pengguna)' : 'storage privat', `${download.downloads}× diunduh`, `diubah ${dateTime(download.updatedAt)}`].filter(Boolean).join(' · ') })] }), _jsx("button", { type: "button", className: "btn-ghost text-[#a4262c]", onClick: () => void remove(), children: "Hapus file" })] })) : _jsx("span", { className: "text-[color:var(--ink-2)]", children: "Belum ada installer. Produk ini belum bisa diunduh." }) }), _jsxs("div", { className: "grid gap-4 sm:grid-cols-[160px_1fr]", children: [_jsx(Field, { label: "Versi", children: _jsx("input", { className: "input", value: version, onChange: (e) => setVersion(e.target.value), placeholder: "2.0.0" }) }), _jsxs("div", { children: [_jsx("span", { className: "label", children: "Unggah installer" }), _jsxs("div", { className: "flex flex-wrap items-center gap-2", children: [_jsxs("label", { className: "btn-outline cursor-pointer", children: ["Pilih file", _jsx("input", { type: "file", className: "hidden", accept: ".exe,.msi,.msix,.appx,.zip,.7z,.dmg,.pkg,.deb,.rpm,.AppImage", disabled: progress !== null, onChange: (e) => { void upload(e.target.files?.[0]); e.target.value = ''; } })] }), hasFile && _jsx("button", { type: "button", className: "btn-ghost", onClick: () => void saveSettings({ version }, 'Versi disimpan.'), children: "Simpan versi saja" })] }), progress !== null && (_jsxs("div", { className: "mt-2", children: [_jsx("div", { className: "h-1 overflow-hidden rounded-full bg-[#e0e0e0]", children: _jsx("div", { className: "h-full bg-[color:var(--accent)] transition-all", style: { width: `${Math.round(progress * 100)}%` } }) }), _jsxs("div", { className: "mt-1 text-xs text-[color:var(--ink-2)]", children: ["Mengunggah ", Math.round(progress * 100), "%"] })] })), _jsx("p", { className: "mt-1 text-xs text-[color:var(--ink-2)]", children: "Batas ukuran mengikuti paket Supabase (50 MB di paket gratis). Untuk file lebih besar pakai GitHub Release di bawah." })] })] }), _jsx(Field, { label: "Atau ambil dari GitHub Release / URL", hint: "Contoh https://github.com/akun/repo/releases/download/v2.0.0/Setup.exe. Repo boleh private bila GITHUB_TOKEN terpasang di server. Link ini tidak pernah terlihat oleh pengguna.", children: _jsxs("div", { className: "flex gap-2", children: [_jsx("input", { className: "input", value: url, onChange: (e) => setUrl(e.target.value), placeholder: "https://github.com/\u2026/releases/download/\u2026" }), _jsx("button", { type: "button", className: "btn-outline shrink-0", disabled: !url.trim().startsWith('https://'), onClick: () => void setSource(), children: "Simpan" })] }) }), _jsxs("div", { className: "grid gap-4 border-t border-[color:var(--line)] pt-5 sm:grid-cols-2", children: [_jsx(Field, { label: "Siapa yang boleh mengunduh", children: _jsxs("select", { className: "input", value: download?.access || 'login', onChange: (e) => void saveSettings({ access: e.target.value }, 'Akses disimpan.'), children: [_jsx("option", { value: "login", children: "Semua pengguna yang sudah masuk" }), _jsx("option", { value: "granted", children: "Hanya pengguna yang di-assign" })] }) }), _jsx(Field, { label: "Password instalasi", hint: download?.hasPassword ? 'Password aktif. Isi untuk mengganti.' : 'Kosong = tanpa password.', children: _jsxs("div", { className: "flex gap-2", children: [_jsx("input", { className: "input", type: "text", autoComplete: "off", value: password, onChange: (e) => setPassword(e.target.value), placeholder: download?.hasPassword ? '••••••' : 'Minimal 4 karakter' }), _jsx("button", { type: "button", className: "btn-outline shrink-0", disabled: password.length < 4, onClick: () => { void saveSettings({ password }, 'Password disimpan.'); setPassword(''); }, children: "Simpan" }), download?.hasPassword && _jsx("button", { type: "button", className: "btn-ghost shrink-0", onClick: () => void saveSettings({ password: null }, 'Password dihapus.'), children: "Hapus" })] }) })] }), _jsx(Notice, { text: message.text, tone: message.tone })] }));
}
