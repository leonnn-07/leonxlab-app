import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useCallback, useEffect, useState } from 'react';
import { CopyButton, SiteLayout } from '../components/site';
const KEY_STORAGE = 'releasehub_api_key';
const NOTE_TYPES = ['added', 'changed', 'fixed', 'removed', 'security'];
const NOTE_LABEL = { added: 'Baru', changed: 'Diubah', fixed: 'Perbaikan', removed: 'Dihapus', security: 'Keamanan' };
const size = (bytes) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
const date = (iso) => (iso ? new Date(iso).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : '–');
const sameNotes = (actual, expected) => JSON.stringify(actual) === JSON.stringify(expected);
function readKey() {
    try {
        return sessionStorage.getItem(KEY_STORAGE) || '';
    }
    catch {
        return '';
    }
}
async function sha256Hex(file) {
    const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
    return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}
function putWithProgress(url, file, headers, onProgress) {
    return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('PUT', url);
        for (const [name, value] of Object.entries(headers))
            xhr.setRequestHeader(name, value);
        xhr.upload.onprogress = (event) => { if (event.lengthComputable)
            onProgress(event.loaded / event.total); };
        xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Unggah gagal (HTTP ${xhr.status}) ${xhr.responseText.slice(0, 160)}`)));
        xhr.onerror = () => reject(new Error('Koneksi terputus saat mengunggah'));
        xhr.send(file);
    });
}
function NotesEditor({ notes, onChange }) {
    const update = (i, patch) => onChange(notes.map((n, j) => (j === i ? { ...n, ...patch } : n)));
    return (_jsxs("div", { className: "space-y-2", children: [notes.map((note, i) => (_jsxs("div", { className: "flex gap-2", children: [_jsx("select", { value: note.type, onChange: (e) => update(i, { type: e.target.value }), className: "input w-32 shrink-0", children: NOTE_TYPES.map((t) => _jsx("option", { value: t, children: NOTE_LABEL[t] }, t)) }), _jsx("input", { value: note.text, maxLength: 500, onChange: (e) => update(i, { text: e.target.value }), placeholder: "Apa yang berubah", className: "input" }), _jsx("button", { type: "button", onClick: () => onChange(notes.filter((_, j) => j !== i)), className: "btn-ghost shrink-0 px-2 text-[#a4262c]", children: "Hapus" })] }, i))), _jsx("button", { type: "button", onClick: () => onChange([...notes, { type: 'added', text: '' }]), className: "btn-outline", children: "Tambah baris" })] }));
}
function VersionRow({ v, apiKey, onChanged }) {
    const [open, setOpen] = useState(v.status === 'draft' && !v.file);
    const [progress, setProgress] = useState(null);
    const [message, setMessage] = useState('');
    const [notes, setNotes] = useState(v.notes);
    const [silentArgs, setSilentArgs] = useState(v.file?.silentArgs ?? '');
    const [mandatory, setMandatory] = useState(v.mandatory);
    const [linkUrl, setLinkUrl] = useState('');
    const [linkSha, setLinkSha] = useState('');
    const auth = { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' };
    const base = `/api/rh/v1/project/versions/${encodeURIComponent(v.version)}`;
    async function call(path, init = {}) {
        const response = await fetch(`${base}${path}`, { ...init, headers: auth });
        const body = await response.json().catch(() => ({}));
        if (!response.ok)
            throw new Error(body.message || body.error || `HTTP ${response.status}`);
        return body;
    }
    async function upload(file) {
        if (!file)
            return;
        setMessage('');
        try {
            setProgress(0);
            const prepared = await call('/upload-url', { method: 'POST', body: JSON.stringify({ fileName: file.name }) });
            if (file.size > prepared.maxBytes)
                throw new Error(`File melebihi ${size(prepared.maxBytes)}`);
            const checksum = sha256Hex(file);
            const target = prepared.upload.url;
            const direct = target.startsWith('/api/');
            await putWithProgress(target, file, direct ? { Authorization: `Bearer ${apiKey}` } : { 'Content-Type': 'application/octet-stream' }, setProgress);
            await call('/complete', { method: 'POST', body: JSON.stringify({ sha256: await checksum }) });
            setMessage('File terunggah.');
            onChanged();
        }
        catch (error) {
            setMessage(error instanceof Error ? error.message : 'Unggah gagal');
        }
        finally {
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
        }
        catch (error) {
            setMessage(error instanceof Error ? error.message : 'Gagal menautkan');
        }
    }
    async function act(label, fn) {
        setMessage('');
        try {
            await fn();
            setMessage(label);
            onChanged();
        }
        catch (error) {
            setMessage(error instanceof Error ? error.message : 'Gagal');
        }
    }
    return (_jsxs("li", { className: "border-t border-[color:var(--line)] first:border-t-0", children: [_jsxs("button", { type: "button", onClick: () => setOpen(!open), className: "flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-left hover:bg-[#f9f9f9]", children: [_jsx("span", { className: "font-mono font-semibold", children: v.version }), _jsx("span", { className: "text-[13px] text-[color:var(--ink-2)]", children: v.channel }), _jsx("span", { className: `rounded px-2 py-0.5 text-xs font-semibold ${v.status === 'published' ? 'bg-[#dff6dd] text-[#0f7b0f]' : 'bg-[#ebebeb] text-[color:var(--ink-2)]'}`, children: v.status === 'published' ? 'Dipublikasikan' : 'Draft' }), v.mandatory && _jsx("span", { className: "text-xs font-semibold text-[#8a5a00]", children: "Wajib" }), _jsx("span", { className: "ml-auto text-[13px] text-[color:var(--ink-2)]", children: v.file ? `${v.file.name} · ${size(v.file.size)}` : 'Belum ada file' })] }), open && (_jsxs("div", { className: "space-y-4 bg-[#fafafa] px-5 pb-5 pt-2", children: [_jsxs("div", { children: [_jsx("div", { className: "label", children: "Catatan perubahan" }), v.status === 'draft' ? _jsx(NotesEditor, { notes: notes, onChange: setNotes }) : (_jsxs("ul", { className: "list-disc pl-5 text-[13px]", children: [v.notes.map((n, i) => _jsxs("li", { children: [_jsxs("b", { children: [NOTE_LABEL[n.type], ":"] }), " ", n.text] }, i)), !v.notes.length && _jsx("li", { children: "Tidak ada catatan" })] }))] }), v.status === 'draft' && (_jsxs("div", { className: "grid gap-3 sm:grid-cols-2", children: [_jsxs("div", { children: [_jsx("label", { className: "label", children: "Argumen silent install" }), _jsx("input", { value: silentArgs, onChange: (e) => setSilentArgs(e.target.value), placeholder: "/S", className: "input font-mono" })] }), _jsxs("label", { className: "flex items-end gap-2 pb-2 text-sm", children: [_jsx("input", { type: "checkbox", checked: mandatory, onChange: (e) => setMandatory(e.target.checked), className: "h-4 w-4 accent-[#005fb8]" }), " Update wajib"] })] })), _jsxs("div", { children: [_jsx("div", { className: "label", children: "Installer" }), v.file && (_jsxs("div", { className: "mb-2 space-y-1 text-[13px]", children: [_jsxs("div", { className: "flex flex-wrap items-center gap-2", children: [_jsx("a", { href: v.file.url, className: "link break-all", children: v.file.name }), _jsxs("span", { className: "text-[color:var(--ink-2)]", children: [v.file.size ? size(v.file.size) : 'ukuran tidak diketahui', " \u00B7 ", v.file.source === 'r2' ? 'R2 privat' : 'perlu migrasi'] })] }), v.file.sha256 && _jsxs("div", { className: "break-all font-mono text-xs text-[color:var(--ink-2)]", children: ["SHA-256 ", v.file.sha256] })] })), v.status === 'draft' && (_jsxs("label", { className: "btn-outline cursor-pointer", children: [v.file ? 'Ganti file' : 'Pilih installer', _jsx("input", { type: "file", className: "hidden", accept: ".exe,.msi,.msix,.appx,.dmg,.pkg,.deb,.rpm,.AppImage,.zip", onChange: (e) => { void upload(e.target.files?.[0]); e.target.value = ''; }, disabled: progress !== null })] })), v.status === 'draft' && (_jsxs("div", { className: "mt-3 rounded border border-[color:var(--line)] bg-white p-3", children: [_jsx("div", { className: "text-[13px] font-semibold", children: "Atau tautkan dari GitHub Release" }), _jsx("p", { className: "text-xs text-[color:var(--ink-2)]", children: "Aset GitHub Release akan disalin ke bucket R2 privat. Link updater hanya dibuat saat diminta dan tidak membagikan URL GitHub." }), _jsxs("div", { className: "mt-2 flex flex-wrap gap-2", children: [_jsx("input", { value: linkUrl, onChange: (e) => setLinkUrl(e.target.value), placeholder: "https://github.com/\u2026/releases/download/\u2026", className: "input min-w-0 flex-1" }), _jsx("input", { value: linkSha, onChange: (e) => setLinkSha(e.target.value), placeholder: "SHA-256 (opsional)", className: "input w-48 font-mono" }), _jsx("button", { type: "button", className: "btn-outline", disabled: !linkUrl.trim().startsWith('https://'), onClick: () => void linkFile(), children: "Tautkan" })] })] })), progress !== null && (_jsxs("div", { className: "mt-2", children: [_jsx("div", { className: "h-1 overflow-hidden rounded-full bg-[#e0e0e0]", children: _jsx("div", { className: "h-full bg-[color:var(--accent)] transition-all", style: { width: `${Math.round(progress * 100)}%` } }) }), _jsxs("div", { className: "mt-1 text-xs text-[color:var(--ink-2)]", children: ["Mengunggah ", Math.round(progress * 100), "%"] })] }))] }), _jsxs("div", { className: "flex flex-wrap gap-2 border-t border-[color:var(--line)] pt-4", children: [v.status === 'draft' && _jsx("button", { type: "button", className: "btn-outline", onClick: () => void act('Tersimpan.', () => call('', { method: 'PATCH', body: JSON.stringify({ notes: notes.filter((n) => n.text.trim()), silentArgs, mandatory }) })), children: "Simpan" }), v.status === 'draft' && _jsx("button", { type: "button", className: "btn-primary", disabled: !v.file, onClick: () => void act('Dipublikasikan.', async () => {
                                    const releaseNotes = notes.map((note) => ({ ...note, text: note.text.trim() })).filter((note) => note.text);
                                    if (!releaseNotes.length)
                                        throw new Error('Tambahkan minimal satu catatan perubahan sebelum publikasi.');
                                    const saved = await call('', { method: 'PATCH', body: JSON.stringify({ notes: releaseNotes, silentArgs, mandatory }) });
                                    if (!sameNotes(saved.version?.notes, releaseNotes))
                                        throw new Error('Catatan perubahan belum tersimpan. Versi belum dipublikasikan.');
                                    const published = await call('/publish', {
                                        method: 'POST',
                                        body: JSON.stringify({ notes: releaseNotes, silentArgs, mandatory }),
                                    });
                                    if (!sameNotes(published.version?.notes, releaseNotes)) {
                                        onChanged();
                                        throw new Error('Versi terbit, tetapi catatan perubahan tidak cocok. Periksa respons API sebelum mencoba lagi.');
                                    }
                                }), children: "Publikasikan" }), v.status === 'published' && _jsx("button", { type: "button", className: "btn-outline", onClick: () => void act('Dikembalikan ke draft.', () => call('/unpublish', { method: 'POST' })), children: "Batalkan publikasi" }), _jsx("button", { type: "button", className: "btn-ghost ml-auto text-[#a4262c]", onClick: () => { if (window.confirm(`Hapus versi ${v.version} beserta file-nya?`))
                                    void act('Dihapus.', () => call('', { method: 'DELETE' })); }, children: "Hapus versi" })] }), message && _jsx("p", { className: "text-[13px]", children: message })] }))] }));
}
export function ReleaseHubConsolePage() {
    const [apiKey, setApiKey] = useState(readKey);
    const [keyInput, setKeyInput] = useState('');
    const [project, setProject] = useState(null);
    const [versions, setVersions] = useState([]);
    const [deliveries, setDeliveries] = useState([]);
    const [error, setError] = useState('');
    const [newVersion, setNewVersion] = useState({ version: '', channel: 'stable' });
    const [webhook, setWebhook] = useState('');
    const [message, setMessage] = useState('');
    const load = useCallback(async (key = apiKey) => {
        if (!key)
            return;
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
    function signIn(event) {
        event.preventDefault();
        const key = keyInput.trim();
        try {
            sessionStorage.setItem(KEY_STORAGE, key);
        }
        catch { /* private mode */ }
        setApiKey(key);
    }
    function signOut() {
        try {
            sessionStorage.removeItem(KEY_STORAGE);
        }
        catch { /* ignore */ }
        setApiKey('');
        setProject(null);
    }
    async function manage(path, init) {
        const response = await fetch(`/api/rh/v1/project${path}`, { ...init, headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' } });
        const body = await response.json().catch(() => ({}));
        if (!response.ok)
            throw new Error(body.message || body.error || `HTTP ${response.status}`);
        return body;
    }
    async function createVersion(event) {
        event.preventDefault();
        setMessage('');
        try {
            await manage('/versions', { method: 'POST', body: JSON.stringify({ version: newVersion.version.trim(), channel: newVersion.channel.trim() || 'stable' }) });
            setNewVersion({ version: '', channel: newVersion.channel });
            await load();
        }
        catch (createError) {
            setMessage(createError instanceof Error ? createError.message : 'Gagal');
        }
    }
    async function saveWebhook(test = false) {
        setMessage('');
        try {
            if (!test) {
                await manage('', { method: 'PATCH', body: JSON.stringify({ webhookUrl: webhook.trim() || null }) });
                setMessage('Webhook tersimpan.');
            }
            else {
                const result = await manage('/webhook/test', { method: 'POST' });
                setMessage(result.delivered ? `Webhook terkirim (HTTP ${result.status}).` : `Webhook gagal: ${result.error}`);
            }
            await load();
        }
        catch (saveError) {
            setMessage(saveError instanceof Error ? saveError.message : 'Gagal');
        }
    }
    if (!apiKey || !project) {
        return (_jsx(SiteLayout, { children: _jsx("div", { className: "container-page max-w-md py-16", children: _jsxs("form", { onSubmit: signIn, className: "card p-6", children: [_jsx("h1", { className: "text-xl font-semibold", children: "Konsol ReleaseHub" }), _jsx("p", { className: "mt-1 text-[13px] text-[color:var(--ink-2)]", children: "Masuk dengan API key project. API key ada di halaman pesanan ReleaseHub Anda." }), _jsx("label", { className: "label mt-5", htmlFor: "rh-key", children: "API key" }), _jsx("input", { id: "rh-key", value: keyInput, onChange: (e) => setKeyInput(e.target.value), placeholder: "rhk_live_\u2026", className: "input font-mono", autoComplete: "off" }), error && _jsx("p", { className: "mt-3 text-[13px] text-[#a4262c]", children: error }), _jsx("button", { type: "submit", className: "btn-primary mt-4 w-full", disabled: !keyInput.trim().startsWith('rhk_'), children: "Masuk" }), _jsxs("p", { className: "mt-4 text-[13px] text-[color:var(--ink-2)]", children: ["Belum punya project? ", _jsx("a", { href: "/products/releasehub", className: "link", children: "Berlangganan ReleaseHub" }), "."] })] }) }) }));
    }
    const checkUrl = `${window.location.origin}/api/rh/v1/projects/${project.projectId}/latest?current=1.0.0`;
    return (_jsx(SiteLayout, { children: _jsxs("div", { className: "container-page py-8", children: [_jsxs("div", { className: "flex flex-wrap items-start justify-between gap-4", children: [_jsxs("div", { children: [_jsx("div", { className: "eyebrow", children: "ReleaseHub" }), _jsx("h1", { className: "text-2xl font-semibold", children: project.name }), _jsxs("div", { className: "mt-1 text-[13px] text-[color:var(--ink-2)]", children: [_jsx("span", { className: "font-mono", children: project.projectId }), " \u00B7 ", project.status === 'active' ? 'Aktif' : 'Berakhir', " hingga ", new Date(project.expiresAt).toLocaleDateString('id-ID', { dateStyle: 'long' })] })] }), _jsxs("div", { className: "flex gap-2", children: [_jsx("a", { href: "/docs/releasehub", className: "btn-outline", children: "Dokumentasi" }), _jsx("button", { type: "button", onClick: signOut, className: "btn-ghost", children: "Keluar" })] })] }), _jsxs("div", { className: "mt-6 grid gap-4 lg:grid-cols-[1fr_340px]", children: [_jsxs("section", { className: "card overflow-hidden", children: [_jsxs("div", { className: "flex flex-wrap items-center justify-between gap-3 border-b border-[color:var(--line)] p-5", children: [_jsx("h2", { className: "text-base font-semibold", children: "Versi" }), _jsxs("form", { onSubmit: (e) => void createVersion(e), className: "flex flex-wrap gap-2", children: [_jsx("input", { value: newVersion.version, onChange: (e) => setNewVersion({ ...newVersion, version: e.target.value }), placeholder: "1.2.0", className: "input w-28 font-mono" }), _jsx("input", { value: newVersion.channel, onChange: (e) => setNewVersion({ ...newVersion, channel: e.target.value }), placeholder: "stable", className: "input w-24" }), _jsx("button", { type: "submit", className: "btn-primary", disabled: !newVersion.version.trim(), children: "Buat versi" })] })] }), message && _jsx("p", { className: "border-b border-[color:var(--line)] bg-[#f9f9f9] px-5 py-2 text-[13px]", children: message }), versions.length === 0
                                    ? _jsx("p", { className: "p-5 text-[13px] text-[color:var(--ink-2)]", children: "Belum ada versi. Buat versi pertama, unggah installer, lalu publikasikan." })
                                    : _jsx("ul", { children: versions.map((v) => _jsx(VersionRow, { v: v, apiKey: apiKey, onChanged: () => void load() }, v.version)) })] }), _jsxs("div", { className: "space-y-4", children: [_jsxs("section", { className: "card p-5", children: [_jsx("h2", { className: "text-base font-semibold", children: "Endpoint cek update" }), _jsxs("p", { className: "mt-1 text-[13px] text-[color:var(--ink-2)]", children: ["Panggil dari aplikasi Anda. Ganti ", _jsx("code", { children: "current" }), " dengan versi terpasang."] }), _jsx("div", { className: "mt-3 break-all rounded bg-[#f9f9f9] p-2 font-mono text-xs", children: checkUrl }), _jsx("div", { className: "mt-2", children: _jsx(CopyButton, { value: checkUrl, label: "Salin URL" }) })] }), _jsxs("section", { className: "card p-5", children: [_jsx("h2", { className: "text-base font-semibold", children: "Webhook" }), _jsx("p", { className: "mt-1 text-[13px] text-[color:var(--ink-2)]", children: "Dikirim saat versi dipublikasikan, ditandatangani dengan webhook secret." }), _jsx("input", { value: webhook, onChange: (e) => setWebhook(e.target.value), placeholder: "https://api.contoh.com/releasehub", className: "input mt-3" }), _jsxs("div", { className: "mt-2 flex gap-2", children: [_jsx("button", { type: "button", className: "btn-primary", onClick: () => void saveWebhook(), children: "Simpan" }), _jsx("button", { type: "button", className: "btn-outline", disabled: !project.webhookUrl, onClick: () => void saveWebhook(true), children: "Kirim tes" })] }), deliveries.length > 0 && (_jsx("ul", { className: "mt-4 space-y-1.5 border-t border-[color:var(--line)] pt-3 text-xs", children: deliveries.slice(0, 6).map((d) => (_jsxs("li", { className: "flex justify-between gap-2", children: [_jsx("span", { className: "font-mono", children: d.version }), _jsx("span", { className: d.error ? 'text-[#a4262c]' : 'text-[#0f7b0f]', children: d.error ? d.error : `HTTP ${d.status}` }), _jsx("span", { className: "text-[color:var(--ink-2)]", children: date(d.createdAt) })] }, d.createdAt + d.version))) }))] })] })] })] }) }));
}
