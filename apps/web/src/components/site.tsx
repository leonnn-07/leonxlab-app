import { useEffect, useState, type ReactNode } from 'react';
import { HandHeart, KeyRound, Menu, Package, ShoppingBag, X } from 'lucide-react';

/** Shared storefront pieces: header, footer, product helpers. */

export type Plan = { id: 'monthly' | 'yearly' | 'trial'; label: string; days: number; price: number; trial: boolean };
export type Product = {
  id: string;
  slug: string;
  name: string;
  category: string;
  description: string;
  price: number;
  platform: string;
  version: string;
  status?: string;
  features: string[];
  screenshots: string[];
  plans?: Plan[];
  testModeEnabled?: boolean;
};

export function rupiah(value: number) {
  return `Rp${Number(value || 0).toLocaleString('id-ID')}`;
}

function parseList(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map(String);
  try {
    const parsed = JSON.parse(String(raw || '[]'));
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function normalizeProduct(raw: any): Product {
  return {
    ...raw,
    price: Number(raw.price || 0),
    features: parseList(raw.features),
    screenshots: parseList(raw.screenshots),
    testModeEnabled: Boolean(raw.testModeEnabled),
  };
}

export function useProducts() {
  const [products, setProducts] = useState<Product[] | null>(null);
  useEffect(() => {
    fetch('/api/products')
      .then((r) => (r.ok ? r.json() : []))
      .then((rows: any[]) => setProducts(rows.filter((p) => p.status !== 'archived').map(normalizeProduct)))
      .catch(() => setProducts([]));
  }, []);
  return products;
}

export const PRODUCT_META: Record<string, { tagline: string; unit: string; color: string; icon: ReactNode }> = {
  donasix3: { tagline: 'Sistem tayangan donasi untuk acara', unit: '/bulan', color: 'from-rose-500 to-orange-400', icon: <HandHeart className="h-6 w-6" /> },
  'license-manager': { tagline: 'API lisensi untuk aplikasi Anda', unit: '/bulan', color: 'from-blue-600 to-indigo-500', icon: <KeyRound className="h-6 w-6" /> },
};

export function ProductIcon({ slug, size = 'md' }: { slug: string; size?: 'md' | 'lg' }) {
  const meta = PRODUCT_META[slug];
  const box = size === 'lg' ? 'h-14 w-14 rounded-2xl' : 'h-11 w-11 rounded-xl';
  return (
    <span className={`inline-flex shrink-0 items-center justify-center bg-gradient-to-br text-white shadow-sm ${box} ${meta?.color || 'from-slate-600 to-slate-500'}`}>
      {meta?.icon || <Package className="h-6 w-6" />}
    </span>
  );
}

function useSession() {
  const [phone, setPhone] = useState<string | null>(null);
  useEffect(() => {
    fetch('/api/auth/me', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => setPhone(data?.user?.phone || null))
      .catch(() => setPhone(null));
  }, []);
  return phone;
}

const NAV = [
  { href: '/', label: 'Beranda' },
  { href: '/store', label: 'Produk' },
  { href: '/docs/license-manager', label: 'Dokumentasi API' },
  { href: '/orders', label: 'Pesanan Saya' },
];

export function SiteHeader() {
  const phone = useSession();
  const [open, setOpen] = useState(false);
  const path = window.location.pathname;
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur">
      <div className="container-page flex h-16 items-center gap-6">
        <a href="/" className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white"><ShoppingBag className="h-5 w-5" /></span>
          <span className="text-lg font-extrabold tracking-tight">LeonXLab<span className="text-blue-600">.app</span></span>
        </a>
        <nav className="hidden flex-1 items-center gap-1 md:flex">
          {NAV.map((item) => (
            <a key={item.href} href={item.href}
              className={`rounded-lg px-3 py-2 text-sm font-medium transition ${path === item.href || (item.href !== '/' && path.startsWith(item.href)) ? 'bg-blue-50 text-blue-700' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'}`}>
              {item.label}
            </a>
          ))}
        </nav>
        <div className="hidden items-center gap-2 md:flex">
          <a href="/account" className="btn-ghost">{phone ? `+${phone.replace(/\D/g, '')}` : 'Masuk'}</a>
          <a href="/store" className="btn-primary">Beli Sekarang</a>
        </div>
        <button className="ml-auto rounded-lg p-2 text-slate-600 md:hidden" onClick={() => setOpen(!open)} aria-label="Menu">{open ? <X /> : <Menu />}</button>
      </div>
      {open && (
        <nav className="border-t border-slate-200 bg-white px-4 py-3 md:hidden">
          {[...NAV, { href: '/account', label: phone ? 'Akun Saya' : 'Masuk' }].map((item) => (
            <a key={item.href} href={item.href} className="block rounded-lg px-3 py-2.5 font-medium text-slate-700 hover:bg-slate-100">{item.label}</a>
          ))}
        </nav>
      )}
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-20 border-t border-slate-200 bg-white">
      <div className="container-page grid gap-8 py-12 sm:grid-cols-3">
        <div>
          <div className="text-lg font-extrabold">LeonXLab<span className="text-blue-600">.app</span></div>
          <p className="mt-2 text-sm text-slate-500">Software dan lisensi digital buatan Indonesia. Bayar dengan QRIS, lisensi aktif otomatis.</p>
        </div>
        <div>
          <div className="text-sm font-semibold">Produk</div>
          <ul className="mt-3 space-y-2 text-sm text-slate-500">
            <li><a href="/products/donasix3" className="hover:text-blue-600">DonasiX3</a></li>
            <li><a href="/products/license-manager" className="hover:text-blue-600">License Manager</a></li>
            <li><a href="/docs/license-manager" className="hover:text-blue-600">Dokumentasi API</a></li>
          </ul>
        </div>
        <div>
          <div className="text-sm font-semibold">Bantuan</div>
          <ul className="mt-3 space-y-2 text-sm text-slate-500">
            <li><a href="/orders" className="hover:text-blue-600">Lacak pesanan</a></li>
            <li><a href="https://wa.me/6285921352007" target="_blank" rel="noreferrer" className="hover:text-blue-600">WhatsApp 0859-2135-2007</a></li>
            <li><a href="/input" className="hover:text-blue-600">DonasiX3 Input App</a></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-slate-100 py-5 text-center text-xs text-slate-400">© {new Date().getFullYear()} LeonXLab. Pembayaran diproses oleh Pakasir.</div>
    </footer>
  );
}

export function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="flex-1">{children}</main>
      <SiteFooter />
    </div>
  );
}
