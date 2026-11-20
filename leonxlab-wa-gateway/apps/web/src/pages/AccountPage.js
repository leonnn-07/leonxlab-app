import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useCallback, useEffect, useState } from 'react';
import { AppIcon, CopyButton, SiteLayout, fileSizeLabel } from '../components/site';
import { OtpLogin } from '../components/OtpLogin';
import { DownloadDialog } from '../components/DownloadDialog';
const KIND_LABEL = {
    license: 'Kode lisensi',
    'license-manager': 'Account ID',
    releasehub: 'Project ID',
    app: 'Akses aplikasi',
};
const STATUS = {
    active: { text: 'Aktif', cls: 'bg-[#dff6dd] text-[#0f7b0f]' },
    expired: { text: 'Berakhir', cls: 'bg-[#fff4ce] text-[#8a5a00]' },
    revoked: { text: 'Dicabut', cls: 'bg-[#fde7e9] text-[#a4262c]' },
};
function EntitlementRow({ item }) {
    const action = item.kind === 'releasehub'
        ? { href: '/console/releasehub', label: 'Buka konsol' }
        : item.kind === 'license-manager' ? { href: '/docs/license-manager', label: 'Dokumentasi' } : null;
    return (_jsxs("li", { className: "flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[color:var(--line)] px-5 py-4 first:border-t-0", children: [_jsx(AppIcon, { product: { name: item.productName, icon: item.productIcon }, size: 40 }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsxs("div", { className: "flex flex-wrap items-center gap-2", children: [_jsx("span", { className: "font-semibold", children: item.productName }), item.title && _jsxs("span", { className: "text-[13px] text-[color:var(--ink-2)]", children: ["\u00B7 ", item.title] }), _jsx("span", { className: `rounded px-2 py-0.5 text-xs font-semibold ${STATUS[item.status].cls}`, children: STATUS[item.status].text })] }), _jsxs("div", { className: "mt-0.5 text-[13px] text-[color:var(--ink-2)]", children: [KIND_LABEL[item.kind], item.kind !== 'app' && _jsxs(_Fragment, { children: [": ", _jsx("span", { className: "font-mono text-[color:var(--ink)]", children: item.identifier })] }), ' · ', item.expiresAt ? `berlaku s.d. ${new Date(item.expiresAt).toLocaleDateString('id-ID', { dateStyle: 'medium' })}` : 'tanpa batas waktu', item.source === 'admin' && ' · dari LeonXLab'] })] }), _jsxs("div", { className: "flex gap-2", children: [item.kind !== 'app' && _jsx(CopyButton, { value: item.identifier }), item.orderId && item.kind !== 'app' && _jsx("a", { href: `/orders/${item.orderId}`, className: "btn-outline", children: "Detail" }), action && _jsx("a", { href: action.href, className: "btn-ghost", children: action.label })] })] }));
}
export function AccountPage() {
    const [user, setUser] = useState(undefined);
    const [items, setItems] = useState([]);
    const [downloads, setDownloads] = useState([]);
    const [name, setName] = useState('');
    const [saved, setSaved] = useState('');
    const [downloading, setDownloading] = useState(null);
    const load = useCallback(async () => {
        const response = await fetch('/api/auth/me', { credentials: 'include' });
        const data = response.ok ? await response.json() : null;
        if (!data?.user)
            return setUser(null);
        setUser(data.user);
        setName(data.user.name || '');
        const owned = await fetch('/api/customers/me/entitlements', { credentials: 'include' });
        const body = owned.ok ? await owned.json() : { items: [], downloads: [] };
        setItems(body.items || []);
        setDownloads(body.downloads || []);
    }, []);
    useEffect(() => { void load(); }, [load]);
    async function saveName() {
        const response = await fetch('/api/auth/me', { method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) });
        setSaved(response.ok ? 'Nama tersimpan' : 'Gagal menyimpan');
        window.setTimeout(() => setSaved(''), 2500);
    }
    async function logout() {
        await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
        localStorage.removeItem('leonxlab_phone');
        setUser(null);
    }
    const active = items.filter((i) => i.status === 'active');
    const inactive = items.filter((i) => i.status !== 'active');
    return (_jsxs(SiteLayout, { children: [_jsxs("div", { className: "container-page max-w-5xl py-8", children: [user === undefined && _jsx("div", { className: "h-40 animate-pulse rounded-lg bg-[#e6e6e6]" }), user === null && _jsx(OtpLogin, { title: "Masuk ke akun Anda", onDone: () => void load() }), user && (_jsxs(_Fragment, { children: [_jsxs("div", { className: "flex flex-wrap items-center justify-between gap-4", children: [_jsxs("div", { children: [_jsxs("h1", { className: "text-2xl font-semibold", children: ["Halo, ", user.name || 'Pelanggan'] }), _jsxs("p", { className: "text-[13px] text-[color:var(--ink-2)]", children: ["0", String(user.phone || '').replace(/\D/g, '').replace(/^62/, '')] })] }), _jsxs("div", { className: "flex gap-2", children: [_jsx("a", { href: "/organizations", className: "btn-outline", children: "Organisasi" }), user.isAdmin && _jsx("a", { href: "/admin", className: "btn-dark", children: "Dashboard admin" }), _jsx("button", { className: "btn-outline", onClick: () => void logout(), children: "Keluar" })] })] }), _jsxs("div", { className: "mt-6 grid gap-4 lg:grid-cols-[1fr_300px]", children: [_jsxs("div", { className: "min-w-0 space-y-4", children: [_jsxs("section", { className: "card overflow-hidden", children: [_jsxs("div", { className: "flex items-baseline justify-between border-b border-[color:var(--line)] px-5 py-4", children: [_jsx("h2", { className: "text-base font-semibold", children: "Lisensi saya" }), _jsxs("span", { className: "text-[13px] text-[color:var(--ink-2)]", children: [active.length, " aktif"] })] }), items.length === 0
                                                        ? _jsxs("p", { className: "px-5 py-6 text-[13px] text-[color:var(--ink-2)]", children: ["Belum ada lisensi, langganan, atau project. ", _jsx("a", { href: "/store", className: "link", children: "Lihat aplikasi" }), "."] })
                                                        : _jsx("ul", { children: [...active, ...inactive].map((item) => _jsx(EntitlementRow, { item: item }, item.id)) })] }), downloads.length > 0 && (_jsxs("section", { className: "card overflow-hidden", children: [_jsx("h2", { className: "border-b border-[color:var(--line)] px-5 py-4 text-base font-semibold", children: "Unduhan" }), _jsx("ul", { children: downloads.map((app) => (_jsxs("li", { className: "flex items-center gap-4 border-t border-[color:var(--line)] px-5 py-4 first:border-t-0", children: [_jsx(AppIcon, { product: app, size: 40 }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("div", { className: "font-semibold", children: app.name }), _jsx("div", { className: "text-[13px] text-[color:var(--ink-2)]", children: [app.version && `Versi ${app.version}`, fileSizeLabel(app.fileSize), app.requiresPassword && 'butuh password'].filter(Boolean).join(' · ') })] }), _jsx("button", { type: "button", className: "btn-primary", onClick: () => setDownloading(app), children: "Unduh" })] }, app.slug))) })] }))] }), _jsxs("div", { className: "space-y-4", children: [_jsxs("section", { className: "card p-5", children: [_jsx("h2", { className: "text-base font-semibold", children: "Profil" }), _jsx("label", { className: "label mt-4", htmlFor: "acc-name", children: "Nama" }), _jsx("input", { id: "acc-name", className: "input", value: name, onChange: (e) => setName(e.target.value) }), _jsx("button", { className: "btn-primary mt-3 w-full", disabled: !name.trim(), onClick: () => void saveName(), children: "Simpan" }), saved && _jsx("p", { className: "mt-2 text-center text-[13px] text-[color:var(--ink-2)]", children: saved })] }), _jsxs("a", { href: "/orders", className: "card card-hover block p-5", children: [_jsx("div", { className: "font-semibold", children: "Riwayat pesanan" }), _jsx("div", { className: "text-[13px] text-[color:var(--ink-2)]", children: "Status pembayaran dan kode lisensi" })] })] })] })] }))] }), downloading && _jsx(DownloadDialog, { app: { slug: downloading.slug, name: downloading.name, icon: downloading.icon, download: downloading }, onClose: () => setDownloading(null) })] }));
}
