import { useEffect, useState } from 'react';

// Placeholder addresses assigned by the backend before real emails existed.
const isPlaceholderEmail = (email?: string | null) => !email || /^\d+@(wa\.)?leonxlab\.app$/.test(email) || /^[0-9a-f]{8}@leonxlab\.app$/.test(email);
const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());

/**
 * Modal gate shown over any page while the signed-in account has no usable email:
 * email is the OTP backup channel and the invoice destination. Also consumes the
 * ?verify=<token> link from the confirmation email.
 */
export function EmailGate({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [verified, setVerified] = useState(false);

  // Email verification links land here: /account?verify=<token> opens any page.
  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get('verify');
    if (!token) return;
    const url = new URL(window.location.href);
    url.searchParams.delete('verify');
    window.history.replaceState({}, '', url.pathname + url.search);
    fetch('/api/auth/verify-email', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) })
      .then((r) => r.json())
      .then((result) => setMessage(result.ok ? 'Email berhasil diverifikasi ✓' : result.message || 'Verifikasi gagal'))
      .catch(() => setMessage('Verifikasi gagal'));
  }, []);

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(''), 4000);
    return () => window.clearTimeout(timer);
  }, [message]);

  async function save() {
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch('/api/auth/me', { method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email.trim() }) });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.message || 'Gagal menyimpan email');
      setMessage('Tautan verifikasi dikirim ke email Anda ✓');
      setVerified(true);
      window.setTimeout(onDone, 1200);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Gagal menyimpan email');
    } finally {
      setBusy(false);
    }
  }

  if (verified) {
    return (
      <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Verifikasi email">
        <div className="card w-full max-w-md p-6 text-center sm:p-8">
          <h1 className="text-2xl font-extrabold">Email tersimpan ✓</h1>
          <p className="mt-2 text-sm text-slate-600">Kami mengirim tautan verifikasi ke <b>{email.trim()}</b>. Buka tautan tersebut untuk mengaktifkan OTP cadangan via email.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Tambahkan email">
      <form onSubmit={(e) => { e.preventDefault(); void save(); }} className="card w-full max-w-md p-6 sm:p-8">
        <h1 className="mt-2 text-2xl font-extrabold">Tambahkan email</h1>
        <p className="mt-2 text-sm text-slate-600">Akun Anda belum memiliki alamat email. Email diperlukan untuk menerima kode OTP cadangan saat WhatsApp bermasalah, invoice, dan bukti pembayaran.</p>
        <div className="mt-5">
          <label className="label" htmlFor="gate-email">Alamat email</label>
          <input id="gate-email" className="input" type="email" value={email} autoFocus placeholder="nama@email.com" onChange={(e) => setEmail(e.target.value)} />
        </div>
        <button disabled={busy || !isEmail(email)} className="btn-primary btn-lg mt-5 w-full">Simpan &amp; lanjutkan</button>
        {message && <p className="mt-4 rounded-xl bg-slate-100 px-3 py-2 text-sm text-slate-700">{message}</p>}
      </form>
    </div>
  );
}

/** Mounted once in SiteLayout: decides whether the current session needs the email gate. */
export function EmailGateWatcher() {
  const [state, setState] = useState<'loading' | 'needed' | 'ok'>('loading');
  const check = () => {
    fetch('/api/auth/me', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => setState(data?.user && isPlaceholderEmail(data.user.email) ? 'needed' : 'ok'))
      .catch(() => setState('ok'));
  };
  useEffect(check, []);

  if (state === 'loading' || state === 'ok') return null;
  return <EmailGate onDone={() => setState('ok')} />;
}
