import type { ReactNode } from 'react';

/** Small building blocks shared by the admin sections. */

export async function adminFetch<T = any>(url: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const response = await fetch(url, {
    credentials: 'include',
    ...init,
    headers: { ...(init.json !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(init.headers || {}) },
    body: init.json !== undefined ? JSON.stringify(init.json) : init.body,
  });
  const text = await response.text();
  let body: any = {};
  try { body = text ? JSON.parse(text) : {}; } catch { body = { message: `Respons server tidak valid (HTTP ${response.status})` }; }
  if (!response.ok) throw new Error(body.error || body.message || `HTTP ${response.status}`);
  return body as T;
}

export const idr = (value: number) => `Rp${Number(value || 0).toLocaleString('id-ID')}`;
export const shortDate = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
export const dateTime = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
export const localWa = (digits: string | null | undefined) => (digits ? `0${String(digits).replace(/\D/g, '').replace(/^62/, '')}` : '—');

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-[22px] font-semibold">{title}</h1>
        {description && <p className="mt-0.5 text-[13px] text-[color:var(--ink-2)]">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Panel({ title, actions, children, flush = false }: { title?: string; actions?: ReactNode; children: ReactNode; flush?: boolean }) {
  return (
    <section className="card overflow-hidden">
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[color:var(--line)] px-5 py-3">
          {title && <h2 className="text-[15px] font-semibold">{title}</h2>}
          {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </div>
      )}
      <div className={flush ? '' : 'p-5'}>{children}</div>
    </section>
  );
}

export function Stat({ label, value, note }: { label: string; value: ReactNode; note?: string }) {
  return (
    <div className="card p-4">
      <div className="text-[13px] text-[color:var(--ink-2)]">{label}</div>
      <div className="mt-1.5 text-2xl font-semibold tabular-nums">{value}</div>
      {note && <div className="mt-0.5 text-xs text-[color:var(--ink-3)]">{note}</div>}
    </div>
  );
}

const TONES = {
  green: 'bg-[#dff6dd] text-[#0f7b0f]',
  amber: 'bg-[#fff4ce] text-[#8a5a00]',
  red: 'bg-[#fde7e9] text-[#a4262c]',
  blue: 'bg-[#e5f1fb] text-[#005fb8]',
  grey: 'bg-[#ebebeb] text-[color:var(--ink-2)]',
} as const;

export function Badge({ tone, children }: { tone: keyof typeof TONES; children: ReactNode }) {
  return <span className={`inline-flex whitespace-nowrap rounded px-2 py-0.5 text-xs font-semibold ${TONES[tone]}`}>{children}</span>;
}

export function statusBadge(status: string) {
  const s = status.toUpperCase();
  if (['ACTIVE', 'PAID'].includes(s)) return <Badge tone="green">{s === 'PAID' ? 'Lunas' : 'Aktif'}</Badge>;
  if (['WAITING_PAYMENT', 'PENDING'].includes(s)) return <Badge tone="blue">Menunggu bayar</Badge>;
  if (s === 'PAYMENT_SUBMITTED') return <Badge tone="amber">Cek bukti</Badge>;
  if (s === 'EXPIRED') return <Badge tone="amber">Berakhir</Badge>;
  if (['REVOKED', 'CANCELLED', 'REFUNDED'].includes(s)) return <Badge tone="red">{s === 'REVOKED' ? 'Dicabut' : s === 'REFUNDED' ? 'Refund' : 'Batal'}</Badge>;
  return <Badge tone="grey">{status}</Badge>;
}

export function Table({ head, children, empty }: { head: string[]; children: ReactNode; empty?: string | false }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] text-left text-[13px]">
        <thead className="bg-[#f9f9f9] text-[color:var(--ink-2)]">
          <tr>{head.map((h) => <th key={h} className="whitespace-nowrap px-4 py-2 font-semibold">{h}</th>)}</tr>
        </thead>
        <tbody className="[&>tr]:border-t [&>tr]:border-[color:var(--line)] [&>tr:hover]:bg-[#fafafa] [&_td]:px-4 [&_td]:py-2.5 [&_td]:align-middle">{children}</tbody>
      </table>
      {empty && <p className="px-4 py-6 text-center text-[13px] text-[color:var(--ink-2)]">{empty}</p>}
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-[color:var(--ink-2)]">{hint}</span>}
    </label>
  );
}

export function Notice({ text, tone = 'info' }: { text: string; tone?: 'info' | 'error' | 'success' }) {
  if (!text) return null;
  const cls = tone === 'error' ? 'border-[#f1bbbc] bg-[#fde7e9] text-[#a4262c]' : tone === 'success' ? 'border-[#c6e9c3] bg-[#dff6dd] text-[#0f5d0f]' : 'border-[color:var(--line)] bg-[#f9f9f9]';
  return <p className={`rounded border px-3 py-2 text-[13px] ${cls}`}>{text}</p>;
}
