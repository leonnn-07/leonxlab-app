import { useEffect, useState } from 'react';

type Channel = 'whatsapp' | 'email';
type PendingOtp = { channel: Channel; contact: string; resendAt: number };
const PENDING_OTP_KEY = 'leonxlab_otp_pending';

function readPendingOtp(): PendingOtp | null {
  try {
    const value = localStorage.getItem(PENDING_OTP_KEY);
    if (!value) return null;
    const pending = JSON.parse(value) as Partial<PendingOtp> & { phone?: string };
    // Older pending entries only had { phone, resendAt }: treat them as WhatsApp.
    const channel: Channel = pending.channel === 'email' ? 'email' : 'whatsapp';
    const contact = typeof pending.contact === 'string' ? pending.contact : typeof pending.phone === 'string' ? pending.phone : '';
    return contact && typeof pending.resendAt === 'number' ? { channel, contact, resendAt: pending.resendAt } : null;
  } catch {
    return null;
  }
}

function formatCountdown(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${minutes}:${String(remainder).padStart(2, '0')}`;
}

const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());

/**
 * Sign-in with a 6-digit OTP over WhatsApp (primary) or email (backup when the
 * WhatsApp gateway is down, or when the user prefers email). First-time WhatsApp
 * visitors register with their WhatsApp number and an email address.
 */
export function OtpLogin({ onDone, title = 'Masuk dengan WhatsApp' }: { onDone: () => void; title?: string }) {
  const pending = readPendingOtp();
  const [channel, setChannel] = useState<Channel>(() => pending?.channel || 'whatsapp');
  const [phone, setPhone] = useState(() => (pending?.channel !== 'email' ? pending?.contact : '') || localStorage.getItem('leonxlab_phone') || '');
  const [email, setEmail] = useState(() => (pending?.channel === 'email' ? pending?.contact : '') || '');
  const [otp, setOtp] = useState('');
  const [sent, setSent] = useState(() => Boolean(pending));
  const [resendAt, setResendAt] = useState(() => pending?.resendAt || 0);
  const [secondsLeft, setSecondsLeft] = useState(() => Math.max(0, Math.ceil(((pending?.resendAt || 0) - Date.now()) / 1000)));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  // Registration (WhatsApp channel): the OTP proved the number, name + email complete the account.
  const [registering, setRegistering] = useState(false);
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');

  const contact = channel === 'whatsapp' ? phone : email;
  const contactValid = channel === 'whatsapp' ? phone.replace(/\D/g, '').length >= 9 : isEmail(email);

  useEffect(() => {
    const updateCountdown = () => setSecondsLeft(Math.max(0, Math.ceil((resendAt - Date.now()) / 1000)));
    updateCountdown();
    if (!sent || resendAt <= Date.now()) return;
    const timer = window.setInterval(updateCountdown, 1000);
    return () => window.clearInterval(timer);
  }, [resendAt, sent]);

  function rememberPendingOtp(target: Channel, targetContact: string, seconds: number) {
    const next = { channel: target, contact: targetContact, resendAt: Date.now() + seconds * 1000 };
    localStorage.setItem(PENDING_OTP_KEY, JSON.stringify(next));
    setResendAt(next.resendAt);
    setSecondsLeft(seconds);
  }

  function body() {
    return channel === 'whatsapp' ? { phone } : { email: email.trim() };
  }

  async function request() {
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch('/api/auth/request-otp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body()) });
      const result = await response.json();
      if (!response.ok || !result.ok) {
        if (response.status === 429 && Number(result.retryAfterSeconds) > 0) {
          const retryAfterSeconds = Number(result.retryAfterSeconds);
          setSent(true);
          setOtp('');
          rememberPendingOtp(channel, result.phone || result.email || contact, retryAfterSeconds);
        }
        throw new Error(result.message || 'Gagal mengirim OTP');
      }
      const delivered: Channel = result.channel === 'email' ? 'email' : channel;
      const targetContact = (delivered === 'email' ? result.email : result.phone) || contact;
      setChannel(delivered);
      if (delivered === 'whatsapp') setPhone(result.phone || phone); else setEmail(result.email || email);
      setSent(true);
      setOtp('');
      rememberPendingOtp(delivered, targetContact, Number(result.resendAfterSeconds) || 60);
      setMessage(result.message || (delivered === 'email' ? 'Kode OTP dikirim ke email Anda.' : 'Kode OTP dikirim ke WhatsApp Anda.'));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Gagal mengirim OTP');
    } finally {
      setBusy(false);
    }
  }

  async function verify() {
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch('/api/auth/login', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body(), otp }) });
      const result = await response.json();
      if (response.status === 401 && /belum terdaftar/i.test(result.message || '')) {
        // The contact is new: finish registration with a name (the OTP stays valid).
        setRegistering(true);
        setBusy(false);
        setMessage(channel === 'whatsapp'
          ? 'Nomor ini belum terdaftar. Lengkapi nama untuk membuat akun.'
          : 'Email ini belum terdaftar. Lengkapi nama untuk membuat akun.');
        return;
      }
      if (!response.ok || !result.ok) throw new Error(result.message || 'Login gagal');
      localStorage.setItem('leonxlab_phone', result.user?.phone || (channel === 'whatsapp' ? phone : ''));
      localStorage.removeItem(PENDING_OTP_KEY);
      onDone();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Login gagal');
    } finally {
      setBusy(false);
    }
  }

  async function register() {
    setBusy(true);
    setMessage('');
    try {
      const payload = channel === 'whatsapp'
        ? { name: regName.trim(), phone, email: regEmail.trim() || undefined, otp }
        : { name: regName.trim(), email: email.trim(), otp };
      const response = await fetch('/api/auth/register', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.message || 'Registrasi gagal');
      localStorage.setItem('leonxlab_phone', result.user?.phone || (channel === 'whatsapp' ? phone : ''));
      localStorage.removeItem(PENDING_OTP_KEY);
      onDone();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Registrasi gagal');
    } finally {
      setBusy(false);
    }
  }

  function editContact() {
    setMessage('');
    setRegistering(false);
    setSent(false);
    setOtp('');
    setResendAt(0);
    setSecondsLeft(0);
    localStorage.removeItem(PENDING_OTP_KEY);
  }

  function switchChannel(next: Channel) {
    if (next === channel) return;
    editContact();
    setChannel(next);
  }

  // ── Registration step (new WhatsApp number or new email) ────────────────────
  if (registering) {
    const emailLocked = channel === 'email';
    return (
      <form onSubmit={(e) => { e.preventDefault(); void register(); }} className="card mx-auto max-w-md p-6 sm:p-8">
        <h1 className="mt-4 text-2xl font-extrabold">Buat akun</h1>
        <p className="mt-1 text-sm text-slate-600">
          {emailLocked ? <>Email <b>{email}</b> sudah terverifikasi.</> : <>Nomor <b>{phone}</b> sudah terverifikasi.</>}
          {' '}Lengkapi data berikut untuk menyelesaikan pendaftaran.
        </p>
        <div className="mt-6 space-y-3">
          <div><label className="label" htmlFor="reg-name">Nama</label><input id="reg-name" className="input" value={regName} autoFocus minLength={2} maxLength={60} placeholder="Nama Anda atau acara" onChange={(e) => setRegName(e.target.value)} /></div>
          {!emailLocked && <div><label className="label" htmlFor="reg-email">Email <span className="font-normal text-slate-500">(opsional)</span></label><input id="reg-email" className="input" type="email" value={regEmail} placeholder="nama@email.com" onChange={(e) => setRegEmail(e.target.value)} /></div>}
        </div>
        <p className="mt-3 text-[13px] text-slate-600">Email dipakai untuk OTP cadangan, invoice, dan bukti pembayaran.</p>
        <button disabled={busy || regName.trim().length < 2 || (!emailLocked && regEmail.trim() !== '' && !isEmail(regEmail))} className="btn-primary btn-lg mt-6 w-full">Daftar &amp; masuk</button>
        <button type="button" className="btn-ghost mt-2 w-full" disabled={busy} onClick={() => { setRegistering(false); setMessage(''); }}>Kembali</button>
        {message && <p className="mt-4 rounded-xl bg-slate-100 px-3 py-2 text-sm text-slate-700">{message}</p>}
      </form>
    );
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); void (sent ? verify() : request()); }} className="card mx-auto max-w-md p-6 sm:p-8">
      <h1 className="mt-4 text-2xl font-extrabold">{title}</h1>
      <p className="mt-1 text-sm text-slate-600">{channel === 'whatsapp' ? 'Gunakan nomor WhatsApp yang dipakai saat membeli.' : 'Kode OTP dikirim ke email terdaftar akun Anda.'}</p>

      <div className="mt-4 grid grid-cols-2 rounded-xl bg-slate-100 p-1" role="tablist" aria-label="Kanal OTP">
        {(['whatsapp', 'email'] as const).map((option) => (
          <button
            key={option}
            type="button"
            role="tab"
            aria-selected={channel === option}
            disabled={busy}
            onClick={() => switchChannel(option)}
            className={`rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${channel === option ? 'bg-white text-[color:var(--ink)] shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
          >
            {option === 'whatsapp' ? 'WhatsApp' : 'Email'}
          </button>
        ))}
      </div>

      <div className="mt-4 space-y-3">
        {channel === 'whatsapp'
          ? <div><label className="label" htmlFor="otp-phone">Nomor WhatsApp</label><input id="otp-phone" className="input" value={phone} disabled={sent} inputMode="tel" placeholder="0812xxxxxxxx" onChange={(e) => setPhone(e.target.value)} /></div>
          : <div><label className="label" htmlFor="otp-email">Email</label><input id="otp-email" className="input" type="email" value={email} disabled={sent} placeholder="nama@email.com" onChange={(e) => setEmail(e.target.value)} /></div>}
        {sent && <div><label className="label" htmlFor="otp-code">Kode OTP</label><input id="otp-code" className="input font-mono text-lg tracking-[0.4em]" value={otp} autoFocus inputMode="numeric" placeholder="••••••" onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))} /></div>}
      </div>
      {sent && secondsLeft > 0 && <p className="mt-4 text-center text-sm text-slate-600">Kirim ulang kode tersedia dalam {formatCountdown(secondsLeft)}.</p>}
      <button disabled={busy || (sent ? otp.length !== 6 : !contactValid)} className="btn-primary btn-lg mt-6 w-full">{sent ? 'Masuk' : 'Kirim kode OTP'}</button>
      {sent && secondsLeft === 0 && <button type="button" className="btn-ghost mt-2 w-full" disabled={busy} onClick={() => void request()}>Kirim ulang kode OTP</button>}
      {sent && <button type="button" className="btn-ghost mt-2 w-full" disabled={busy} onClick={editContact}>Ubah {channel === 'whatsapp' ? 'nomor WhatsApp' : 'email'}</button>}
      {message && <p className="mt-4 rounded-xl bg-slate-100 px-3 py-2 text-sm text-slate-700">{message}</p>}
      <p className="mt-4 text-center text-[13px] text-slate-500">Belum punya akun? Masuk dengan nomor WhatsApp <b>atau email</b> — pendaftaran otomatis.</p>
    </form>
  );
}
