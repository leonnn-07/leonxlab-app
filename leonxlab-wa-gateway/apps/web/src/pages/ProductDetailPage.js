import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AppIcon, SiteLayout, fileSizeLabel, isSubscription, localPhone, normalizeProduct, rupiah, useSiteConfig } from '../components/site';
import { DownloadDialog } from '../components/DownloadDialog';
function normalizeWA(raw) {
    const d = String(raw).replace(/\D/g, '');
    if (d.startsWith('62'))
        return d;
    if (d.startsWith('0'))
        return `62${d.slice(1)}`;
    if (d.startsWith('8'))
        return `62${d}`;
    return d;
}
const COPY = {
    donasix3: {
        title: 'Nama acara',
        titlePlaceholder: 'Makan Malam Jamuan Penggalangan Dana',
        org: 'Penyelenggara',
        orgPlaceholder: 'Panitia Pembangunan',
        deliver: ['Kode lisensi 20 karakter untuk aplikasi Fabiola', 'Aktif di 3 perangkat (Output dan cadangan)', 'Kode offline untuk PC tanpa internet', 'Input App multi-operator di leonxlab.app/input'],
        sent: 'Kode lisensi dikirim ke nomor ini',
    },
    'license-manager': {
        title: 'Nama aplikasi atau bisnis',
        titlePlaceholder: 'Aplikasi Kasir Saya',
        org: 'Perusahaan / pemilik',
        orgPlaceholder: 'PT Contoh Digital',
        deliver: ['Account ID dan API key rahasia', 'Public key Ed25519 untuk verifikasi offline', 'Dokumentasi REST API dan contoh kode', 'Lisensi dan aktivasi tanpa batas selama langganan aktif'],
        sent: 'Account ID dan tautan API key dikirim ke nomor ini',
        docs: '/docs/license-manager',
    },
    releasehub: {
        title: 'Nama project / aplikasi',
        titlePlaceholder: 'Kasir Pro Desktop',
        org: 'Perusahaan / developer',
        orgPlaceholder: 'PT Contoh Digital',
        deliver: ['1 project dengan Project ID dan API key', 'Versi tanpa batas, satu silent installer per versi', 'Endpoint update check untuk aplikasi Anda', 'Webhook bertanda tangan saat versi dipublikasikan'],
        sent: 'Project ID dan tautan API key dikirim ke nomor ini',
        docs: '/docs/releasehub',
    },
};
function CheckoutDialog({ product, plans, onClose }) {
    const navigate = useNavigate();
    const copy = COPY[product.slug] || COPY.donasix3;
    const [planId, setPlanId] = useState(plans[0]?.id || 'monthly');
    const [title, setTitle] = useState('');
    const [organizer, setOrganizer] = useState('');
    const [phone, setPhone] = useState(() => localStorage.getItem('leonxlab_phone') || '');
    const [renewRef, setRenewRef] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const plan = plans.find((p) => p.id === planId) || plans[0];
    useEffect(() => {
        const onKey = (event) => { if (event.key === 'Escape')
            onClose(); };
        document.addEventListener('keydown', onKey);
        document.body.style.overflow = 'hidden';
        return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
    }, [onClose]);
    async function submit(event) {
        event.preventDefault();
        setError('');
        const waNumber = normalizeWA(phone.trim());
        if (title.trim().length < 2 || organizer.trim().length < 2)
            return setError(`Lengkapi ${copy.title.toLowerCase()} dan ${copy.org.toLowerCase()}.`);
        if (!/^62\d{8,13}$/.test(waNumber))
            return setError('Nomor WhatsApp tidak valid.');
        if (renewRef && !/^rh_[0-9a-f]{12}$/.test(renewRef.trim()))
            return setError('Project ID harus berformat rh_xxxxxxxxxxxx.');
        setBusy(true);
        try {
            const response = await fetch('/api/orders/checkout', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ productSlug: product.slug, plan: plan?.id || 'monthly', title: title.trim(), organizer: organizer.trim(), waNumber, ...(renewRef.trim() ? { renewRef: renewRef.trim() } : {}) }),
            });
            const body = await response.json().catch(() => ({}));
            if (!response.ok || !body.orderId)
                throw new Error(body.error || 'Gagal membuat pesanan');
            localStorage.setItem('leonxlab_phone', waNumber);
            navigate(`/orders/${body.orderId}`);
        }
        catch (buyError) {
            setError(buyError instanceof Error ? buyError.message : 'Gagal membuat pesanan');
        }
        finally {
            setBusy(false);
        }
    }
    return (_jsx("div", { className: "fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4", onMouseDown: (e) => { if (e.target === e.currentTarget)
            onClose(); }, children: _jsxs("form", { onSubmit: (e) => void submit(e), role: "dialog", "aria-modal": "true", "aria-label": `Beli ${product.name}`, className: "max-h-[92vh] w-full overflow-y-auto rounded-t-lg bg-white shadow-[0_32px_64px_rgba(0,0,0,0.24)] sm:max-w-[520px] sm:rounded-lg", children: [_jsxs("div", { className: "flex items-center gap-3 border-b border-[color:var(--line)] p-5", children: [_jsx(AppIcon, { product: product, size: 40 }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("div", { className: "font-semibold", children: product.name }), _jsx("div", { className: "text-[13px] text-[color:var(--ink-2)]", children: product.publisher })] }), _jsx("button", { type: "button", onClick: onClose, className: "btn-ghost px-3", children: "Tutup" })] }), _jsxs("div", { className: "space-y-5 p-5", children: [_jsxs("fieldset", { children: [_jsx("legend", { className: "label", children: "Paket" }), _jsx("div", { className: "space-y-2", children: plans.map((p) => (_jsxs("label", { className: `flex cursor-pointer items-center justify-between rounded border px-3.5 py-3 transition-colors ${plan?.id === p.id ? 'border-[color:var(--accent)] bg-[#f0f6fc]' : 'border-[color:var(--line-strong)] hover:bg-[#f9f9f9]'}`, children: [_jsxs("span", { className: "flex items-center gap-3", children: [_jsx("input", { type: "radio", name: "plan", className: "h-4 w-4 accent-[#005fb8]", checked: plan?.id === p.id, onChange: () => setPlanId(p.id) }), _jsxs("span", { children: [_jsxs("span", { className: "block text-sm font-semibold", children: [p.label, p.trial ? ' · uji pembayaran' : ''] }), _jsxs("span", { className: "text-xs text-[color:var(--ink-2)]", children: ["Masa aktif ", p.days, " hari"] })] })] }), _jsx("span", { className: "text-sm font-semibold", children: rupiah(p.price) })] }, p.id))) })] }), _jsxs("div", { className: "grid gap-4", children: [_jsxs("div", { children: [_jsx("label", { className: "label", htmlFor: "f-title", children: copy.title }), _jsx("input", { id: "f-title", className: "input", value: title, maxLength: 160, placeholder: copy.titlePlaceholder, onChange: (e) => setTitle(e.target.value) })] }), _jsxs("div", { children: [_jsx("label", { className: "label", htmlFor: "f-org", children: copy.org }), _jsx("input", { id: "f-org", className: "input", value: organizer, maxLength: 160, placeholder: copy.orgPlaceholder, onChange: (e) => setOrganizer(e.target.value) })] }), _jsxs("div", { children: [_jsx("label", { className: "label", htmlFor: "f-wa", children: "Nomor WhatsApp" }), _jsx("input", { id: "f-wa", className: "input", value: phone, inputMode: "tel", placeholder: "0812xxxxxxxx", onChange: (e) => setPhone(e.target.value) }), _jsx("p", { className: "mt-1 text-xs text-[color:var(--ink-2)]", children: copy.sent })] }), product.slug === 'releasehub' && (_jsxs("div", { children: [_jsxs("label", { className: "label", htmlFor: "f-renew", children: ["Perpanjang project ", _jsx("span", { className: "font-normal text-[color:var(--ink-2)]", children: "(opsional)" })] }), _jsx("input", { id: "f-renew", className: "input font-mono", value: renewRef, placeholder: "rh_xxxxxxxxxxxx", onChange: (e) => setRenewRef(e.target.value) }), _jsx("p", { className: "mt-1 text-xs text-[color:var(--ink-2)]", children: "Kosongkan untuk membuat project baru. Satu pembelian = satu project." })] }))] }), error && _jsx("p", { className: "rounded border border-[#f1bbbc] bg-[#fde7e9] px-3 py-2 text-[13px] text-[#a4262c]", children: error })] }), _jsxs("div", { className: "flex items-center justify-between gap-4 border-t border-[color:var(--line)] bg-[#f9f9f9] p-5", children: [_jsxs("div", { children: [_jsx("div", { className: "text-xs text-[color:var(--ink-2)]", children: "Total" }), _jsx("div", { className: "text-lg font-semibold", children: rupiah(plan?.price || 0) })] }), _jsx("button", { type: "submit", disabled: busy || !plan, className: "btn-primary btn-lg", children: busy ? 'Memproses…' : 'Lanjut ke pembayaran' })] })] }) }));
}
function Lightbox({ shots, index, onClose, onMove }) {
    useEffect(() => {
        const onKey = (event) => {
            if (event.key === 'Escape')
                onClose();
            if (event.key === 'ArrowRight')
                onMove(Math.min(shots.length - 1, index + 1));
            if (event.key === 'ArrowLeft')
                onMove(Math.max(0, index - 1));
        };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [index, shots.length, onClose, onMove]);
    return (_jsxs("div", { className: "fixed inset-0 z-50 flex flex-col bg-black/90", onClick: onClose, children: [_jsxs("div", { className: "flex justify-between p-4 text-sm text-white/80", children: [_jsxs("span", { children: [index + 1, " / ", shots.length] }), _jsx("button", { className: "hover:text-white", children: "Tutup" })] }), _jsx("div", { className: "flex flex-1 items-center justify-center p-4", children: _jsx("img", { src: shots[index], alt: "", className: "max-h-full max-w-full rounded", onClick: (e) => e.stopPropagation() }) })] }));
}
export function ProductDetailPage({ guestMode = false }) {
    const { slug = 'donasix3', token } = useParams();
    const { csWhatsapp } = useSiteConfig();
    const [product, setProduct] = useState(null);
    const [loading, setLoading] = useState(true);
    const [buying, setBuying] = useState(false);
    const [downloading, setDownloading] = useState(false);
    const [viewer, setViewer] = useState(null);
    useEffect(() => {
        fetch(guestMode ? `/api/downloads/guest/${token}/info` : `/api/products/${slug}`, { referrerPolicy: 'no-referrer' })
            .then((r) => (r.ok ? r.json() : null))
            .then((json) => setProduct(json && json.status !== 'archived' ? normalizeProduct(json) : null))
            .catch(() => setProduct(null))
            .finally(() => setLoading(false));
    }, [guestMode, slug, token]);
    if (loading)
        return _jsx(SiteLayout, { children: _jsx("div", { className: "container-page py-8", children: _jsx("div", { className: "h-80 animate-pulse rounded-lg bg-[#e6e6e6]" }) }) });
    if (!product) {
        return (_jsx(SiteLayout, { children: _jsxs("div", { className: "container-page py-20 text-center", children: [_jsx("h1", { className: "text-2xl font-semibold", children: guestMode ? 'Tautan tamu tidak berlaku' : 'Aplikasi tidak ditemukan' }), guestMode && _jsx("p", { className: "mt-2 text-sm text-[color:var(--ink-2)]", children: "Tautan sudah kedaluwarsa, dicabut, atau akses organisasinya berubah." }), _jsx("a", { href: "/store", className: "btn-primary mt-6", children: "Kembali ke katalog" })] }) }));
    }
    const plans = product.plans || [];
    const copy = COPY[product.slug] || COPY.donasix3;
    const subscription = isSubscription(product);
    const from = plans.length ? Math.min(...plans.filter((p) => !p.trial).map((p) => p.price)) : product.price;
    const free = product.price <= 0;
    const info = [
        ['Penerbit', product.publisher],
        ['Versi', product.download?.version || product.version],
        ...(product.download?.fileSize ? [['Ukuran unduhan', fileSizeLabel(product.download.fileSize)]] : []),
        ['Platform', product.platform === 'API' ? 'Web API (semua platform)' : product.platform],
        ['Kategori', product.category],
        ['Model harga', free ? 'Available, tanpa biaya' : subscription ? 'Langganan bulanan' : plans.length > 1 ? 'Bulanan atau tahunan' : 'Sekali bayar'],
        ...(free ? [] : [['Pembayaran', 'QRIS (semua e-wallet dan m-banking)']]),
    ];
    return (_jsxs(SiteLayout, { children: [_jsx("div", { className: "container-page py-6", children: _jsxs("div", { className: "grid gap-4 lg:grid-cols-[340px_1fr]", children: [_jsx("aside", { className: "lg:sticky lg:top-20 lg:self-start", children: _jsxs("div", { className: "card p-6", children: [_jsx(AppIcon, { product: product, size: 112 }), _jsx("h1", { className: "mt-5 text-[28px] font-semibold leading-tight", children: product.name }), _jsx("div", { className: "mt-1 text-sm", children: _jsx("span", { className: "link", children: product.publisher }) }), _jsx("p", { className: "mt-3 text-[13px] text-[color:var(--ink-2)]", children: product.tagline }), guestMode ? (_jsxs(_Fragment, { children: [_jsx("div", { className: "mt-5 text-sm font-semibold", children: "Akses unduhan tamu" }), _jsx("button", { type: "button", onClick: () => setDownloading(true), disabled: !product.download, className: "btn-primary btn-lg mt-2 w-full", children: product.download ? 'Unduh' : 'File tidak tersedia' })] })) : free ? (_jsxs(_Fragment, { children: [_jsx("div", { className: "mt-5 text-sm font-semibold", children: "Available" }), _jsx("button", { type: "button", onClick: () => setDownloading(true), disabled: !product.download, className: "btn-primary btn-lg mt-2 w-full", children: product.download ? 'Unduh' : 'Segera tersedia' })] })) : (_jsxs(_Fragment, { children: [_jsxs("button", { type: "button", onClick: () => setBuying(true), disabled: !plans.length, className: "btn-primary btn-lg mt-6 w-full", children: ["Beli \u00B7 ", rupiah(from), subscription ? '/bln' : ''] }), product.download && _jsx("button", { type: "button", onClick: () => setDownloading(true), className: "btn-outline mt-2 w-full", children: "Unduh aplikasi" })] })), copy.docs && !free && _jsx("a", { href: copy.docs, className: "btn-outline mt-2 w-full", children: "Dokumentasi API" }), _jsx("p", { className: "mt-4 text-xs text-[color:var(--ink-2)]", children: guestMode
                                            ? 'Anda membuka tautan akses tamu dari organisasi. Tidak perlu masuk untuk mengunduh.'
                                            : free
                                                ? `Unduh setelah masuk ke leonxlab.app${product.download?.requiresPassword ? ' dengan password instalasi' : ''}.`
                                                : subscription ? 'Langganan 30 hari, diperpanjang dengan pembelian berikutnya.' : 'Pilih paket bulanan atau tahunan saat membeli.' })] }) }), _jsxs("div", { className: "min-w-0 space-y-4", children: [product.screenshots.length > 0 && (_jsxs("section", { className: "card p-5", children: [_jsx("h2", { className: "text-base font-semibold", children: "Screenshot" }), _jsx("div", { className: "mt-3 flex snap-x gap-3 overflow-x-auto pb-2", children: product.screenshots.map((src, i) => (_jsx("button", { type: "button", onClick: () => setViewer(i), className: "shrink-0 snap-start overflow-hidden rounded border border-[color:var(--line)] hover:border-[color:var(--line-strong)]", children: _jsx("img", { src: src, alt: `${product.name} screenshot ${i + 1}`, className: "h-48 w-auto max-w-none object-cover sm:h-56", loading: "lazy" }) }, src))) })] })), _jsxs("section", { className: "card p-5", children: [_jsx("h2", { className: "text-base font-semibold", children: "Deskripsi" }), _jsx("p", { className: "mt-2 whitespace-pre-line leading-relaxed text-[color:var(--ink)]", children: product.description })] }), product.features.length > 0 && (_jsxs("section", { className: "card p-5", children: [_jsx("h2", { className: "text-base font-semibold", children: "Fitur" }), _jsx("ul", { className: "mt-2 grid list-disc gap-x-8 gap-y-1.5 pl-5 sm:grid-cols-2", children: product.features.map((f) => _jsx("li", { children: f }, f)) })] })), !free && !guestMode && (_jsxs("section", { className: "card p-5", children: [_jsx("h2", { className: "text-base font-semibold", children: "Yang Anda terima" }), _jsx("ul", { className: "mt-2 list-disc space-y-1.5 pl-5", children: copy.deliver.map((item) => _jsx("li", { children: item }, item)) })] })), _jsxs("section", { className: "card p-5", children: [_jsx("h2", { className: "text-base font-semibold", children: "Informasi tambahan" }), _jsxs("dl", { className: "mt-3 grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3", children: [info.map(([label, value]) => (_jsxs("div", { children: [_jsx("dt", { className: "text-[13px] font-semibold", children: label }), _jsx("dd", { className: "text-[13px] text-[color:var(--ink-2)]", children: value })] }, label))), _jsxs("div", { children: [_jsx("dt", { className: "text-[13px] font-semibold", children: "Dukungan" }), _jsx("dd", { className: "text-[13px]", children: _jsxs("a", { href: `https://wa.me/${csWhatsapp}`, target: "_blank", rel: "noreferrer", className: "link", children: ["WhatsApp ", localPhone(csWhatsapp)] }) })] })] })] })] })] }) }), buying && _jsx(CheckoutDialog, { product: product, plans: plans, onClose: () => setBuying(false) }), downloading && product.download && _jsx(DownloadDialog, { app: { ...product, download: product.download }, guestToken: guestMode ? token : undefined, onClose: () => setDownloading(false) }), viewer !== null && _jsx(Lightbox, { shots: product.screenshots, index: viewer, onClose: () => setViewer(null), onMove: setViewer })] }));
}
