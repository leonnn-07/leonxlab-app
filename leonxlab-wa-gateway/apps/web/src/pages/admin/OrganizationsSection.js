import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useEffect, useMemo, useState } from 'react';
import { AppIcon } from '../../components/site';
import { Notice, PageHeader, Panel, adminFetch, shortDate } from './shared';
const TYPE_LABEL = {
    group: 'Grup',
    institution: 'Institusi',
    organization: 'Organisasi',
    company: 'Perusahaan',
};
export function OrganizationsSection() {
    const [organizations, setOrganizations] = useState([]);
    const [products, setProducts] = useState([]);
    const [selectedId, setSelectedId] = useState('');
    const [selectedProductIds, setSelectedProductIds] = useState([]);
    const [busy, setBusy] = useState(false);
    const [creating, setCreating] = useState(false);
    const [organizationName, setOrganizationName] = useState('');
    const [organizationType, setOrganizationType] = useState('company');
    const [managerPhone, setManagerPhone] = useState('');
    const [message, setMessage] = useState({ text: '', tone: 'info' });
    const selected = organizations.find((organization) => organization.id === selectedId);
    const availableProducts = useMemo(() => products.filter((product) => product.status === 'published' && product.download), [products]);
    async function load() {
        try {
            const [groups, catalog] = await Promise.all([
                adminFetch('/api/admin/organizations'),
                adminFetch('/api/products?all=1'),
            ]);
            setOrganizations(groups);
            setProducts(catalog);
            setSelectedId((id) => groups.some((organization) => organization.id === id) ? id : groups[0]?.id || '');
            const currentId = selectedId && groups.some((organization) => organization.id === selectedId) ? selectedId : groups[0]?.id;
            const current = groups.find((organization) => organization.id === currentId);
            setSelectedProductIds(current?.products.map((product) => product.id) || []);
        }
        catch (error) {
            setMessage({ text: error instanceof Error ? error.message : 'Gagal memuat organisasi', tone: 'error' });
        }
    }
    useEffect(() => { void load(); }, []);
    function chooseOrganization(id) {
        setSelectedId(id);
        setSelectedProductIds(organizations.find((organization) => organization.id === id)?.products.map((product) => product.id) || []);
        setMessage({ text: '', tone: 'info' });
    }
    async function saveProducts() {
        if (!selected)
            return;
        setBusy(true);
        setMessage({ text: '', tone: 'info' });
        try {
            await adminFetch(`/api/admin/organizations/${selected.id}/products`, {
                method: 'PUT',
                json: { productIds: selectedProductIds },
            });
            setMessage({ text: 'Produk organisasi berhasil diperbarui.', tone: 'success' });
            await load();
        }
        catch (error) {
            setMessage({ text: error instanceof Error ? error.message : 'Gagal menyimpan produk', tone: 'error' });
        }
        finally {
            setBusy(false);
        }
    }
    async function createOrganization(event) {
        event.preventDefault();
        setCreating(true);
        setMessage({ text: '', tone: 'info' });
        try {
            const result = await adminFetch('/api/admin/organizations', {
                method: 'POST',
                json: { name: organizationName, type: organizationType, managerPhone },
            });
            setOrganizationName('');
            setManagerPhone('');
            setSelectedProductIds([]);
            await load();
            setSelectedId(result.id);
            setMessage({ text: 'Organisasi dibuat dan pengelola menerima undangan di akunnya.', tone: 'success' });
        }
        catch (error) {
            setMessage({ text: error instanceof Error ? error.message : 'Gagal membuat organisasi', tone: 'error' });
        }
        finally {
            setCreating(false);
        }
    }
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: "Organisasi", description: "Tentukan produk unduhan yang tersedia untuk setiap grup, institusi, organisasi, atau perusahaan." }), _jsxs(Panel, { title: "Buat organisasi", children: [_jsxs("form", { className: "grid gap-3 sm:grid-cols-2 xl:grid-cols-4", onSubmit: (event) => void createOrganization(event), children: [_jsxs("label", { className: "block", children: [_jsx("span", { className: "label", children: "Nama organisasi" }), _jsx("input", { className: "input", value: organizationName, onChange: (event) => setOrganizationName(event.target.value), minLength: 2, maxLength: 120, required: true })] }), _jsxs("label", { className: "block", children: [_jsx("span", { className: "label", children: "Jenis" }), _jsx("select", { className: "input", value: organizationType, onChange: (event) => setOrganizationType(event.target.value), children: Object.entries(TYPE_LABEL).map(([value, label]) => _jsx("option", { value: value, children: label }, value)) })] }), _jsxs("label", { className: "block", children: [_jsx("span", { className: "label", children: "Nomor WhatsApp pengelola" }), _jsx("input", { className: "input", value: managerPhone, onChange: (event) => setManagerPhone(event.target.value), placeholder: "0812xxxxxxxx", minLength: 8, required: true })] }), _jsx("div", { className: "flex items-end", children: _jsx("button", { className: "btn-primary w-full", disabled: creating, children: creating ? 'Membuat…' : 'Buat organisasi' }) })] }), _jsx("div", { className: "mt-3", children: _jsx(Notice, { text: message.text, tone: message.tone }) })] }), organizations.length === 0
                ? _jsx(Panel, { children: _jsxs("p", { className: "text-sm text-[color:var(--ink-2)]", children: ["Pengguna juga dapat membuat organisasinya sendiri dari halaman ", _jsx("a", { className: "link", href: "/organizations", children: "Organisasi" }), "."] }) })
                : _jsxs("div", { className: "grid gap-4 xl:grid-cols-[320px_1fr]", children: [_jsx(Panel, { title: "Daftar organisasi", flush: true, children: _jsx("ul", { children: organizations.map((organization) => (_jsx("li", { className: "border-t border-[color:var(--line)] first:border-t-0", children: _jsxs("button", { type: "button", onClick: () => chooseOrganization(organization.id), className: `w-full px-4 py-3 text-left hover:bg-[#f9f9f9] ${organization.id === selectedId ? 'bg-[#f0f6fc]' : ''}`, children: [_jsx("span", { className: "block font-semibold", children: organization.name }), _jsxs("span", { className: "text-xs text-[color:var(--ink-2)]", children: [TYPE_LABEL[organization.type] || organization.type, " \u00B7 ", organization.memberCount, " anggota \u00B7 ", organization.products.length, " produk"] })] }) }, organization.id))) }) }), selected && _jsxs(Panel, { title: `Produk untuk ${selected.name}`, children: [_jsx("p", { className: "mb-4 text-[13px] text-[color:var(--ink-2)]", children: "Anggota organisasi dapat mengunduh produk yang ditetapkan di sini. Perubahan akses akan langsung mencabut tautan tamu untuk produk yang dihapus." }), availableProducts.length === 0
                                    ? _jsx("p", { className: "text-sm text-[color:var(--ink-2)]", children: "Belum ada produk terbit dengan file unduhan." })
                                    : _jsx("div", { className: "grid gap-2 sm:grid-cols-2", children: availableProducts.map((product) => (_jsxs("label", { className: "flex cursor-pointer items-center gap-3 rounded border border-[color:var(--line-strong)] px-3 py-2.5 hover:bg-[#f9f9f9]", children: [_jsx("input", { type: "checkbox", className: "h-4 w-4 accent-[#005fb8]", checked: selectedProductIds.includes(product.id), onChange: (event) => setSelectedProductIds((ids) => event.target.checked ? [...ids, product.id] : ids.filter((id) => id !== product.id)) }), _jsx(AppIcon, { product: product, size: 36 }), _jsxs("span", { className: "min-w-0", children: [_jsx("span", { className: "block truncate text-sm font-semibold", children: product.name }), _jsx("span", { className: "block truncate text-xs text-[color:var(--ink-2)]", children: product.download?.fileName || 'File unduhan tersedia' })] })] }, product.id))) }), _jsxs("div", { className: "mt-4 flex flex-wrap items-center gap-3", children: [_jsx("button", { type: "button", className: "btn-primary", disabled: busy, onClick: () => void saveProducts(), children: busy ? 'Menyimpan…' : 'Simpan produk' }), _jsxs("span", { className: "text-xs text-[color:var(--ink-2)]", children: ["Dibuat ", shortDate(selected.createdAt)] })] }), _jsx("div", { className: "mt-3", children: _jsx(Notice, { text: message.text, tone: message.tone }) })] })] })] }));
}
