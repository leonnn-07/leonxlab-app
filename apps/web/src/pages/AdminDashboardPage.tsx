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
] as const;
type SectionId = (typeof SECTIONS)[number]['id'];

function readHash(): SectionId {
  const id = window.location.hash.replace('#', '');
  return (SECTIONS.find((s) => s.id === id)?.id || 'overview') as SectionId;
}

type Me = { name: string; phone: string; isAdmin: boolean };

export function AdminDashboardPage() {
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [section, setSection] = useState<SectionId>(readHash);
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

  const go = (id: string) => {
    window.location.hash = id;
    setSection(readHash());
    setMenuOpen(false);
    window.scrollTo(0, 0);
  };

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    setMe(null);
  }

  if (me === undefined) return <div className="min-h-screen bg-[color:var(--page)]" />;
  if (!me || !me.isAdmin) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-[color:var(--page)] px-4">
        <a href="/" className="mb-6 flex items-center gap-2.5"><img src="/logo.png" alt="" width={32} height={32} className="rounded-md" /><span className="text-base font-semibold">LeonXLab Admin</span></a>
        {me && !me.isAdmin
          ? <div className="card max-w-md p-6 text-center"><p>Akun 0{me.phone.replace(/^62/, '')} bukan admin.</p><button className="btn-outline mt-4" onClick={() => void logout()}>Masuk dengan akun lain</button></div>
          : <div className="w-full max-w-md"><OtpLogin title="Masuk sebagai admin" onDone={() => void loadMe()} /></div>}
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-[color:var(--page)]">
      <header className="sticky top-0 z-30 flex h-12 items-center gap-3 border-b border-[color:var(--line)] bg-[#f3f3f3]/95 px-4 backdrop-blur">
        <button type="button" className="rounded px-2 py-1 text-sm hover:bg-black/[0.04] lg:hidden" onClick={() => setMenuOpen(!menuOpen)}>Menu</button>
        <a href="/" className="flex items-center gap-2"><img src="/logo.png" alt="" width={24} height={24} className="rounded" /><span className="text-sm font-semibold">LeonXLab</span></a>
        <span className="text-sm text-[color:var(--ink-3)]">/</span>
        <span className="text-sm">Admin</span>
        <div className="ml-auto flex items-center gap-1 text-[13px]">
          <a href="/" className="btn-ghost px-3 py-1">Toko</a>
          <span className="hidden px-2 text-[color:var(--ink-2)] sm:inline">{me.name} · 0{me.phone.replace(/^62/, '')}</span>
          <button className="btn-ghost px-3 py-1" onClick={() => void logout()}>Keluar</button>
        </div>
      </header>

      <div className="flex">
        <nav className={`${menuOpen ? 'block' : 'hidden'} fixed inset-y-12 left-0 z-20 w-56 border-r border-[color:var(--line)] bg-[#f3f3f3] p-2 lg:sticky lg:top-12 lg:block lg:h-[calc(100vh-48px)]`}>
          {SECTIONS.map((s) => (
            <button key={s.id} type="button" onClick={() => go(s.id)}
              className={`relative flex w-full items-center rounded px-3 py-2 text-left text-sm hover:bg-black/[0.04] ${section === s.id ? 'bg-black/[0.05] font-semibold' : ''}`}>
              {section === s.id && <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-[color:var(--accent)]" />}
              {s.label}
            </button>
          ))}
        </nav>
        <main className="min-w-0 flex-1 px-4 py-6 sm:px-8">
          <div className="mx-auto max-w-[1280px]">
            {section === 'overview' && <OverviewSection go={go} />}
            {section === 'orders' && <OrdersSection />}
            {section === 'licenses' && <LicensesSection go={go} />}
            {section === 'assign' && <AssignSection adminPhone={me.phone} />}
            {section === 'organizations' && <OrganizationsSection />}
            {section === 'products' && <ProductsSection />}
            {section === 'payments' && <PaymentsSection />}
            {section === 'lxpay' && <LxPaySection />}
            {section === 'otp' && <OtpSection />}
            {section === 'system' && <SystemSection />}
          </div>
        </main>
      </div>
    </div>
  );
}
