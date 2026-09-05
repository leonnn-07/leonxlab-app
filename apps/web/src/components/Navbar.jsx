import { ShoppingCart } from 'lucide-react';

export default function Navbar() {
  return (
    <nav className="fixed w-full z-50 top-0 border-b border-slate-800/80 bg-slate-950/80 backdrop-blur-xl">
      <div className="mx-auto flex h-20 max-w-7xl items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-3">
          <span className="brand-mark text-base sm:text-lg">
            LEONXLAB<span className="app">.app</span>
          </span>
        </div>

        <div className="hidden items-center gap-8 text-sm font-medium text-slate-300 md:flex">
          <a href="/" className="transition hover:text-cyan-300">Beranda</a>
          <a href="/store" className="transition hover:text-cyan-300">Produk</a>
          <a href="/account" className="transition hover:text-cyan-300">Akun</a>
        </div>

        <div className="flex items-center gap-3">
          <button className="nav-btn relative p-2.5 text-slate-200 hover:text-cyan-300">
            <ShoppingCart className="h-5 w-5" />
            <span className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full bg-cyan-400" />
          </button>
          <a href="/store" className="primary-btn px-4 py-2.5 text-sm sm:px-5">
            Hubungi Kami
          </a>
        </div>
      </div>
    </nav>
  );
}