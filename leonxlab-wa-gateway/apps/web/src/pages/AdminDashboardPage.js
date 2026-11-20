import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useCallback, useEffect, useState } from 'react';
import { OtpLogin } from '../components/OtpLogin';
import { OverviewSection } from './admin/OverviewSection';
import { OrdersSection } from './admin/OrdersSection';
import { LicensesSection } from './admin/LicensesSection';
import { AssignSection } from './admin/AssignSection';
import { ProductsSection } from './admin/ProductsSection';
import { PaymentsSection, SystemSection } from './admin/SettingsSection';
import { LxPaySection } from './admin/LxPaySection';
import { OtpSection } from './admin/OtpSection';
import { OrganizationsSection } from './admin/OrganizationsSection';
const SECTIONS = [
    { id: 'overview', label: 'Ringkasan' },
    { id: 'orders', label: 'Pesanan' },
    { id: 'licenses', label: 'Lisensi' },
    { id: 'assign', label: 'Assign produk' },
    { id: 'organizations', label: 'Organisasi' },
    { id: 'products', label: 'Produk' },
    { id: 'payments', label: 'Pembayaran' },
    { id: 'lxpay', label: 'LxPay' },
    { id: 'otp', label: 'LxOTP' },
    { id: 'system', label: 'Sistem' },
];
function readHash() {
    const id = window.location.hash.replace('#', '');
    return (SECTIONS.find((s) => s.id === id)?.id || 'overview');
}
export function AdminDashboardPage() {
    const [me, setMe] = useState(undefined);
    const [section, setSection] = useState(readHash);
    const [menuOpen, setMenuOpen] = useState(false);
    const loadMe = useCallback(async () => {
        const response = await fetch('/api/auth/me', { credentials: 'include' }).catch(() => null);
        const body = response?.ok ? await response.json() : null;
        setMe(body?.user ? { name: body.user.name, phone: String(body.user.phone || '').replace(/\D/g, ''), isAdmin: Boolean(body.user.isAdmin) } : null);
    }, []);
    useEffect(() => { void loadMe(); }, [loadMe]);
    useEffect(() => {
        const onHash = () => setSection(readHash());
        window.addEventListener('hashchange', onHash);
        return () => window.removeEventListener('hashchange', onHash);
    }, []);
    const go = (id) => {
        window.location.hash = id;
        setSection(readHash());
        setMenuOpen(false);
        window.scrollTo(0, 0);
    };
    async function logout() {
        await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
        setMe(null);
    }
    if (me === undefined)
        return _jsx("div", { className: "min-h-screen bg-[color:var(--page)]" });
    if (!me || !me.isAdmin) {
        return (_jsxs("main", { className: "flex min-h-screen flex-col items-center justify-center bg-[color:var(--page)] px-4", children: [_jsxs("a", { href: "/", className: "mb-6 flex items-center gap-2.5", children: [_jsx("img", { src: "/logo.png", alt: "", width: 32, height: 32, className: "rounded-md" }), _jsx("span", { className: "text-base font-semibold", children: "LeonXLab Admin" })] }), me && !me.isAdmin
                    ? _jsxs("div", { className: "card max-w-md p-6 text-center", children: [_jsxs("p", { children: ["Akun 0", me.phone.replace(/^62/, ''), " bukan admin."] }), _jsx("button", { className: "btn-outline mt-4", onClick: () => void logout(), children: "Masuk dengan akun lain" })] })
                    : _jsx("div", { className: "w-full max-w-md", children: _jsx(OtpLogin, { title: "Masuk sebagai admin", onDone: () => void loadMe() }) })] }));
    }
    return (_jsxs("div", { className: "min-h-screen bg-[color:var(--page)]", children: [_jsxs("header", { className: "sticky top-0 z-30 flex h-12 items-center gap-3 border-b border-[color:var(--line)] bg-[#f3f3f3]/95 px-4 backdrop-blur", children: [_jsx("button", { type: "button", className: "rounded px-2 py-1 text-sm hover:bg-black/[0.04] lg:hidden", onClick: () => setMenuOpen(!menuOpen), children: "Menu" }), _jsxs("a", { href: "/", className: "flex items-center gap-2", children: [_jsx("img", { src: "/logo.png", alt: "", width: 24, height: 24, className: "rounded" }), _jsx("span", { className: "text-sm font-semibold", children: "LeonXLab" })] }), _jsx("span", { className: "text-sm text-[color:var(--ink-3)]", children: "/" }), _jsx("span", { className: "text-sm", children: "Admin" }), _jsxs("div", { className: "ml-auto flex items-center gap-1 text-[13px]", children: [_jsx("a", { href: "/", className: "btn-ghost px-3 py-1", children: "Toko" }), _jsxs("span", { className: "hidden px-2 text-[color:var(--ink-2)] sm:inline", children: [me.name, " \u00B7 0", me.phone.replace(/^62/, '')] }), _jsx("button", { className: "btn-ghost px-3 py-1", onClick: () => void logout(), children: "Keluar" })] })] }), _jsxs("div", { className: "flex", children: [_jsx("nav", { className: `${menuOpen ? 'block' : 'hidden'} fixed inset-y-12 left-0 z-20 w-56 border-r border-[color:var(--line)] bg-[#f3f3f3] p-2 lg:sticky lg:top-12 lg:block lg:h-[calc(100vh-48px)]`, children: SECTIONS.map((s) => (_jsxs("button", { type: "button", onClick: () => go(s.id), className: `relative flex w-full items-center rounded px-3 py-2 text-left text-sm hover:bg-black/[0.04] ${section === s.id ? 'bg-black/[0.05] font-semibold' : ''}`, children: [section === s.id && _jsx("span", { className: "absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-[color:var(--accent)]" }), s.label] }, s.id))) }), _jsx("main", { className: "min-w-0 flex-1 px-4 py-6 sm:px-8", children: _jsxs("div", { className: "mx-auto max-w-[1280px]", children: [section === 'overview' && _jsx(OverviewSection, { go: go }), section === 'orders' && _jsx(OrdersSection, {}), section === 'licenses' && _jsx(LicensesSection, { go: go }), section === 'assign' && _jsx(AssignSection, { adminPhone: me.phone }), section === 'organizations' && _jsx(OrganizationsSection, {}), section === 'products' && _jsx(ProductsSection, {}), section === 'payments' && _jsx(PaymentsSection, {}), section === 'lxpay' && _jsx(LxPaySection, {}), section === 'otp' && _jsx(OtpSection, {}), section === 'system' && _jsx(SystemSection, {})] }) })] })] }));
}
