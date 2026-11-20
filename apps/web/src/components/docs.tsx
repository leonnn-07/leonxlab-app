import type { ReactNode } from 'react';
import { SiteLayout } from './site';

/** Shared layout and building blocks for the public API documentation pages. */

const DOC_PAGES = [
  { href: '/docs/license-manager', label: 'API Lisensi', product: 'License Manager' },
  { href: '/docs/releasehub', label: 'API Update & Installer', product: 'ReleaseHub' },
  { href: '/docs/lxpay', label: 'API Pembayaran', product: 'LxPay' },
  { href: '/docs/otp', label: 'API OTP', product: 'LxOTP' },
  { href: '/docs/otp/panduan', label: 'Panduan OTP', product: 'LxOTP' },
];

export function Code({ children, title }: { children: string; title?: string }) {
  return (
    <div className="mt-3 overflow-hidden rounded-lg">
      {title && <div className="bg-[#2d2d2d] px-4 py-1.5 font-mono text-xs text-[#a0a0a0]">{title}</div>}
      <pre className="code overflow-x-auto whitespace-pre rounded-none">{children}</pre>
    </div>
  );
}

export function Endpoint({ method, path, auth }: { method: string; path: string; auth: 'secret' | 'public' }) {
  const color = method === 'GET' ? 'text-[#0f7b0f]' : method === 'DELETE' ? 'text-[#a4262c]' : method === 'PATCH' || method === 'PUT' ? 'text-[#8a5a00]' : 'text-[color:var(--accent)]';
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded border border-[color:var(--line)] bg-[#f9f9f9] px-3 py-2 font-mono text-[13px]">
      <span className={`font-bold ${color}`}>{method}</span>
      <span className="break-all">{path}</span>
      <span className="ml-auto font-sans text-xs text-[color:var(--ink-2)]">{auth === 'secret' ? 'API key · server' : 'Publik · aplikasi'}</span>
    </div>
  );
}

export function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20 border-b border-[color:var(--line)] py-8 first:pt-0 last:border-0">
      <h2 className="text-xl font-semibold">{title}</h2>
      <div className="mt-3 space-y-3 leading-relaxed">{children}</div>
    </section>
  );
}

export function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="overflow-x-auto rounded border border-[color:var(--line)]">
      <table className="w-full text-left text-[13px]">
        <thead className="bg-[#f9f9f9]"><tr>{head.map((h) => <th key={h} className="px-3 py-2 font-semibold">{h}</th>)}</tr></thead>
        <tbody>{rows.map((row, i) => <tr key={i} className="border-t border-[color:var(--line)] align-top">{row.map((cell, j) => <td key={j} className="px-3 py-2">{cell}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

export function DocsShell({ current, title, intro, actions, sections, eyebrow = 'Dokumentasi API · v1 · publik', children }: {
  current: string;
  title: string;
  intro: string;
  actions: ReactNode;
  sections: readonly (readonly [string, string])[];
  /** Overrides the "Dokumentasi API" label above the title for non-reference pages such as guides. */
  eyebrow?: string;
  children: ReactNode;
}) {
  return (
    <SiteLayout>
      <div className="border-b border-[color:var(--line)] bg-white">
        <div className="container-page pt-6">
          <div className="flex flex-wrap gap-1">
            {DOC_PAGES.map((page) => (
              <a key={page.href} href={page.href}
                className={`relative rounded px-3 py-1.5 text-sm hover:bg-black/[0.04] ${page.href === current ? 'font-semibold' : 'text-[color:var(--ink-2)]'}`}>
                {page.label}
                {page.href === current && <span className="absolute inset-x-3 -bottom-[1px] h-[3px] rounded-full bg-[color:var(--accent)]" />}
              </a>
            ))}
          </div>
        </div>
        <div className="container-page py-8">
          <div className="eyebrow">{eyebrow}</div>
          <h1 className="mt-1 text-3xl font-semibold">{title}</h1>
          <p className="mt-3 max-w-3xl text-[15px] text-[color:var(--ink-2)]">{intro}</p>
          <div className="mt-5 flex flex-wrap gap-2">{actions}</div>
        </div>
      </div>
      <div className="container-page grid gap-10 py-8 lg:grid-cols-[220px_1fr]">
        <aside className="hidden lg:block">
          <nav className="sticky top-20 space-y-0.5 text-[13px]">
            <div className="mb-2 px-3 text-xs font-semibold uppercase tracking-[0.08em] text-[color:var(--ink-2)]">Di halaman ini</div>
            {sections.map(([id, label]) => <a key={id} href={`#${id}`} className="block rounded px-3 py-1.5 hover:bg-black/[0.04]">{label}</a>)}
            <a href="/status" className="mt-4 block rounded px-3 py-1.5 text-[color:var(--ink-2)] hover:bg-black/[0.04]">Status layanan</a>
          </nav>
        </aside>
        <article className="card min-w-0 p-6 sm:p-8">{children}</article>
      </div>
    </SiteLayout>
  );
}
