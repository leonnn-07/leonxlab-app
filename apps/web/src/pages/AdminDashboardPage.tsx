import React from 'react';

function formatIdr(value: number) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(value);
}

async function readApiResponse(response: Response) {
  const raw = await response.text();
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    return { ok: false, message: `Server mengembalikan respons tidak valid (${response.status}).` };
  }
}

interface LicenseRow {
  id: string;
  licenseId: string;
  referenceCode?: string;
  title?: string;
  organizer?: string;
  year?: number;
  environment: 'production' | 'development';
  licenseType: string;
  status: 'active' | 'expired' | 'revoked';
  operatingDate: string;
  expiresAt: string | null;
  createdAt: string;
}

export function AdminDashboardPage() {
  const [qr, setQr] = React.useState<string | null>(null);
  const [pakasirInfo, setPakasirInfo] = React.useState<{ configured: boolean; slug: string | null; webhookSecretConfigured: boolean; webhookUrl: string } | null>(null);
  const [gopayStatus, setGopayStatus] = React.useState<string>('');
  const [licenses, setLicenses] = React.useState<LicenseRow[]>([]);
  const [savingId, setSavingId] = React.useState<string | null>(null);
  const [overview, setOverview] = React.useState({
    totalCustomers: 0,
    totalOrders: 0,
    totalProducts: 0,
    activeLicenses: 0,
    revokedLicenses: 0,
    revenue: 0,
  });
  const [authStatus, setAuthStatus] = React.useState<'checking' | 'ok' | 'login'>('checking');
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
      if (!res.ok) throw new Error('Failed to load overview');
      const data = await readApiResponse(res);
      setOverview(data);
      setAuthStatus('ok');
    } catch (error) {
      console.error('Failed to load admin overview', error);
      setAuthStatus('login');
    }
  }, []);

  const loadLicenses = React.useCallback(async () => {
    try {
      const res = await fetch('/api/licenses');
      if (!res.ok) return;
      const data = await readApiResponse(res);
      setLicenses(data);
    } catch (e) {
      console.error('Failed to fetch licenses', e);
    }
  }, []);

  React.useEffect(() => {
    let mounted = true;
    async function fetchQr() {
      try {
        const res = await fetch('/api/admin/bot/qr', { credentials: 'include' });
        if (!res.ok || res.status === 204) { if (mounted) setQr(null); return; }
        const j = await res.json();
        if (mounted) setQr(j.image || null);
      } catch (e) {
        console.error(e);
      }
    }
    fetchQr();
    const t = setInterval(fetchQr, 3000);
    void loadOverview();
    void loadLicenses();
    fetch('/api/admin/payment-integration', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (mounted && j) { setPakasirInfo(j.pakasir || null); setGopayStatus(j.status || ''); } })
      .catch(() => undefined);
    return () => { mounted = false; clearInterval(t); };
  }, [loadLicenses, loadOverview]);

  const [products, setProducts] = React.useState<any[]>([]);
  const [creating, setCreating] = React.useState(false);
  const [newProduct, setNewProduct] = React.useState({ name: '', description: '', category: 'Event Software', platform: 'Windows', version: '1.0.0', price: 0, screenshots: '' });
  const [productScreenshots, setProductScreenshots] = React.useState<Record<string, string>>({});
  const [productPrices, setProductPrices] = React.useState<Record<string, string>>({});
  const [productTestModes, setProductTestModes] = React.useState<Record<string, boolean>>({});
  const [authMode, setAuthMode] = React.useState<'login' | 'register'>('login');
  const [authForm, setAuthForm] = React.useState({ name: '', phone: '', otp: '' });
  const [authMessage, setAuthMessage] = React.useState('');
  const [otpSent, setOtpSent] = React.useState(false);
  const [editingLicense, setEditingLicense] = React.useState<LicenseRow | null>(null);
  const [editForm, setEditForm] = React.useState({ title: '', organizer: '', year: '', expiresAt: '' });

  const loadProducts = React.useCallback(async () => {
    try {
      const res = await fetch('/api/products');
      if (!res.ok) return;
      const data = await readApiResponse(res);
      const visible = data.filter((product: any) => product.slug === 'donasix3' && product.status !== 'archived');
      setProducts(visible);
      setProductScreenshots(Object.fromEntries(visible.map((product: any) => {
        let screenshots = product.screenshots;
        if (typeof screenshots === 'string') {
          try { screenshots = JSON.parse(screenshots); } catch { screenshots = []; }
        }
        return [product.id, Array.isArray(screenshots) ? screenshots.join('\n') : ''];
      })));
      setProductPrices(Object.fromEntries(visible.map((product: any) => [product.id, String(product.price ?? 0)])));
      setProductTestModes(Object.fromEntries(visible.map((product: any) => [product.id, Boolean(product.testModeEnabled)])));
    } catch (e) {
      console.error('Failed to load products', e);
    }
  }, []);

  const saveProductSettings = async (productId: string, testModeOverride?: boolean) => {
    const screenshots = (productScreenshots[productId] || '').split('\n').map((url) => url.trim()).filter(Boolean);
    const testModeEnabled = testModeOverride ?? Boolean(productTestModes[productId]);
    const response = await fetch(`/api/products/${productId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ screenshots, price: Number(productPrices[productId] || 0), testModeEnabled }),
    });
    if (!response.ok) alert('Failed to save product settings');
    else await loadProducts();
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
    } catch (error) {
      setOtpSent(false);
      setAuthMessage(error instanceof Error ? error.message : 'Gagal mengirim OTP');
    }
  };

  const handleSubmitAuth = async (event: React.FormEvent) => {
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
    } catch (error) {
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
    } catch (error) {
      console.error('Logout failed', error);
    } finally {
      setAuthStatus('login');
      setAuthMessage('');
      setOtpSent(false);
      setAuthForm({ name: '', phone: '', otp: '' });
    }
  };

  const savePaymentIntegration = async (event: React.FormEvent) => {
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
      if (!response.ok) throw new Error(body.message || 'Gagal menyimpan konfigurasi pembayaran');
      setPaymentSettings((current) => ({ ...current, bearerToken: '', refreshCookie: '' }));
      setPaymentMessage('Konfigurasi tersimpan. Poller akan mengecek pembayaran setiap 15 detik.');
    } catch (error) {
      setPaymentMessage(error instanceof Error ? error.message : 'Gagal menyimpan konfigurasi pembayaran');
    } finally {
      setSavingPaymentSettings(false);
    }
  };

  const createProduct = async () => {
    setCreating(true);
    try {
      const res = await fetch('/api/products', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...newProduct, price: Number(newProduct.price), screenshots: newProduct.screenshots.split('\n').map((url) => url.trim()).filter(Boolean) })
      });
      if (!res.ok) throw new Error('Failed');
      setNewProduct({ name: '', description: '', category: 'Event Software', platform: 'Windows', version: '1.0.0', price: 0, screenshots: '' });
      await loadProducts();
    } catch (e) {
      alert('Failed to create product');
      console.error(e);
    } finally { setCreating(false); }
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
    if (!issue.title || !issue.organizer) return alert('Event title dan organizer wajib diisi');
    issuingRef.current = true;
    try {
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
      if (!res.ok) throw new Error('failed');
      const data = await res.json();
      alert(`License issued!\n\nCompact Code: ${data.compactCode}\n\nOffline Code copied to clipboard.`);
      await navigator.clipboard.writeText(data.offlineLicenseCode);
      await loadLicenses();
    } catch (e) {
      console.error(e);
      alert('Failed to issue license');
    } finally { issuingRef.current = false; }
  };

  const updateLicense = async (id: string, expiresAt: string | null) => {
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
    } catch (error) {
      console.error(error);
      alert('Failed to update license expiry');
    } finally {
      setSavingId(null);
    }
  };

  const openEditLicense = (license: LicenseRow) => {
    setEditingLicense(license);
    setEditForm({
      title: license.title || '',
      organizer: license.organizer || '',
      year: license.year ? String(license.year) : '',
      expiresAt: license.expiresAt ? license.expiresAt.slice(0, 10) : '',
    });
  };

  const saveLicenseEdit = async () => {
    if (!editingLicense) return;
    setSavingId(editingLicense.id);
    try {
      const response = await fetch(`/api/licenses/${editingLicense.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: editForm.title,
          organizer: editForm.organizer,
          year: Number(editForm.year),
          expiresAt: editForm.expiresAt ? new Date(`${editForm.expiresAt}T23:59:59Z`).toISOString() : null,
        }),
      });
      if (!response.ok) throw new Error('Failed to update license');
      await loadLicenses();
      setEditingLicense(null);
    } catch (error) {
      alert(error instanceof Error ? error.message : 'Failed to update license');
    } finally {
      setSavingId(null);
    }
  };

  const deleteLicense = async (id: string) => {
    if (!window.confirm('Delete this license?')) return;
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
    return (
      <main className="min-h-screen bg-slate-950 px-4 py-10 text-slate-100">
        <div className="mx-auto max-w-md rounded-3xl border border-slate-800 bg-slate-900 p-8 shadow-2xl">
          <div className="mb-5 flex rounded-xl border border-slate-700 bg-slate-950/80 p-1">
            <button
              type="button"
              onClick={() => setAuthMode('login')}
              className={`flex-1 rounded-lg px-3 py-2 text-sm font-semibold ${authMode === 'login' ? 'bg-cyan-500 text-slate-950' : 'text-slate-300'}`}
            >
              Login
            </button>
            <button
              type="button"
              onClick={() => setAuthMode('register')}
              className={`flex-1 rounded-lg px-3 py-2 text-sm font-semibold ${authMode === 'register' ? 'bg-cyan-500 text-slate-950' : 'text-slate-300'}`}
            >
              Daftar
            </button>
          </div>

          <p className="text-xs uppercase tracking-[0.3em] text-cyan-400">{authMode === 'login' ? 'Login dengan OTP' : 'Daftar akun baru'}</p>
          <h1 className="mt-3 text-3xl font-bold">{authMode === 'login' ? 'Login' : 'Daftar'}</h1>
          <p className="mt-3 text-sm text-slate-400">
            {authMode === 'login'
              ? 'Jika akun sudah terdaftar, silakan login dengan OTP.'
              : 'Buat akun baru dan verifikasi melalui OTP.'}
          </p>

          <form onSubmit={handleSubmitAuth} className="mt-6 space-y-4">
            {authMode === 'register' && (
              <div>
                <label className="mb-1 block text-sm text-slate-300">Nama</label>
                <input value={authForm.name} onChange={(e) => setAuthForm((s) => ({ ...s, name: e.target.value }))} className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5" placeholder="Contoh: Noel" />
              </div>
            )}
            <div>
              <label className="mb-1 block text-sm text-slate-300">Nomor Telepon</label>
              <input value={authForm.phone} onChange={(e) => setAuthForm((s) => ({ ...s, phone: e.target.value }))} className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5" placeholder="0812xxxxxxxx" />
            </div>
            <div>
              <label className="mb-1 block text-sm text-slate-300">OTP</label>
              <input value={authForm.otp} onChange={(e) => setAuthForm((s) => ({ ...s, otp: e.target.value }))} className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5" placeholder="123456" maxLength={6} />
            </div>

            <div className="flex gap-2">
              <button type="button" onClick={handleRequestOtp} className="flex-1 rounded-xl border border-cyan-600 px-3 py-3 text-sm font-semibold text-cyan-300">
                Kirim OTP
              </button>
              <button type="submit" className="flex-1 rounded-xl bg-cyan-500 px-3 py-3 text-sm font-bold text-slate-950 transition hover:bg-cyan-400">
                {authMode === 'login' ? 'Login dengan OTP' : 'Daftar akun'}
              </button>
            </div>

            {authMessage && (
              <div className="rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 text-sm text-slate-200">{authMessage}</div>
            )}
          </form>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-950 px-6 py-10 text-slate-100">
      <div className="mx-auto max-w-6xl">
        <header className="mb-8 flex items-center justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.25em] text-cyan-400">Admin</p>
            <h1 className="mt-2 text-3xl font-bold">Dashboard</h1>
          </div>
          <div className="flex gap-3">
            <a href="/" className="rounded border border-slate-700 px-3 py-2 text-sm">Home</a>
            <button type="button" onClick={handleLogout} className="rounded border border-red-700 px-3 py-2 text-sm text-red-200">Logout</button>
          </div>
        </header>

        <section className="grid gap-4 md:grid-cols-4">
          {stats.map((item) => (
            <div key={item.label} className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
              <p className="text-sm text-slate-400">{item.label}</p>
              <p className="mt-4 text-3xl font-bold text-cyan-400">{item.value}</p>
            </div>
          ))}
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <p className="text-sm text-slate-400">WhatsApp Bot Pairing</p>
            <div className="mt-4">
              {qr ? (
                <img src={qr} alt="WhatsApp bot pairing QR" className="rounded bg-white p-2" />
              ) : (
                <p className="text-sm text-slate-500">QR not available yet. Open bot service and scan from admin.</p>
              )}
            </div>
          </div>
        </section>

        <section className="mt-8 rounded-2xl border border-slate-800 bg-slate-900 p-5">
          {pakasirInfo && (
            <div className="mb-6 rounded-xl border border-slate-800 bg-slate-950 p-4 text-sm">
              <h3 className="font-semibold text-white">Pakasir (pembayaran utama)</h3>
              <p className="mt-2 text-slate-300">Status: {pakasirInfo.configured ? `aktif · project ${pakasirInfo.slug}` : 'belum dikonfigurasi (PAKASIR_SLUG / PAKASIR_API_KEY)'}</p>
              <p className="text-slate-300">Webhook secret: {pakasirInfo.webhookSecretConfigured ? 'terpasang' : 'belum diisi'}</p>
              <p className="mt-2 text-slate-400">Isi Webhook URL di dashboard Pakasir: <code className="select-all text-cyan-300">{pakasirInfo.webhookUrl}</code></p>
            </div>
          )}
          <h2 className="text-xl font-semibold text-white">GoPay QRIS (cadangan){gopayStatus ? ` · ${gopayStatus}` : ''}</h2>
          <p className="mt-2 text-sm text-slate-400">Token disimpan hanya di server. Jangan tempel token aktif di chat atau commit ke repository.</p>
          <form onSubmit={savePaymentIntegration} className="mt-4 grid gap-3 md:grid-cols-2">
            <input value={paymentSettings.merchantId} onChange={(e) => setPaymentSettings((s) => ({ ...s, merchantId: e.target.value }))} placeholder="Merchant ID" className="rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
            <input value={paymentSettings.browserId} onChange={(e) => setPaymentSettings((s) => ({ ...s, browserId: e.target.value }))} placeholder="Browser ID" className="rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
            <textarea value={paymentSettings.bearerToken} onChange={(e) => setPaymentSettings((s) => ({ ...s, bearerToken: e.target.value }))} placeholder="Bearer token baru" className="min-h-24 rounded border border-slate-700 bg-slate-950 px-3 py-2 text-xs md:col-span-2" />
            <textarea value={paymentSettings.refreshCookie} onChange={(e) => setPaymentSettings((s) => ({ ...s, refreshCookie: e.target.value }))} placeholder="refresh_token baru saja, tanpa Cookie: prefix" className="min-h-24 rounded border border-slate-700 bg-slate-950 px-3 py-2 text-xs md:col-span-2" />
            <input value={paymentSettings.amountScale} onChange={(e) => setPaymentSettings((s) => ({ ...s, amountScale: e.target.value }))} inputMode="numeric" placeholder="Amount scale (default 100)" className="rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm" />
            <button type="submit" disabled={savingPaymentSettings} className="rounded bg-cyan-600 px-4 py-2 font-semibold text-white disabled:opacity-60">{savingPaymentSettings ? 'Saving...' : 'Save payment settings'}</button>
          </form>
          {paymentMessage && <p className="mt-3 rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-300">{paymentMessage}</p>}
        </section>

        <section className="mt-8 rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-xl font-semibold text-white">Issue License</h2>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <label className="text-sm text-slate-400">Event Title</label>
              <input type="text" value={issue.title} onChange={(e) => setIssue((s) => ({ ...s, title: e.target.value }))} className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-200" placeholder="JAMUAN KASIH..." />
            </div>
            <div>
              <label className="text-sm text-slate-400">Organizer (Wilayah/Gereja)</label>
              <input type="text" value={issue.organizer} onChange={(e) => setIssue((s) => ({ ...s, organizer: e.target.value }))} className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-200" placeholder="GETSEMANE" />
            </div>
            <div>
              <label className="text-sm text-slate-400">Year</label>
              <input type="number" value={issue.year} onChange={(e) => setIssue((s) => ({ ...s, year: Number(e.target.value) }))} className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-200" />
            </div>
            <div>
              <label className="text-sm text-slate-400">License Duration</label>
              <select value={issue.durationMonths} onChange={(e) => setIssue((s) => ({ ...s, durationMonths: Number(e.target.value) }))} className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-200">
                <option value={1}>1 month</option>
                <option value={3}>3 months</option>
                <option value={6}>6 months</option>
                <option value={12}>12 months</option>
              </select>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2 mt-4">
            <select value={issue.licenseType} onChange={(e) => setIssue((s) => ({ ...s, licenseType: e.target.value }))} className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-200">
              <option value="standard">Standard</option>
              <option value="pro">Pro</option>
              <option value="enterprise">Enterprise</option>
            </select>

            <select value={issue.environment} onChange={(e) => setIssue((s) => ({ ...s, environment: e.target.value }))} className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-200">
              <option value="production">Production</option>
              <option value="development">Development</option>
            </select>
          </div>
          <div className="mt-4 text-right">
            <button onClick={issueLicense} disabled={issuingRef.current} className="rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-4 py-2 font-semibold text-white">
              {issuingRef.current ? 'Generating...' : 'Issue License'}
            </button>
          </div>
        </section>

        <section className="mt-8 rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-xl font-semibold text-white">Products</h2>
            <button onClick={loadProducts} className="rounded border border-slate-700 bg-slate-800 px-3 py-1.5 text-sm text-slate-200 hover:bg-slate-700">Refresh</button>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-3">
              {products.map((p) => (
                <div key={p.id} className="rounded border border-slate-800 bg-slate-950 p-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-sm text-slate-400">{p.category}</div>
                      <div className="mt-1 font-semibold">{p.name}</div>
                      <div className="text-xs text-slate-400">{p.version} • {p.platform}</div>
                    </div>
                    <div className="text-right">
                      <div className="font-mono text-sm">{Number(p.price).toLocaleString('id-ID')} {p.currency}</div>
                    </div>
                  </div>
                    <textarea
                      value={productScreenshots[p.id] || ''}
                      onChange={(e) => setProductScreenshots((current) => ({ ...current, [p.id]: e.target.value }))}
                      placeholder="Screenshot URLs, one per line"
                      className="mt-3 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200"
                    />
                    <label className="mt-3 block text-xs text-slate-400">Harga dasar bulanan (IDR)</label>
                    <input
                      type="number"
                      min="0"
                      value={productPrices[p.id] || ''}
                      onChange={(e) => setProductPrices((current) => ({ ...current, [p.id]: e.target.value }))}
                      className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-sm text-slate-200"
                    />
                    <button onClick={() => void saveProductSettings(p.id)} className="mt-2 rounded bg-cyan-600 px-3 py-1 text-xs text-white">Simpan harga & media</button>
                    <div className="mt-4 flex items-center justify-between gap-3 rounded border border-amber-500/30 bg-amber-500/10 p-3">
                      <label className="flex items-center gap-2 text-sm text-slate-200">
                      <input type="checkbox" checked={Boolean(productTestModes[p.id])} onChange={(e) => setProductTestModes((current) => ({ ...current, [p.id]: e.target.checked }))} />
                      Aktifkan testing Rp 1
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          const nextValue = !Boolean(productTestModes[p.id]);
                          setProductTestModes((current) => ({ ...current, [p.id]: nextValue }));
                          void saveProductSettings(p.id, nextValue);
                        }}
                        className="shrink-0 rounded bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
                      >
                        {productTestModes[p.id] ? 'Matikan' : 'Aktifkan'}
                      </button>
                    </div>
                </div>
              ))}
            </div>

            <div className="rounded border border-slate-800 bg-slate-950 p-4">
              <h3 className="text-sm font-semibold text-white">Create Product</h3>
              <div className="mt-3 space-y-2 text-sm">
                <input placeholder="Name" value={newProduct.name} onChange={(e) => setNewProduct((s) => ({ ...s, name: e.target.value }))} className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-slate-200" />
                <input placeholder="Price" type="number" value={newProduct.price} onChange={(e) => setNewProduct((s) => ({ ...s, price: Number(e.target.value) }))} className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-slate-200" />
                <select value={newProduct.category} onChange={(e) => setNewProduct((s) => ({ ...s, category: e.target.value }))} className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-slate-200">
                  <option>Event Software</option>
                  <option>SaaS</option>
                  <option>Utilities</option>
                </select>
                <textarea placeholder="Description" value={newProduct.description} onChange={(e) => setNewProduct((s) => ({ ...s, description: e.target.value }))} className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-slate-200" />
                <textarea placeholder="Screenshot URLs, one per line" value={newProduct.screenshots} onChange={(e) => setNewProduct((s) => ({ ...s, screenshots: e.target.value }))} className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-slate-200" />
                <div className="flex justify-end">
                  <button onClick={createProduct} disabled={creating} className="rounded bg-cyan-600 px-3 py-1.5 text-sm text-white">{creating ? 'Creating...' : 'Create'}</button>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="mt-8 rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-xl font-semibold text-white">Licenses</h2>
            <button onClick={loadLicenses} className="rounded border border-slate-700 bg-slate-800 px-3 py-1.5 text-sm text-slate-200 hover:bg-slate-700">Refresh</button>
          </div>

          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="py-3 pr-4">License ID</th>
                  <th className="py-3 pr-4">Title</th>
                  <th className="py-3 pr-4">Wilayah</th>
                  <th className="py-3 pr-4">Year</th>
                  <th className="py-3 pr-4">Type</th>
                  <th className="py-3 pr-4">Env</th>
                  <th className="py-3 pr-4">Status</th>
                  <th className="py-3 pr-4">Tanggal</th>
                  <th className="py-3 pr-4">Expiration</th>
                  <th className="py-3 pr-4">Action</th>
                </tr>
              </thead>
              <tbody>
                {licenses.map((license) => (
                  <tr key={license.id} className="border-b border-slate-800">
                    <td className="py-3 pr-4 font-mono text-xs text-cyan-300">{license.licenseId}</td>
                    <td className="py-3 pr-4 text-xs">{license.title || '—'}</td>
                    <td className="py-3 pr-4 text-xs">{license.organizer || '—'}</td>
                    <td className="py-3 pr-4 text-xs">{license.year || '—'}</td>
                    <td className="py-3 pr-4">{license.licenseType}</td>
                    <td className="py-3 pr-4">{license.environment}</td>
                    <td className="py-3 pr-4">
                      <span className={`rounded px-2 py-1 text-xs ${license.status === 'active' ? 'bg-emerald-900/60 text-emerald-300' : license.status === 'expired' ? 'bg-amber-900/60 text-amber-300' : 'bg-red-900/60 text-red-300'}`}>
                        {license.status}
                      </span>
                    </td>
                    <td className="py-3 pr-4">{license.operatingDate ? new Date(license.operatingDate).toLocaleDateString('id-ID') : '—'}</td>
                    <td className="py-3 pr-4">
                      {license.expiresAt ? new Date(license.expiresAt).toLocaleDateString('id-ID') : '—'}
                    </td>
                    <td className="py-3 pr-4 flex gap-2">
                      <button
                        onClick={() => openEditLicense(license)}
                        disabled={savingId === license.id}
                        className="rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-60"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => void deleteLicense(license.id)}
                        className="rounded bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-500"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {editingLicense && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
              <form onSubmit={(event) => { event.preventDefault(); void saveLicenseEdit(); }} className="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900 p-6">
                <h3 className="text-lg font-semibold">Edit License</h3>
                <div className="mt-4 grid gap-3 md:grid-cols-2">
                  <input aria-label="Title" value={editForm.title} onChange={(e) => setEditForm((s) => ({ ...s, title: e.target.value }))} placeholder="Title" className="rounded border border-slate-700 bg-slate-950 px-3 py-2" />
                  <input aria-label="Wilayah" value={editForm.organizer} onChange={(e) => setEditForm((s) => ({ ...s, organizer: e.target.value }))} placeholder="Wilayah / Organizer" className="rounded border border-slate-700 bg-slate-950 px-3 py-2" />
                  <input aria-label="Year" type="number" value={editForm.year} onChange={(e) => setEditForm((s) => ({ ...s, year: e.target.value }))} placeholder="Year" className="rounded border border-slate-700 bg-slate-950 px-3 py-2" />
                  <label className="text-xs text-slate-400">Expired date<input aria-label="Expired date" type="date" value={editForm.expiresAt} onChange={(e) => setEditForm((s) => ({ ...s, expiresAt: e.target.value }))} className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200" /></label>
                </div>
                <div className="mt-5 flex justify-end gap-2">
                  <button type="button" onClick={() => setEditingLicense(null)} className="rounded bg-slate-700 px-4 py-2 text-sm">Cancel</button>
                  <button type="submit" disabled={savingId === editingLicense.id} className="rounded bg-emerald-600 px-4 py-2 text-sm font-semibold">Save</button>
                </div>
              </form>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
