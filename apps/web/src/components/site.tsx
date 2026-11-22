import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { EmailGateWatcher } from './EmailGate';
import { Link, useLocation } from 'react-router-dom';
import { PromoVideoAd } from './PromoVideoAd';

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
  icon: string | null;
  tagline: string;
  publisher: string;
  plans?: Plan[];
  testModeEnabled?: boolean;
  download: DownloadInfo | null;
};

export type DownloadInfo = { version: string | null; fileName: string | null; fileSize: number | null; requiresPassword: boolean; access: 'login' | 'granted' };

/** Store label: free apps say "Available", paid products show their price. */
export function priceLabel(product: Pick<Product, 'price' | 'slug' | 'category' | 'platform'>) {
  if (product.price <= 0) return 'Available';
  return `${rupiah(product.price)}${isSubscription(product) ? ' /bulan' : ''}`;
}

export function fileSizeLabel(bytes: number | null) {
  if (!bytes) return '';
  return bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function rupiah(value: number) {
  return `Rp${Number(value || 0).toLocaleString('id-ID')}`;
}

/** 6285117571834 → 0851-1757-1834 */
export function localPhone(international: string) {
  const local = `0${String(international).replace(/\D/g, '').replace(/^62/, '')}`;
  return local.replace(/^(\d{4})(\d{4})(\d+)$/, '$1-$2-$3');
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

const FALLBACK_TAGLINE: Record<string, string> = {
  donasix3: 'Tayangan donasi live untuk acara penggalangan dana',
  'license-manager': 'API lisensi dan aktivasi perangkat untuk aplikasi Anda',
  releasehub: 'Update otomatis dan distribusi installer aplikasi desktop',
};

export function normalizeProduct(raw: any): Product {
  return {
    ...raw,
    price: Number(raw.price || 0),
    features: parseList(raw.features),
    screenshots: parseList(raw.screenshots),
    icon: raw.icon || null,
    tagline: raw.tagline || FALLBACK_TAGLINE[raw.slug] || '',
    publisher: raw.publisher || 'LeonXLab',
    download: raw.download || null,
    testModeEnabled: Boolean(raw.testModeEnabled),
  };
}

/**
 * Store sections: free downloadable apps ("Aplikasi", label Available), paid licensed software
 * such as Fabiola ("Lisensi"), and subscription services for developers.
 */
export type StoreGroup = 'app' | 'license' | 'developer';
export function storeGroup(product: Pick<Product, 'price' | 'category' | 'platform' | 'slug'>): StoreGroup {
  if (Number(product.price || 0) <= 0) return 'app';
  return isSubscription(product) ? 'developer' : 'license';
}

export function isSubscription(product: Pick<Product, 'slug' | 'category' | 'platform'>) {
  return product.platform === 'API' || product.category === 'SaaS';
}

export function useProducts() {
  const [products, setProducts] = useState<Product[] | null>(null);
  useEffect(() => {
    fetch('/api/products')
      .then((r) => (r.ok ? r.json() : []))
      .then((rows: any[]) => setProducts(rows.filter((p) => p.status === 'published').map(normalizeProduct)))
      .catch(() => setProducts([]));
  }, []);
  return products;
}

let configPromise: Promise<{ csWhatsapp: string }> | null = null;
export function useSiteConfig() {
  const [value, setValue] = useState({ csWhatsapp: '6285117571834' });
  useEffect(() => {
    configPromise ??= fetch('/api/config').then((r) => (r.ok ? r.json() : value)).catch(() => value);
    let alive = true;
    void configPromise.then((cfg) => { if (alive && cfg?.csWhatsapp) setValue(cfg); });
    return () => { alive = false; };
  }, []);
  return value;
}

/** Product icon uploaded by the admin; falls back to a neutral monogram tile. */
export function AppIcon({ product, size = 64, className = '' }: { product: Pick<Product, 'name' | 'icon'> & { slug?: string }; size?: number; className?: string }) {
  const radius = Math.max(6, Math.round(size * 0.18));
  if (product.icon) {
    return <img src={product.icon} alt="" width={size} height={size} className={`shrink-0 object-cover ${className}`} style={{ width: size, height: size, borderRadius: radius }} />;
  }
  const letters = product.name.replace(/[^A-Za-z0-9 ]/g, '').split(/\s+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || '?';
  return (
    <span className={`inline-flex shrink-0 select-none items-center justify-center bg-[color:var(--brand-navy)] font-semibold text-[color:var(--brand-cyan)] ${className}`}
      style={{ width: size, height: size, borderRadius: radius, fontSize: Math.round(size * 0.36) }}>
      {letters}
    </span>
  );
}

function useSession() {
  const [user, setUser] = useState<{ phone: string; email?: string; name?: string; emailVerifiedAt?: string | null } | null>(null);
  useEffect(() => {
    fetch('/api/auth/me', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => setUser(data?.user ? { phone: data.user.phone || '', email: data.user.email, name: data.user.name, emailVerifiedAt: data.user.emailVerifiedAt } : null))
      .catch(() => setUser(null));
  }, []);
  return user;
}

const NAV = [
  { href: '/', label: 'Beranda', match: (p: string) => p === '/' },
  { href: '/store', label: 'Produk', match: (p: string) => p.startsWith('/store') || p.startsWith('/products') },
  { href: '/docs', label: 'Dokumentasi', match: (p: string) => p.startsWith('/docs') || p.startsWith('/console') },
  { href: '/status', label: 'Status', match: (p: string) => p.startsWith('/status') },
];

const DOCS = [
  { href: '/docs/license-manager', label: 'API Lisensi', note: 'License Manager' },
  { href: '/docs/releasehub', label: 'API Update & Installer', note: 'ReleaseHub' },
  { href: '/docs/lxpay', label: 'API Pembayaran LxPay', note: 'Payment gateway QRIS' },
  { href: '/docs/otp', label: 'API OTP WhatsApp', note: 'LxOTP' },
  { href: '/docs/otp/panduan', label: 'Panduan OTP', note: 'Tanya-jawab pemakaian' },
  { href: '/console/releasehub', label: 'Konsol ReleaseHub', note: 'Kelola versi & file' },
  { href: '/console/otp', label: 'Konsol LxOTP', note: 'Saldo & kirim OTP' },
  { href: '/lxpay', label: 'LxPay Pembayaran', note: 'Masuk sebagai merchant LxPay' },
];

function DocsMenu({ active }: { active: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => { if (!ref.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
        className={`inline-flex items-center gap-1 rounded px-3 py-1.5 text-sm transition-colors hover:bg-black/[0.04] ${active ? 'font-semibold' : ''}`}>
        <span>Dokumentasi</span>
        <svg aria-hidden width="10" height="10" viewBox="0 0 10 10" className={`shrink-0 text-[color:var(--ink-3)] transition-transform ${open ? 'rotate-180' : ''}`}>
          <path d="M1.5 3.5 5 7l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <div className="absolute left-0 top-full z-50 mt-1 w-64 rounded-lg border border-[color:var(--line)] bg-white p-1 shadow-[0_8px_16px_rgba(0,0,0,0.14)]">
          {DOCS.map((item) => (
            <Link key={item.href} to={item.href} onClick={() => setOpen(false)} className="block rounded px-3 py-2 hover:bg-black/[0.04]">
              <div className="text-sm">{item.label}</div>
              <div className="text-xs text-[color:var(--ink-2)]">{item.note}</div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export function SiteHeader() {
  const session = useSession();
  const phone = session?.phone || '';
  const [open, setOpen] = useState(false);
  const path = useLocation().pathname;
  const [query, setQuery] = useState(() => new URLSearchParams(window.location.search).get('q') || '');
  const search = (event: FormEvent) => {
    event.preventDefault();
    window.location.href = query.trim() ? `/store?q=${encodeURIComponent(query.trim())}` : '/store';
  };
  return (
    <header className="sticky top-0 z-40 border-b border-[color:var(--line)] bg-[#f3f3f3]/95 backdrop-blur">
      <div className="container-page flex h-14 items-center gap-4">
        <a href="/" className="flex shrink-0 items-center gap-2.5">
          <img src="/logo.png" alt="" width={28} height={28} className="rounded-md" />
          <span className="flex flex-col leading-none">
            <span className="text-[15px] font-semibold">LeonXLab</span>
            <span className="mt-0.5 text-[9px] font-medium tracking-wide text-[color:var(--ink-2)]">PT LUMINOUS LEON LABS</span>
          </span>
        </a>
        <nav className="ml-2 hidden items-center gap-0.5 lg:flex">
          {NAV.map((item) => item.href === '/docs'
            ? <DocsMenu key={item.href} active={item.match(path)} />
            : (
              <Link key={item.href} to={item.href} className={`relative rounded px-3 py-1.5 text-sm transition-colors hover:bg-black/[0.04] ${item.match(path) ? 'font-semibold' : ''}`}>
                {item.label}
                {item.match(path) && <span className="absolute inset-x-3 -bottom-[9px] h-[3px] rounded-full bg-[color:var(--accent)]" />}
              </Link>
            ))}
        </nav>
        <form onSubmit={search} className="mx-auto hidden w-full max-w-md md:block">
          <input value={query} onChange={(e) => setQuery(e.target.value)} type="search" placeholder="Cari aplikasi dan layanan"
            className="w-full rounded border border-[color:var(--line-strong)] bg-white/80 px-3 py-[6px] text-sm outline-none placeholder:text-[color:var(--ink-3)] focus:border-b-2 focus:border-b-[color:var(--accent)] focus:bg-white" />
        </form>
        <div className="ml-auto hidden shrink-0 items-center gap-1 md:flex">
          <a href="/orders" className="btn-ghost">Pesanan</a>
          <a href="/account" className="btn-outline">{phone ? `0${phone.replace(/\D/g, '').replace(/^62/, '')}` : 'Masuk'}</a>

        </div>
        <button className="ml-auto rounded px-3 py-1.5 text-sm hover:bg-black/[0.04] md:hidden" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? 'Tutup' : 'Menu'}</button>
      </div>
      {open && (
        <nav className="border-t border-[color:var(--line)] bg-white px-4 py-2 md:hidden">
          <form onSubmit={search} className="py-2"><input value={query} onChange={(e) => setQuery(e.target.value)} type="search" placeholder="Cari aplikasi" className="input" /></form>
          {[...NAV.filter((n) => n.href !== '/docs'), ...DOCS, { href: '/orders', label: 'Pesanan' }, { href: '/account', label: phone ? 'Akun saya' : 'Masuk' }].map((item) => (
            <Link key={item.href} to={item.href} className="block rounded px-3 py-2.5 text-sm hover:bg-black/[0.04]" onClick={() => setOpen(false)}>{item.label}</Link>
          ))}
        </nav>
      )}
    </header>
  );
}

export function SiteFooter() {
  const { csWhatsapp } = useSiteConfig();
  const columns: { title: string; links: { href: string; label: string; detail?: string; external?: boolean }[] }[] = [
    { title: 'Produk', links: [
      { href: '/store?kategori=aplikasi', label: 'Aplikasi' },
      { href: '/store?kategori=lisensi', label: 'Lisensi Fabiola' },
      { href: '/store?kategori=developer', label: 'Layanan developer' },
      { href: '/store', label: 'Semua produk' },
    ] },
    { title: 'Developer', links: [
      { href: '/docs/license-manager', label: 'API Lisensi' },
      { href: '/docs/releasehub', label: 'API Update & Installer' },
      { href: '/docs/otp', label: 'API OTP' },
      { href: '/docs/otp/panduan', label: 'Panduan OTP' },
      { href: '/docs/lxpay', label: 'API Pembayaran LxPay' },
      { href: '/lxpay', label: 'Dashboard LxPay' },
      { href: '/console/releasehub', label: 'Konsol ReleaseHub' },
      { href: '/status', label: 'Status layanan' },
    ] },
    { title: 'Dukungan', links: [
      { href: '/orders', label: 'Lacak pesanan' },
      { href: '/account', label: 'Akun & lisensi' },
      { href: '/faq', label: 'Pertanyaan umum' },
      { href: `https://wa.me/${csWhatsapp}`, label: 'WhatsApp CS', detail: localPhone(csWhatsapp), external: true },
      { href: '/input', label: 'Fabiola Input App' },
    ] },
    { title: 'Kontak', links: [
      { href: 'mailto:business@leonxlab.com', label: 'Bisnis & Kerjasama' },
      { href: 'mailto:support@leonxlab.com', label: 'Dukungan Klien & Mitra' },
      { href: 'mailto:support@leonxlab.app', label: 'Layanan Pelanggan' },
    ] },
    { title: 'Legal', links: [
      { href: '/kebijakan-privasi', label: 'Kebijakan Privasi' },
      { href: '/syarat-ketentuan', label: 'Syarat dan Ketentuan' },
      { href: '/kebijakan-pengembalian', label: 'Pembayaran & Pengembalian' },
      { href: '/kebijakan-cookie', label: 'Cookie & Penyimpanan Browser' },
      { href: '/perseroan', label: 'Informasi Perseroan' },
    ] },
  ];
  return (
    <footer className="mt-16 border-t border-[color:var(--line-strong)] bg-[#f7f7f7]">
      <div className="container-page grid grid-cols-2 gap-x-8 gap-y-9 py-10 sm:grid-cols-3 sm:gap-y-10 xl:grid-cols-[minmax(230px,1.35fr)_repeat(5,minmax(0,1fr))] xl:gap-x-6 xl:py-12">
        <div className="col-span-2 max-w-sm sm:col-span-2 xl:col-span-1">
          <a href="/" className="flex items-center gap-2.5">
            <img src="/logo.png" alt="" width={32} height={32} className="rounded-md" />
            <span className="flex flex-col leading-none">
              <span className="text-base font-semibold">LeonXLab</span>
              <span className="mt-0.5 text-[9px] font-medium tracking-wide text-[color:var(--ink-2)]">PT LUMINOUS LEON LABS</span>
            </span>
          </a>
          <p className="mt-4 max-w-xs text-[13px] leading-relaxed text-[color:var(--ink-2)]">
            Aplikasi untuk acara dan layanan developer: lisensi, update, dan distribusi installer.
          </p>
        </div>
        {columns.map((column) => (
          <div key={column.title}>
            <div className="text-xs font-semibold uppercase tracking-[0.08em]">{column.title}</div>
            <ul className="mt-4 space-y-2.5 text-[13px] text-[color:var(--ink-2)]">
              {column.links.map((link) => (
                <li key={link.href}>
                  <a href={link.href} className="transition-colors hover:text-[color:var(--accent)] hover:underline" {...(link.external ? { target: '_blank', rel: 'noreferrer' } : {})}>
                    <span className={link.detail ? 'block' : undefined}>{link.label}</span>
                    {link.detail && <span className="block">{link.detail}</span>}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-[color:var(--line)]">
        <div className="container-page flex flex-col gap-2 py-4 text-xs text-[color:var(--ink-2)] sm:flex-row sm:items-center sm:justify-between">
          <span>© {new Date().getFullYear()} PT LUMINOUS LEON LABS. Hak cipta dilindungi.</span>
          <span>Bekasi, Indonesia <span aria-hidden="true">·</span> Rupiah (IDR)</span>
        </div>
      </div>
    </footer>
  );
}

export function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="flex-1">{children}</main>
      <SiteFooter />
      <EmailGateWatcher />
      {window.location.pathname === '/' && <PromoVideoAd />}
    </div>
  );
}

/** Small "copy" button used for codes, keys and URLs. */
export function CopyButton({ value, label = 'Salin' }: { value: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="btn-outline shrink-0 px-3"
      onClick={() => void navigator.clipboard.writeText(value).then(() => { setDone(true); window.setTimeout(() => setDone(false), 1500); })}>
      {done ? 'Tersalin' : label}
    </button>
  );
}
