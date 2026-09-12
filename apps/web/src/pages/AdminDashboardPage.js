import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import React from 'react';
function formatIdr(value) {
    return new Intl.NumberFormat('id-ID', {
        style: 'currency',
        currency: 'IDR',
        maximumFractionDigits: 0,
    }).format(value);
}
async function readApiResponse(response) {
    const raw = await response.text();
    try {
        return raw ? JSON.parse(raw) : {};
    }
    catch {
        return { ok: false, message: `Server mengembalikan respons tidak valid (${response.status}).` };
    }
}
export function AdminDashboardPage() {
    const [qr, setQr] = React.useState(null);
    const [licenses, setLicenses] = React.useState([]);
    const [savingId, setSavingId] = React.useState(null);
    const [overview, setOverview] = React.useState({
        totalCustomers: 0,
        totalOrders: 0,
        totalProducts: 0,
        activeLicenses: 0,
        revokedLicenses: 0,
        revenue: 0,
    });
    const [authStatus, setAuthStatus] = React.useState('checking');
    const [paymentSettings, setPaymentSettings] = React.useState({ merchantId: '', bearerToken: '', refreshCookie: '', browserId: '', amountScale: '100' });
    const [paymentMessage, setPaymentMessage] = React.useState('');
    const [savingPaymentSettings, setSavingPaymentSettings] = React.useState(false);
    const loadOverview = React.useCallback(async () => {
        try {
            const res = await fetch('/api/admin/overview', { credentials: 'include' });
            if (res.status === 401 || res.status === 403) {
                setAuthStatus('login');
                return;
            }
            if (!res.ok)
                throw new Error('Failed to load overview');
            const data = await readApiResponse(res);
            setOverview(data);
            setAuthStatus('ok');
        }
        catch (error) {
            console.error('Failed to load admin overview', error);
            setAuthStatus('login');
        }
    }, []);
    const loadLicenses = React.useCallback(async () => {
        try {
            const res = await fetch('/api/licenses');
            if (!res.ok)
                return;
            const data = await readApiResponse(res);
            setLicenses(data);
        }
        catch (e) {
            console.error('Failed to fetch licenses', e);
        }
    }, []);
    React.useEffect(() => {
        let mounted = true;
        async function fetchQr() {
            try {
                const res = await fetch('/bot/qr');
                if (!res.ok)
                    return;
                const j = await res.json();
                if (mounted)
                    setQr(j.qr || null);
            }
            catch (e) {
                console.error(e);
            }
        }
        fetchQr();
        const t = setInterval(fetchQr, 3000);
        void loadOverview();
        void loadLicenses();
        return () => { mounted = false; clearInterval(t); };
    }, [loadLicenses, loadOverview]);
    const [products, setProducts] = React.useState([]);
    const [creating, setCreating] = React.useState(false);
    const [newProduct, setNewProduct] = React.useState({ name: '', description: '', category: 'Event Software', platform: 'Windows', version: '1.0.0', price: 0, screenshots: '' });
    const [productScreenshots, setProductScreenshots] = React.useState({});
    const [authMode, setAuthMode] = React.useState('login');
    const [authForm, setAuthForm] = React.useState({ name: '', phone: '', otp: '' });
    const [authMessage, setAuthMessage] = React.useState('');
    const [otpSent, setOtpSent] = React.useState(false);
    const [editingLicense, setEditingLicense] = React.useState(null);
    const [editForm, setEditForm] = React.useState({ title: '', organizer: '', year: '', operatingDate: '', expiresAt: '' });
    const loadProducts = React.useCallback(async () => {
        try {
            const res = await fetch('/api/products');
            if (!res.ok)
                return;
            const data = await readApiResponse(res);
            const visible = data.filter((product) => product.slug === 'donasix3' && product.status !== 'archived');
            setProducts(visible);
            setProductScreenshots(Object.fromEntries(visible.map((product) => [product.id, Array.isArray(product.screenshots) ? product.screenshots.join('\n') : product.screenshots || ''])));
        }
        catch (e) {
            console.error('Failed to load products', e);
        }
    }, []);
    const saveProductScreenshots = async (productId) => {
        const screenshots = (productScreenshots[productId] || '').split('\n').map((url) => url.trim()).filter(Boolean);
        const response = await fetch(`/api/products/${productId}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ screenshots }),
        });
        if (!response.ok)
            alert('Failed to save screenshots');
        else
            await loadProducts();
    };
    React.useEffect(() => { loadProducts(); }, [loadProducts]);
    const handleRequestOtp = async () => {
        if (!authForm.phone.trim()) {
            setAuthMessage('Nomor telepon wajib diisi.');
            return;
        }
        try {
            const res = await fetch('/api/auth/request-otp', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify({ phone: authForm.phone }),
            });
            const data = await readApiResponse(res);
            if (!res.ok || !data.ok) {
                throw new Error(data.message || 'Gagal mengirim OTP');
            }
            setOtpSent(true);
            const showDevOtp = import.meta.env.DEV && String(import.meta.env.VITE_SHOW_DEV_OTP || '').toLowerCase() === 'true';
            setAuthMessage(`${data.message}${showDevOtp && data.otp ? ` (OTP dev: ${data.otp})` : ''}`);
        }
        catch (error) {
            setOtpSent(false);
            setAuthMessage(error instanceof Error ? error.message : 'Gagal mengirim OTP');
        }
    };
    const handleSubmitAuth = async (event) => {
        event.preventDefault();
        setAuthMessage('');
        try {
            const payload = {
                name: authMode === 'register' ? (authForm.name || 'User') : 'User',
                phone: authForm.phone,
                otp: authForm.otp,
            };
            const endpoint = authMode === 'register' ? '/api/auth/register' : '/api/auth/login';
            const res = await fetch(endpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify(payload),
            });
            const data = await res.json();
            if (!res.ok || !data.ok) {
                if (data.message && data.message.toLowerCase().includes('sudah terdaftar')) {
                    setAuthMode('login');
                    setAuthMessage('Akun sudah terdaftar. Silakan login dengan OTP.');
                    return;
                }
                throw new Error(data.message || (authMode === 'register' ? 'Registrasi gagal' : 'Login gagal'));
            }
            setAuthStatus('ok');
            setOtpSent(false);
            if (data.token) {
                localStorage.setItem('leonxlab_token', data.token);
                localStorage.setItem('leonxlab_phone', data.user?.phone || authForm.phone);
            }
            if (data.user?.role && data.user.role !== 'owner') {
                window.location.assign('/store');
                return;
            }
            await loadOverview();
        }
        catch (error) {
            setAuthMessage(error instanceof Error ? error.message : (authMode === 'register' ? 'Registrasi gagal' : 'Login gagal'));
            setAuthStatus('login');
        }
    };
    const handleLogout = async () => {
        try {
            await fetch('/api/auth/logout', {
                method: 'POST',
                credentials: 'include',
            });
        }
        catch (error) {
            console.error('Logout failed', error);
        }
        finally {
            setAuthStatus('login');
            setAuthMessage('');
            setOtpSent(false);
            setAuthForm({ name: '', phone: '', otp: '' });
        }
    };
    const savePaymentIntegration = async (event) => {
        event.preventDefault();
        setSavingPaymentSettings(true);
        setPaymentMessage('');
        try {
            const response = await fetch('/api/admin/payment-integration', {
                method: 'PUT',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ...paymentSettings, amountScale: Number(paymentSettings.amountScale || 100) }),
            });
            const body = await response.json();
            if (!response.ok)
                throw new Error(body.message || 'Gagal menyimpan konfigurasi pembayaran');
            setPaymentSettings((current) => ({ ...current, bearerToken: '', refreshCookie: '' }));
            setPaymentMessage('Konfigurasi tersimpan. Poller akan mengecek pembayaran setiap 15 detik.');
        }
        catch (error) {
            setPaymentMessage(error instanceof Error ? error.message : 'Gagal menyimpan konfigurasi pembayaran');
        }
        finally {
            setSavingPaymentSettings(false);
        }
    };
    const createProduct = async () => {
        setCreating(true);
        try {
            const res = await fetch('/api/products', {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...newProduct, price: Number(newProduct.price), screenshots: newProduct.screenshots.split('\n').map((url) => url.trim()).filter(Boolean) })
            });
            if (!res.ok)
                throw new Error('Failed');
            setNewProduct({ name: '', description: '', category: 'Event Software', platform: 'Windows', version: '1.0.0', price: 0, screenshots: '' });
            await loadProducts();
        }
        catch (e) {
            alert('Failed to create product');
            console.error(e);
        }
        finally {
            setCreating(false);
        }
    };
    const [issue, setIssue] = React.useState({
        title: 'JAMUAN KASIH HKBP PERUMNAS II BEKASI',
        organizer: 'GETSEMANE',
        year: new Date().getFullYear(),
        licenseType: 'standard',
        environment: 'production',
        durationMonths: 1,
    });
    const issuingRef = React.useRef(false);
    const issueLicense = async () => {
        if (!issue.title || !issue.organizer)
            return alert('Event title dan organizer wajib diisi');
        issuingRef.current = true;
        try {
            // operatingDate = hari ini
            const today = new Date().toISOString().split('T')[0];
            // expires = hari ini + durationMonths
            const expires = new Date();
            expires.setMonth(expires.getMonth() + Number(issue.durationMonths));
            const payload = {
                appId: 'DX3-ENTERPRISE',
                title: issue.title,
                organizer: issue.organizer,
                year: Number(issue.year),
                operatingDate: today,
                licenseType: issue.licenseType,
                environment: issue.environment,
                expiresAt: expires.toISOString(),
            };
            const endpoint = issue.environment === 'production'
                ? 'http://localhost:3001/api/licenses'
                : 'http://localhost:3001/api/dev/licenses';
            const res = await fetch(endpoint, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${localStorage.getItem('adminToken') || ''}`
                },
                body: JSON.stringify(payload)
            });
            if (!res.ok)
                throw new Error('failed');
            const data = await res.json();
            alert(`License issued!\n\nCompact Code: ${data.compactCode}\n\nOffline Code copied to clipboard.`);
            await navigator.clipboard.writeText(data.offlineLicenseCode);
            await loadLicenses();
        }
        catch (e) {
            console.error(e);
            alert('Failed to issue license');
        }
        finally {
            issuingRef.current = false;
        }
    };
    const updateLicense = async (id, expiresAt) => {
        setSavingId(id);
        try {
            const response = await fetch(`/api/licenses/${id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ expiresAt }),
            });
            if (!response.ok) {
                throw new Error('Failed to update license');
            }
            await loadLicenses();
        }
        catch (error) {
            console.error(error);
            alert('Failed to update license expiry');
        }
        finally {
            setSavingId(null);
        }
    };
    const openEditLicense = (license) => {
        setEditingLicense(license);
        setEditForm({
            title: license.title || '',
            organizer: license.organizer || '',
            year: license.year ? String(license.year) : '',
            operatingDate: license.operatingDate ? license.operatingDate.slice(0, 10) : '',
            expiresAt: license.expiresAt ? license.expiresAt.slice(0, 10) : '',
        });
    };
    const saveLicenseEdit = async () => {
        if (!editingLicense)
            return;
        setSavingId(editingLicense.id);
        try {
            const response = await fetch(`/api/licenses/${editingLicense.id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    title: editForm.title,
                    organizer: editForm.organizer,
                    year: Number(editForm.year),
                    operatingDate: editForm.operatingDate,
                    expiresAt: editForm.expiresAt ? new Date(`${editForm.expiresAt}T23:59:59Z`).toISOString() : null,
                }),
            });
            if (!response.ok)
                throw new Error('Failed to update license');
            await loadLicenses();
            setEditingLicense(null);
        }
        catch (error) {
            alert(error instanceof Error ? error.message : 'Failed to update license');
        }
        finally {
            setSavingId(null);
        }
    };
    const deleteLicense = async (id) => {
        if (!window.confirm('Delete this license?'))
            return;
        const response = await fetch(`/api/licenses/${id}`, { method: 'DELETE' });
        if (!response.ok) {
            alert('Failed to delete license');
            return;
        }
        await loadLicenses();
    };
    const stats = [
        { label: 'Active customers', value: overview.totalCustomers.toLocaleString('id-ID') },
        { label: 'Orders', value: overview.totalOrders.toLocaleString('id-ID') },
        { label: 'Revenue', value: formatIdr(overview.revenue) },
        { label: 'License activations', value: overview.activeLicenses.toLocaleString('id-ID') },
    ];
    if (authStatus !== 'ok') {
        return (_jsx("main", { className: "min-h-screen bg-slate-950 px-4 py-10 text-slate-100", children: _jsxs("div", { className: "mx-auto max-w-md rounded-3xl border border-slate-800 bg-slate-900 p-8 shadow-2xl", children: [_jsxs("div", { className: "mb-5 flex rounded-xl border border-slate-700 bg-slate-950/80 p-1", children: [_jsx("button", { type: "button", onClick: () => setAuthMode('login'), className: `flex-1 rounded-lg px-3 py-2 text-sm font-semibold ${authMode === 'login' ? 'bg-cyan-500 text-slate-950' : 'text-slate-300'}`, children: "Login" }), _jsx("button", { type: "button", onClick: () => setAuthMode('register'), className: `flex-1 rounded-lg px-3 py-2 text-sm font-semibold ${authMode === 'register' ? 'bg-cyan-500 text-slate-950' : 'text-slate-300'}`, children: "Daftar" })] }), _jsx("p", { className: "text-xs uppercase tracking-[0.3em] text-cyan-400", children: authMode === 'login' ? 'Login dengan OTP' : 'Daftar akun baru' }), _jsx("h1", { className: "mt-3 text-3xl font-bold", children: authMode === 'login' ? 'Login' : 'Daftar' }), _jsx("p", { className: "mt-3 text-sm text-slate-400", children: authMode === 'login'
                            ? 'Jika akun sudah terdaftar, silakan login dengan OTP.'
                            : 'Buat akun baru dan verifikasi melalui OTP.' }), _jsxs("form", { onSubmit: handleSubmitAuth, className: "mt-6 space-y-4", children: [authMode === 'register' && (_jsxs("div", { children: [_jsx("label", { className: "mb-1 block text-sm text-slate-300", children: "Nama" }), _jsx("input", { value: authForm.name, onChange: (e) => setAuthForm((s) => ({ ...s, name: e.target.value })), className: "w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5", placeholder: "Contoh: Noel" })] })), _jsxs("div", { children: [_jsx("label", { className: "mb-1 block text-sm text-slate-300", children: "Nomor Telepon" }), _jsx("input", { value: authForm.phone, onChange: (e) => setAuthForm((s) => ({ ...s, phone: e.target.value })), className: "w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5", placeholder: "0812xxxxxxxx" })] }), _jsxs("div", { children: [_jsx("label", { className: "mb-1 block text-sm text-slate-300", children: "OTP" }), _jsx("input", { value: authForm.otp, onChange: (e) => setAuthForm((s) => ({ ...s, otp: e.target.value })), className: "w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5", placeholder: "123456", maxLength: 6 })] }), _jsxs("div", { className: "flex gap-2", children: [_jsx("button", { type: "button", onClick: handleRequestOtp, className: "flex-1 rounded-xl border border-cyan-600 px-3 py-3 text-sm font-semibold text-cyan-300", children: "Kirim OTP" }), _jsx("button", { type: "submit", className: "flex-1 rounded-xl bg-cyan-500 px-3 py-3 text-sm font-bold text-slate-950 transition hover:bg-cyan-400", children: authMode === 'login' ? 'Login dengan OTP' : 'Daftar akun' })] }), authMessage && (_jsx("div", { className: "rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 text-sm text-slate-200", children: authMessage }))] })] }) }));
    }
    return (_jsx("main", { className: "min-h-screen bg-slate-950 px-6 py-10 text-slate-100", children: _jsxs("div", { className: "mx-auto max-w-6xl", children: [_jsxs("header", { className: "mb-8 flex items-center justify-between", children: [_jsxs("div", { children: [_jsx("p", { className: "text-xs uppercase tracking-[0.25em] text-cyan-400", children: "Admin" }), _jsx("h1", { className: "mt-2 text-3xl font-bold", children: "Dashboard" })] }), _jsxs("div", { className: "flex gap-3", children: [_jsx("a", { href: "/", className: "rounded border border-slate-700 px-3 py-2 text-sm", children: "Home" }), _jsx("button", { type: "button", onClick: handleLogout, className: "rounded border border-red-700 px-3 py-2 text-sm text-red-200", children: "Logout" })] })] }), _jsxs("section", { className: "grid gap-4 md:grid-cols-4", children: [stats.map((item) => (_jsxs("div", { className: "rounded-2xl border border-slate-800 bg-slate-900 p-5", children: [_jsx("p", { className: "text-sm text-slate-400", children: item.label }), _jsx("p", { className: "mt-4 text-3xl font-bold text-cyan-400", children: item.value })] }, item.label))), _jsxs("div", { className: "rounded-2xl border border-slate-800 bg-slate-900 p-5", children: [_jsx("p", { className: "text-sm text-slate-400", children: "WhatsApp Bot Pairing" }), _jsx("div", { className: "mt-4", children: qr ? (_jsx("img", { src: `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(qr)}`, alt: "bot-qr" })) : (_jsx("p", { className: "text-sm text-slate-500", children: "QR not available yet. Open bot service and scan from admin." })) })] })] }), _jsxs("section", { className: "mt-8 rounded-2xl border border-slate-800 bg-slate-900 p-5", children: [_jsx("h2", { className: "text-xl font-semibold text-white", children: "Automatic Payment Verification" }), _jsx("p", { className: "mt-2 text-sm text-slate-400", children: "Token disimpan hanya di server. Jangan tempel token aktif di chat atau commit ke repository." }), _jsxs("form", { onSubmit: savePaymentIntegration, className: "mt-4 grid gap-3 md:grid-cols-2", children: [_jsx("input", { value: paymentSettings.merchantId, onChange: (e) => setPaymentSettings((s) => ({ ...s, merchantId: e.target.value })), placeholder: "Merchant ID", className: "rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm" }), _jsx("input", { value: paymentSettings.browserId, onChange: (e) => setPaymentSettings((s) => ({ ...s, browserId: e.target.value })), placeholder: "Browser ID", className: "rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm" }), _jsx("textarea", { value: paymentSettings.bearerToken, onChange: (e) => setPaymentSettings((s) => ({ ...s, bearerToken: e.target.value })), placeholder: "Bearer token baru", className: "min-h-24 rounded border border-slate-700 bg-slate-950 px-3 py-2 text-xs md:col-span-2" }), _jsx("textarea", { value: paymentSettings.refreshCookie, onChange: (e) => setPaymentSettings((s) => ({ ...s, refreshCookie: e.target.value })), placeholder: "refresh_token baru saja, tanpa Cookie: prefix", className: "min-h-24 rounded border border-slate-700 bg-slate-950 px-3 py-2 text-xs md:col-span-2" }), _jsx("input", { value: paymentSettings.amountScale, onChange: (e) => setPaymentSettings((s) => ({ ...s, amountScale: e.target.value })), inputMode: "numeric", placeholder: "Amount scale (default 100)", className: "rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm" }), _jsx("button", { type: "submit", disabled: savingPaymentSettings, className: "rounded bg-cyan-600 px-4 py-2 font-semibold text-white disabled:opacity-60", children: savingPaymentSettings ? 'Saving...' : 'Save payment settings' })] }), paymentMessage && _jsx("p", { className: "mt-3 rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-300", children: paymentMessage })] }), _jsxs("section", { className: "mt-8 rounded-2xl border border-slate-800 bg-slate-900 p-5", children: [_jsx("div", { className: "mb-4 flex items-center justify-between", children: _jsx("h2", { className: "text-xl font-semibold text-white", children: "Issue License" }) }), _jsxs("div", { className: "grid gap-3 md:grid-cols-2", children: [_jsxs("div", { children: [_jsx("label", { className: "text-sm text-slate-400", children: "Event Title" }), _jsx("input", { type: "text", value: issue.title, onChange: (e) => setIssue((s) => ({ ...s, title: e.target.value })), className: "w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-200", placeholder: "JAMUAN KASIH..." })] }), _jsxs("div", { children: [_jsx("label", { className: "text-sm text-slate-400", children: "Organizer (Wilayah/Gereja)" }), _jsx("input", { type: "text", value: issue.organizer, onChange: (e) => setIssue((s) => ({ ...s, organizer: e.target.value })), className: "w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-200", placeholder: "GETSEMANE" })] }), _jsxs("div", { children: [_jsx("label", { className: "text-sm text-slate-400", children: "Year" }), _jsx("input", { type: "number", value: issue.year, onChange: (e) => setIssue((s) => ({ ...s, year: Number(e.target.value) })), className: "w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-200" })] }), _jsxs("div", { children: [_jsx("label", { className: "text-sm text-slate-400", children: "License Duration" }), _jsxs("select", { value: issue.durationMonths, onChange: (e) => setIssue((s) => ({ ...s, durationMonths: Number(e.target.value) })), className: "w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-200", children: [_jsx("option", { value: 1, children: "1 month" }), _jsx("option", { value: 3, children: "3 months" }), _jsx("option", { value: 6, children: "6 months" }), _jsx("option", { value: 12, children: "12 months" })] })] })] }), _jsxs("div", { className: "grid gap-3 md:grid-cols-2 mt-4", children: [_jsxs("select", { value: issue.licenseType, onChange: (e) => setIssue((s) => ({ ...s, licenseType: e.target.value })), className: "w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-200", children: [_jsx("option", { value: "standard", children: "Standard" }), _jsx("option", { value: "pro", children: "Pro" }), _jsx("option", { value: "enterprise", children: "Enterprise" })] }), _jsxs("select", { value: issue.environment, onChange: (e) => setIssue((s) => ({ ...s, environment: e.target.value })), className: "w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-200", children: [_jsx("option", { value: "production", children: "Production" }), _jsx("option", { value: "development", children: "Development" })] })] }), _jsx("div", { className: "mt-4 text-right", children: _jsx("button", { onClick: issueLicense, disabled: issuingRef.current, className: "rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-4 py-2 font-semibold text-white", children: issuingRef.current ? 'Generating...' : 'Issue License' }) })] }), _jsxs("section", { className: "mt-8 rounded-2xl border border-slate-800 bg-slate-900 p-5", children: [_jsxs("div", { className: "mb-4 flex items-center justify-between", children: [_jsx("h2", { className: "text-xl font-semibold text-white", children: "Products" }), _jsx("button", { onClick: loadProducts, className: "rounded border border-slate-700 bg-slate-800 px-3 py-1.5 text-sm text-slate-200 hover:bg-slate-700", children: "Refresh" })] }), _jsxs("div", { className: "grid gap-4 md:grid-cols-2", children: [_jsx("div", { className: "space-y-3", children: products.map((p) => (_jsxs("div", { className: "rounded border border-slate-800 bg-slate-950 p-3", children: [_jsxs("div", { className: "flex items-center justify-between", children: [_jsxs("div", { children: [_jsx("div", { className: "text-sm text-slate-400", children: p.category }), _jsx("div", { className: "mt-1 font-semibold", children: p.name }), _jsxs("div", { className: "text-xs text-slate-400", children: [p.version, " \u2022 ", p.platform] })] }), _jsx("div", { className: "text-right", children: _jsxs("div", { className: "font-mono text-sm", children: [p.price, " ", p.currency] }) })] }), _jsx("textarea", { value: productScreenshots[p.id] || '', onChange: (e) => setProductScreenshots((current) => ({ ...current, [p.id]: e.target.value })), placeholder: "Screenshot URLs, one per line", className: "mt-3 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200" }), _jsx("button", { onClick: () => void saveProductScreenshots(p.id), className: "mt-2 rounded bg-cyan-600 px-3 py-1 text-xs text-white", children: "Save screenshots" })] }, p.id))) }), _jsxs("div", { className: "rounded border border-slate-800 bg-slate-950 p-4", children: [_jsx("h3", { className: "text-sm font-semibold text-white", children: "Create Product" }), _jsxs("div", { className: "mt-3 space-y-2 text-sm", children: [_jsx("input", { placeholder: "Name", value: newProduct.name, onChange: (e) => setNewProduct((s) => ({ ...s, name: e.target.value })), className: "w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-slate-200" }), _jsx("input", { placeholder: "Price", type: "number", value: newProduct.price, onChange: (e) => setNewProduct((s) => ({ ...s, price: Number(e.target.value) })), className: "w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-slate-200" }), _jsxs("select", { value: newProduct.category, onChange: (e) => setNewProduct((s) => ({ ...s, category: e.target.value })), className: "w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-slate-200", children: [_jsx("option", { children: "Event Software" }), _jsx("option", { children: "SaaS" }), _jsx("option", { children: "Utilities" })] }), _jsx("textarea", { placeholder: "Description", value: newProduct.description, onChange: (e) => setNewProduct((s) => ({ ...s, description: e.target.value })), className: "w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-slate-200" }), _jsx("textarea", { placeholder: "Screenshot URLs, one per line", value: newProduct.screenshots, onChange: (e) => setNewProduct((s) => ({ ...s, screenshots: e.target.value })), className: "w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-slate-200" }), _jsx("div", { className: "flex justify-end", children: _jsx("button", { onClick: createProduct, disabled: creating, className: "rounded bg-cyan-600 px-3 py-1.5 text-sm text-white", children: creating ? 'Creating...' : 'Create' }) })] })] })] })] }), _jsxs("section", { className: "mt-8 rounded-2xl border border-slate-800 bg-slate-900 p-5", children: [_jsxs("div", { className: "mb-4 flex items-center justify-between", children: [_jsx("h2", { className: "text-xl font-semibold text-white", children: "Licenses" }), _jsx("button", { onClick: loadLicenses, className: "rounded border border-slate-700 bg-slate-800 px-3 py-1.5 text-sm text-slate-200 hover:bg-slate-700", children: "Refresh" })] }), _jsx("div", { className: "overflow-x-auto", children: _jsxs("table", { className: "min-w-full text-left text-sm", children: [_jsx("thead", { className: "border-b border-slate-800 text-slate-400", children: _jsxs("tr", { children: [_jsx("th", { className: "py-3 pr-4", children: "License ID" }), _jsx("th", { className: "py-3 pr-4", children: "Title" }), _jsx("th", { className: "py-3 pr-4", children: "Wilayah" }), _jsx("th", { className: "py-3 pr-4", children: "Year" }), _jsx("th", { className: "py-3 pr-4", children: "Type" }), _jsx("th", { className: "py-3 pr-4", children: "Env" }), _jsx("th", { className: "py-3 pr-4", children: "Status" }), _jsx("th", { className: "py-3 pr-4", children: "Operating Date" }), _jsx("th", { className: "py-3 pr-4", children: "Expiration" }), _jsx("th", { className: "py-3 pr-4", children: "Action" })] }) }), _jsx("tbody", { children: licenses.map((license) => (_jsxs("tr", { className: "border-b border-slate-800", children: [_jsx("td", { className: "py-3 pr-4 font-mono text-xs text-cyan-300", children: license.licenseId }), _jsx("td", { className: "py-3 pr-4 text-xs", children: license.title || '—' }), _jsx("td", { className: "py-3 pr-4 text-xs", children: license.organizer || '—' }), _jsx("td", { className: "py-3 pr-4 text-xs", children: license.year || '—' }), _jsx("td", { className: "py-3 pr-4", children: license.licenseType }), _jsx("td", { className: "py-3 pr-4", children: license.environment }), _jsx("td", { className: "py-3 pr-4", children: _jsx("span", { className: `rounded px-2 py-1 text-xs ${license.status === 'active' ? 'bg-emerald-900/60 text-emerald-300' : license.status === 'expired' ? 'bg-amber-900/60 text-amber-300' : 'bg-red-900/60 text-red-300'}`, children: license.status }) }), _jsx("td", { className: "py-3 pr-4", children: license.operatingDate ? new Date(license.operatingDate).toLocaleDateString('id-ID') : '—' }), _jsx("td", { className: "py-3 pr-4", children: license.expiresAt ? new Date(license.expiresAt).toLocaleDateString('id-ID') : '—' }), _jsxs("td", { className: "py-3 pr-4 flex gap-2", children: [_jsx("button", { onClick: () => openEditLicense(license), disabled: savingId === license.id, className: "rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-60", children: "Edit" }), _jsx("button", { onClick: () => void deleteLicense(license.id), className: "rounded bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-500", children: "Delete" })] })] }, license.id))) })] }) }), editingLicense && (_jsx("div", { className: "fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4", children: _jsxs("form", { onSubmit: (event) => { event.preventDefault(); void saveLicenseEdit(); }, className: "w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900 p-6", children: [_jsx("h3", { className: "text-lg font-semibold", children: "Edit License" }), _jsxs("div", { className: "mt-4 grid gap-3 md:grid-cols-2", children: [_jsx("input", { "aria-label": "Title", value: editForm.title, onChange: (e) => setEditForm((s) => ({ ...s, title: e.target.value })), placeholder: "Title", className: "rounded border border-slate-700 bg-slate-950 px-3 py-2" }), _jsx("input", { "aria-label": "Wilayah", value: editForm.organizer, onChange: (e) => setEditForm((s) => ({ ...s, organizer: e.target.value })), placeholder: "Wilayah / Organizer", className: "rounded border border-slate-700 bg-slate-950 px-3 py-2" }), _jsx("input", { "aria-label": "Year", type: "number", value: editForm.year, onChange: (e) => setEditForm((s) => ({ ...s, year: e.target.value })), placeholder: "Year", className: "rounded border border-slate-700 bg-slate-950 px-3 py-2" }), _jsxs("label", { className: "text-xs text-slate-400", children: ["Operating date", _jsx("input", { "aria-label": "Operating date", type: "date", value: editForm.operatingDate, onChange: (e) => setEditForm((s) => ({ ...s, operatingDate: e.target.value })), className: "mt-1 w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200" })] }), _jsxs("label", { className: "text-xs text-slate-400", children: ["Expired date", _jsx("input", { "aria-label": "Expired date", type: "date", value: editForm.expiresAt, onChange: (e) => setEditForm((s) => ({ ...s, expiresAt: e.target.value })), className: "mt-1 w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200" })] })] }), _jsxs("div", { className: "mt-5 flex justify-end gap-2", children: [_jsx("button", { type: "button", onClick: () => setEditingLicense(null), className: "rounded bg-slate-700 px-4 py-2 text-sm", children: "Cancel" }), _jsx("button", { type: "submit", disabled: savingId === editingLicense.id, className: "rounded bg-emerald-600 px-4 py-2 text-sm font-semibold", children: "Save" })] })] }) }))] })] }) }));
}
