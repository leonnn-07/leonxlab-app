import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useCallback, useEffect, useState } from 'react';
import { AppIcon } from '../../components/site';
import { ProductMediaEditor } from '../../components/ProductMediaEditor';
import { AppFileEditor } from './AppFileEditor';
import { Badge, Field, Notice, PageHeader, Panel, adminFetch, idr } from './shared';
const CATEGORIES = ['Desktop Software', 'Event Software', 'SaaS', 'Utilities', 'Other'];
const TABS = [
    { id: 'info', label: 'Info toko' },
    { id: 'media', label: 'Ikon & screenshot' },
    { id: 'file', label: 'File aplikasi' },
];
function list(value) {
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
function InfoEditor({ product, onSaved }) {
    const [form, setForm] = useState(() => ({
        name: product.name, tagline: product.tagline || '', publisher: product.publisher || 'LeonXLab', description: product.description,
        category: product.category, platform: product.platform, version: product.version, price: String(product.price ?? 0),
        status: product.status, features: list(product.features).join('\n'), sortOrder: String(product.sortOrder ?? 0), testModeEnabled: Boolean(Number(product.testModeEnabled)),
        storeVisible: Boolean(Number(product.storeVisible)),
    }));
    const [message, setMessage] = useState({ text: '', tone: 'info' });
    const set = (patch) => setForm((f) => ({ ...f, ...patch }));
    async function save(event) {
        event.preventDefault();
        try {
            await adminFetch(`/api/products/${product.id}`, { method: 'PATCH', json: {
                    name: form.name, tagline: form.tagline, publisher: form.publisher, description: form.description, category: form.category,
                    platform: form.platform, version: form.version, price: Number(form.price || 0), status: form.status, sortOrder: Number(form.sortOrder || 0),
                    features: form.features.split('\n').map((f) => f.trim()).filter(Boolean), testModeEnabled: form.testModeEnabled, storeVisible: form.storeVisible,
                } });
            setMessage({ text: 'Tersimpan.', tone: 'success' });
            onSaved();
        }
        catch (error) {
            setMessage({ text: error instanceof Error ? error.message : 'Gagal menyimpan', tone: 'error' });
        }
    }
    const free = Number(form.price || 0) <= 0;
    return (_jsxs("form", { onSubmit: (e) => void save(e), className: "grid gap-4 sm:grid-cols-2", children: [_jsx(Field, { label: "Nama", children: _jsx("input", { className: "input", value: form.name, onChange: (e) => set({ name: e.target.value }) }) }), _jsx(Field, { label: "Penerbit", children: _jsx("input", { className: "input", value: form.publisher, onChange: (e) => set({ publisher: e.target.value }) }) }), _jsx("div", { className: "sm:col-span-2", children: _jsx(Field, { label: "Tagline", hint: "Satu kalimat di bawah nama produk.", children: _jsx("input", { className: "input", maxLength: 120, value: form.tagline, onChange: (e) => set({ tagline: e.target.value }) }) }) }), _jsx("div", { className: "sm:col-span-2", children: _jsx(Field, { label: "Deskripsi", children: _jsx("textarea", { className: "input min-h-28", value: form.description, onChange: (e) => set({ description: e.target.value }) }) }) }), _jsx("div", { className: "sm:col-span-2", children: _jsx(Field, { label: "Fitur", hint: "Satu fitur per baris.", children: _jsx("textarea", { className: "input min-h-24", value: form.features, onChange: (e) => set({ features: e.target.value }) }) }) }), _jsx(Field, { label: "Kategori", children: _jsx("select", { className: "input", value: form.category, onChange: (e) => set({ category: e.target.value }), children: CATEGORIES.map((c) => _jsx("option", { children: c }, c)) }) }), _jsx(Field, { label: "Platform", children: _jsx("input", { className: "input", value: form.platform, onChange: (e) => set({ platform: e.target.value }), placeholder: "Windows" }) }), _jsx(Field, { label: "Versi", children: _jsx("input", { className: "input", value: form.version, onChange: (e) => set({ version: e.target.value }) }) }), _jsx(Field, { label: "Harga bulanan (IDR)", hint: free ? 'Rp0 = aplikasi gratis, tampil "Available" dan langsung bisa diunduh.' : 'Paket tahunan = 2× harga bulanan.', children: _jsx("input", { className: "input", type: "number", min: 0, value: form.price, onChange: (e) => set({ price: e.target.value }) }) }), _jsx(Field, { label: "Status", children: _jsxs("select", { className: "input", value: form.status, onChange: (e) => set({ status: e.target.value }), children: [_jsx("option", { value: "published", children: "Terbit" }), _jsx("option", { value: "draft", children: "Draft (tersembunyi)" }), _jsx("option", { value: "archived", children: "Arsip" })] }) }), _jsx(Field, { label: "Akses produk", hint: "Produk khusus organisasi tetap perlu ditetapkan pada organisasi di menu Organisasi.", children: _jsxs("select", { className: "input", value: form.storeVisible ? 'store' : 'organization', onChange: (e) => set({ storeVisible: e.target.value === 'store' }), children: [_jsx("option", { value: "store", children: "Toko dan organisasi" }), _jsx("option", { value: "organization", children: "Khusus organisasi" })] }) }), _jsx(Field, { label: "Urutan di toko", hint: "Angka kecil tampil lebih dulu.", children: _jsx("input", { className: "input", type: "number", min: 0, value: form.sortOrder, onChange: (e) => set({ sortOrder: e.target.value }) }) }), !free && (_jsxs("label", { className: "flex items-center gap-2 text-sm sm:col-span-2", children: [_jsx("input", { type: "checkbox", className: "h-4 w-4 accent-[#005fb8]", checked: form.testModeEnabled, onChange: (e) => set({ testModeEnabled: e.target.checked }) }), "Tampilkan paket uji pembayaran (nominal minimum) untuk mengetes checkout"] })), _jsxs("div", { className: "flex items-center gap-3 sm:col-span-2", children: [_jsx("button", { type: "submit", className: "btn-primary", children: "Simpan perubahan" }), _jsx("a", { href: `/products/${product.slug}`, target: "_blank", rel: "noreferrer", className: "btn-ghost", children: "Lihat di toko" })] }), _jsx("div", { className: "sm:col-span-2", children: _jsx(Notice, { text: message.text, tone: message.tone }) })] }));
}
function CreateProduct({ onCreated, onCancel }) {
    const [form, setForm] = useState({ name: '', description: '', category: 'Desktop Software', platform: 'Windows', version: '1.0.0', price: '0' });
    const [error, setError] = useState('');
    async function create(event) {
        event.preventDefault();
        try {
            const body = await adminFetch('/api/products', { method: 'POST', json: { ...form, price: Number(form.price || 0), status: 'draft', features: [], screenshots: [] } });
            onCreated(body.productId);
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Gagal membuat produk');
        }
    }
    return (_jsx(Panel, { title: "Produk baru", children: _jsxs("form", { onSubmit: (e) => void create(e), className: "grid gap-4 sm:grid-cols-2", children: [_jsx(Field, { label: "Nama", children: _jsx("input", { className: "input", required: true, minLength: 2, value: form.name, onChange: (e) => setForm({ ...form, name: e.target.value }), placeholder: "DSTC Agitator: Rebuilt Version" }) }), _jsx(Field, { label: "Harga (IDR)", hint: "0 untuk aplikasi gratis (label Available).", children: _jsx("input", { className: "input", type: "number", min: 0, value: form.price, onChange: (e) => setForm({ ...form, price: e.target.value }) }) }), _jsx("div", { className: "sm:col-span-2", children: _jsx(Field, { label: "Deskripsi", children: _jsx("textarea", { className: "input min-h-24", required: true, minLength: 10, value: form.description, onChange: (e) => setForm({ ...form, description: e.target.value }) }) }) }), _jsx(Field, { label: "Kategori", children: _jsx("select", { className: "input", value: form.category, onChange: (e) => setForm({ ...form, category: e.target.value }), children: CATEGORIES.map((c) => _jsx("option", { children: c }, c)) }) }), _jsx(Field, { label: "Platform", children: _jsx("input", { className: "input", value: form.platform, onChange: (e) => setForm({ ...form, platform: e.target.value }) }) }), _jsx(Field, { label: "Versi", children: _jsx("input", { className: "input", value: form.version, onChange: (e) => setForm({ ...form, version: e.target.value }) }) }), _jsxs("div", { className: "flex items-end gap-2", children: [_jsx("button", { type: "submit", className: "btn-primary", children: "Buat sebagai draft" }), _jsx("button", { type: "button", className: "btn-ghost", onClick: onCancel, children: "Batal" })] }), error && _jsx("div", { className: "sm:col-span-2", children: _jsx(Notice, { text: error, tone: "error" }) })] }) }));
}
export function ProductsSection() {
    const [products, setProducts] = useState([]);
    const [selected, setSelected] = useState(null);
    const [tab, setTab] = useState('info');
    const [creating, setCreating] = useState(false);
    const [showArchived, setShowArchived] = useState(false);
    const load = useCallback(async () => {
        const rows = await adminFetch('/api/products?all=1');
        setProducts(rows);
        setSelected((current) => current || rows[0]?.id || null);
    }, []);
    useEffect(() => { void load(); }, [load]);
    const product = products.find((p) => p.id === selected);
    const visible = products.filter((p) => showArchived || p.status !== 'archived');
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: "Produk", description: "Tampilan toko, harga, media, dan file aplikasi.", actions: _jsx("button", { className: "btn-primary", onClick: () => setCreating(true), children: "Produk baru" }) }), creating && _jsx("div", { className: "mb-4", children: _jsx(CreateProduct, { onCancel: () => setCreating(false), onCreated: (id) => { setCreating(false); setSelected(id); setTab('info'); void load(); } }) }), _jsxs("div", { className: "grid gap-4 lg:grid-cols-[280px_1fr]", children: [_jsxs(Panel, { flush: true, children: [_jsx("ul", { children: visible.map((p) => (_jsx("li", { children: _jsxs("button", { type: "button", onClick: () => { setSelected(p.id); setTab('info'); }, className: `flex w-full items-center gap-3 border-l-[3px] px-4 py-3 text-left hover:bg-[#f9f9f9] ${p.id === selected ? 'border-l-[color:var(--accent)] bg-[#f0f6fc]' : 'border-l-transparent'}`, children: [_jsx(AppIcon, { product: p, size: 36 }), _jsxs("span", { className: "min-w-0 flex-1", children: [_jsx("span", { className: "block truncate text-sm font-semibold", children: p.name }), _jsxs("span", { className: "text-xs text-[color:var(--ink-2)]", children: [Number(p.price) <= 0 ? 'Available' : idr(p.price), p.download ? ' · ada installer' : ''] })] }), p.status === 'draft' && _jsx(Badge, { tone: "amber", children: "Draft" })] }) }, p.id))) }), _jsxs("label", { className: "flex items-center gap-2 border-t border-[color:var(--line)] px-4 py-2 text-xs text-[color:var(--ink-2)]", children: [_jsx("input", { type: "checkbox", checked: showArchived, onChange: (e) => setShowArchived(e.target.checked) }), " Tampilkan arsip"] })] }), product && (_jsxs("section", { className: "card min-w-0", children: [_jsxs("div", { className: "flex items-center gap-3 border-b border-[color:var(--line)] px-5 pt-4", children: [_jsx(AppIcon, { product: product, size: 40 }), _jsxs("div", { className: "min-w-0 flex-1 pb-3", children: [_jsx("div", { className: "truncate text-base font-semibold", children: product.name }), _jsxs("div", { className: "text-xs text-[color:var(--ink-2)]", children: ["/", product.slug] })] })] }), _jsx("div", { className: "flex gap-1 border-b border-[color:var(--line)] px-3", children: TABS.map((t) => (_jsxs("button", { type: "button", onClick: () => setTab(t.id), className: `relative px-3 py-2.5 text-[13px] ${tab === t.id ? 'font-semibold' : 'text-[color:var(--ink-2)] hover:text-[color:var(--ink)]'}`, children: [t.label, tab === t.id && _jsx("span", { className: "absolute inset-x-3 bottom-0 h-[3px] rounded-full bg-[color:var(--accent)]" })] }, t.id))) }), _jsxs("div", { className: "p-5", children: [tab === 'info' && _jsx(InfoEditor, { product: product, onSaved: () => void load() }, product.id), tab === 'media' && _jsx(ProductMediaEditor, { product: product, onChanged: () => void load() }), tab === 'file' && _jsx(AppFileEditor, { productId: product.id }, product.id)] })] }))] })] }));
}
