import { useCallback, useEffect, useState } from 'react';
import { KeyRound, LayoutDashboard, LogOut, ShoppingBag, User } from 'lucide-react';
import { SiteLayout } from '../components/site';
import { OtpLogin } from '../components/OtpLogin';

interface SessionUser { id: string; name: string; phone?: string; isAdmin?: boolean }
interface License { id: string; licenseId: string; compactCode?: string; title?: string; organizer?: string; licenseType: string; status: string; expiresAt?: string | null; environment: string }

export function AccountPage() {
  const [user, setUser] = useState<SessionUser | null | undefined>(undefined);
  const [licenses, setLicenses] = useState<License[]>([]);
  const [name, setName] = useState('');
  const [saved, setSaved] = useState('');

  const load = useCallback(async () => {
    const response = await fetch('/api/auth/me', { credentials: 'include' });
    const data = response.ok ? await response.json() : null;
    if (!data?.user) return setUser(null);
    setUser(data.user);
    setName(data.user.name || '');
    const lic = await fetch(`/api/licenses/customer/${data.user.id}`, { credentials: 'include' });
    setLicenses(lic.ok ? await lic.json() : []);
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

  return (
    <SiteLayout>
      <div className="container-page max-w-4xl py-10">
        {user === undefined && <div className="card h-40 animate-pulse bg-slate-100" />}
        {user === null && <OtpLogin title="Masuk ke akun Anda" onDone={() => void load()} />}
        {user && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-3xl font-extrabold tracking-tight">Halo, {user.name || 'Pelanggan'}</h1>
                <p className="text-slate-500">+{String(user.phone || '').replace(/\D/g, '')}</p>
              </div>
              <div className="flex gap-2">
                {user.isAdmin && <a href="/admin" className="btn-dark"><LayoutDashboard className="h-4 w-4" /> Dashboard admin</a>}
                <button className="btn-outline" onClick={() => void logout()}><LogOut className="h-4 w-4" /> Keluar</button>
              </div>
            </div>

            <div className="mt-8 grid gap-6 md:grid-cols-[1fr_320px]">
              <section className="card p-6">
                <h2 className="flex items-center gap-2 text-lg font-bold"><KeyRound className="h-5 w-5 text-blue-600" /> Lisensi saya</h2>
                {licenses.length === 0 ? <p className="mt-4 text-sm text-slate-500">Belum ada lisensi DonasiX3.</p> : (
                  <ul className="mt-4 divide-y divide-slate-100">
                    {licenses.map((license) => (
                      <li key={license.id} className="py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold">{license.title || license.licenseId}</span>
                          <span className={`badge ${license.status === 'active' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>{license.status}</span>
                        </div>
                        <div className="mt-1 font-mono text-sm text-slate-700">{license.compactCode || license.licenseId}</div>
                        <div className="text-xs text-slate-500">{license.licenseType} · {license.expiresAt ? `s.d. ${new Date(license.expiresAt).toLocaleDateString('id-ID')}` : 'tanpa batas'}</div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <div className="space-y-6">
                <section className="card p-6">
                  <h2 className="flex items-center gap-2 text-lg font-bold"><User className="h-5 w-5 text-blue-600" /> Profil</h2>
                  <label className="label mt-4" htmlFor="acc-name">Nama</label>
                  <input id="acc-name" className="input" value={name} onChange={(e) => setName(e.target.value)} />
                  <button className="btn-primary mt-3 w-full" disabled={!name.trim()} onClick={() => void saveName()}>Simpan</button>
                  {saved && <p className="mt-2 text-center text-sm text-slate-500">{saved}</p>}
                </section>
                <a href="/orders" className="card card-hover flex items-center gap-3 p-5 font-semibold"><ShoppingBag className="h-5 w-5 text-blue-600" /> Riwayat pesanan</a>
              </div>
            </div>
          </>
        )}
      </div>
    </SiteLayout>
  );
}
