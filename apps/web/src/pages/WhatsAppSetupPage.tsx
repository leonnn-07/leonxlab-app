import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { SiteLayout } from '../components/site';

type Setup = {
  ready: boolean;
  connectedAt: string | null;
  image: string | null;
  connectionState?: string | null;
  connectionError?: string | null;
};
const KEY_STORAGE = 'leonxlab_bot_setup_key';

/** Owner page for pairing the WhatsApp bot: shows the pairing QR as an image until WhatsApp is linked. */
export function WhatsAppSetupPage() {
  const [key, setKey] = useState(() => { try { return sessionStorage.getItem(KEY_STORAGE) || ''; } catch { return ''; } });
  const [keyInput, setKeyInput] = useState('');
  const [setup, setSetup] = useState<Setup | null>(null);
  const [error, setError] = useState('');
  const [regenerating, setRegenerating] = useState(false);

  const poll = useCallback(async () => {
    const response = await fetch('/api/config/whatsapp-setup', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key }),
    }).catch(() => null);
    const body = response ? await response.json().catch(() => ({})) : { message: 'Server tidak dapat dihubungi' };
    if (response?.status === 401) {
      try { sessionStorage.removeItem(KEY_STORAGE); } catch { /* ignore */ }
      setSetup(null);
      setKey('');
      if (key) setError(body.message || 'Kunci setup salah');
      return;
    }
    if (!response?.ok) {
      setError(body.message || 'Gagal memuat status WhatsApp');
      return;
    }
    setError('');
    setSetup(body);
  }, [key]);

  // An admin session also works without a key, so try once on load.
  useEffect(() => { void poll(); }, [poll]);
  useEffect(() => {
    if (!setup || setup.ready) return;
    const timer = window.setInterval(() => void poll(), 4000);
    return () => window.clearInterval(timer);
  }, [setup, poll]);

  function submit(event: FormEvent) {
    event.preventDefault();
    try { sessionStorage.setItem(KEY_STORAGE, keyInput.trim()); } catch { /* ignore */ }
    setKey(keyInput.trim());
  }

  async function regenerateQr() {
    if (!window.confirm('Buat QR baru dengan menghapus sesi WhatsApp tersimpan? Jika perangkat masih terhubung, sesi ini akan perlu dipasangkan ulang.')) return;
    setRegenerating(true);
    try {
      const response = await fetch('/api/config/whatsapp-setup', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, action: 'regenerate' }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.message || 'Bot gagal membuat QR baru');
      setSetup(body);
      setError('');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Server tidak dapat dihubungi');
    } finally {
      setRegenerating(false);
    }
  }

  return (
    <SiteLayout>
      <div className="container-page max-w-lg py-12">
        <div className="card p-6">
          <h1 className="text-xl font-semibold">Hubungkan WhatsApp</h1>
          <p className="mt-1 text-[13px] text-[color:var(--ink-2)]">Nomor bot dipakai untuk OTP login, notifikasi lisensi, dan customer service.</p>

          {!setup && (
            <form onSubmit={submit} className="mt-5">
              <label className="label" htmlFor="setup-key">Kunci setup</label>
              <input id="setup-key" type="password" value={keyInput} onChange={(e) => setKeyInput(e.target.value)} className="input font-mono" autoComplete="off" />
              <p className="mt-1 text-xs text-[color:var(--ink-2)]">Nilai BOT_SETUP_KEY di konfigurasi server. Admin yang sudah login tidak perlu mengisi.</p>
              {error && <p className="mt-3 text-[13px] text-[#a4262c]">{error}</p>}
              <button type="submit" className="btn-primary mt-4 w-full" disabled={!keyInput.trim()}>Tampilkan QR</button>
            </form>
          )}

          {setup?.ready && (
            <div className="mt-5 rounded border-l-4 border-l-[#0f7b0f] bg-[#f9f9f9] p-4">
              <div className="font-semibold">WhatsApp terhubung</div>
              <div className="text-[13px] text-[color:var(--ink-2)]">{setup.connectedAt ? `Sejak ${new Date(setup.connectedAt).toLocaleString('id-ID')}` : 'Bot siap menerima dan mengirim pesan.'}</div>
            </div>
          )}

          {setup && !setup.ready && (
            <div className="mt-5">
              {setup.image ? (
                <>
                  <img src={setup.image} alt="QR untuk menautkan WhatsApp" className="mx-auto w-full max-w-[300px] rounded border border-[color:var(--line)] p-2" />
                  <ol className="mt-4 list-decimal space-y-1 pl-5 text-[13px]">
                    <li>Buka WhatsApp di ponsel nomor bot.</li>
                    <li>Ketuk menu, lalu <b>Perangkat tertaut</b>, lalu <b>Tautkan perangkat</b>.</li>
                    <li>Arahkan kamera ke QR ini. QR berganti setiap ±20 detik dan halaman ini mengikutinya.</li>
                  </ol>
                </>
              ) : (
                <div>
                  <p className="text-[13px] text-[color:var(--ink-2)]">
                    Menunggu QR dari bot{setup.connectionState ? ` (status: ${setup.connectionState})` : ''}…
                  </p>
                  {setup.connectionError && <p className="mt-2 text-xs text-[#a4262c]">{setup.connectionError}</p>}
                  <button type="button" className="btn-outline mt-3 w-full" onClick={() => void regenerateQr()} disabled={regenerating}>
                    {regenerating ? 'Meminta QR baru…' : 'Buat QR baru'}
                  </button>
                </div>
              )}
              {error && <p className="mt-3 text-[13px] text-[#a4262c]">{error}</p>}
            </div>
          )}
        </div>
      </div>
    </SiteLayout>
  );
}
