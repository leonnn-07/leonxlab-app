import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useCallback, useEffect, useState } from 'react';
import { SiteLayout } from '../components/site';
const KEY_STORAGE = 'leonxlab_bot_setup_key';
/** Owner page for pairing the WhatsApp bot: shows the pairing QR as an image until WhatsApp is linked. */
export function WhatsAppSetupPage() {
    const [key, setKey] = useState(() => { try {
        return sessionStorage.getItem(KEY_STORAGE) || '';
    }
    catch {
        return '';
    } });
    const [keyInput, setKeyInput] = useState('');
    const [setup, setSetup] = useState(null);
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
            try {
                sessionStorage.removeItem(KEY_STORAGE);
            }
            catch { /* ignore */ }
            setSetup(null);
            setKey('');
            if (key)
                setError(body.message || 'Kunci setup salah');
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
        if (!setup || setup.ready)
            return;
        const timer = window.setInterval(() => void poll(), 4000);
        return () => window.clearInterval(timer);
    }, [setup, poll]);
    function submit(event) {
        event.preventDefault();
        try {
            sessionStorage.setItem(KEY_STORAGE, keyInput.trim());
        }
        catch { /* ignore */ }
        setKey(keyInput.trim());
    }
    async function regenerateQr() {
        if (!window.confirm('Buat QR baru dengan menghapus sesi WhatsApp tersimpan? Jika perangkat masih terhubung, sesi ini akan perlu dipasangkan ulang.'))
            return;
        setRegenerating(true);
        try {
            const response = await fetch('/api/config/whatsapp-setup', {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ key, action: 'regenerate' }),
            });
            const body = await response.json().catch(() => ({}));
            if (!response.ok)
                throw new Error(body.message || 'Bot gagal membuat QR baru');
            setSetup(body);
            setError('');
        }
        catch (requestError) {
            setError(requestError instanceof Error ? requestError.message : 'Server tidak dapat dihubungi');
        }
        finally {
            setRegenerating(false);
        }
    }
    return (_jsx(SiteLayout, { children: _jsx("div", { className: "container-page max-w-lg py-12", children: _jsxs("div", { className: "card p-6", children: [_jsx("h1", { className: "text-xl font-semibold", children: "Hubungkan WhatsApp" }), _jsx("p", { className: "mt-1 text-[13px] text-[color:var(--ink-2)]", children: "Nomor bot dipakai untuk OTP login, notifikasi lisensi, dan customer service." }), !setup && (_jsxs("form", { onSubmit: submit, className: "mt-5", children: [_jsx("label", { className: "label", htmlFor: "setup-key", children: "Kunci setup" }), _jsx("input", { id: "setup-key", type: "password", value: keyInput, onChange: (e) => setKeyInput(e.target.value), className: "input font-mono", autoComplete: "off" }), _jsx("p", { className: "mt-1 text-xs text-[color:var(--ink-2)]", children: "Nilai BOT_SETUP_KEY di konfigurasi server. Admin yang sudah login tidak perlu mengisi." }), error && _jsx("p", { className: "mt-3 text-[13px] text-[#a4262c]", children: error }), _jsx("button", { type: "submit", className: "btn-primary mt-4 w-full", disabled: !keyInput.trim(), children: "Tampilkan QR" })] })), setup?.ready && (_jsxs("div", { className: "mt-5 rounded border-l-4 border-l-[#0f7b0f] bg-[#f9f9f9] p-4", children: [_jsx("div", { className: "font-semibold", children: "WhatsApp terhubung" }), _jsx("div", { className: "text-[13px] text-[color:var(--ink-2)]", children: setup.connectedAt ? `Sejak ${new Date(setup.connectedAt).toLocaleString('id-ID')}` : 'Bot siap menerima dan mengirim pesan.' })] })), setup && !setup.ready && (_jsxs("div", { className: "mt-5", children: [setup.image ? (_jsxs(_Fragment, { children: [_jsx("img", { src: setup.image, alt: "QR untuk menautkan WhatsApp", className: "mx-auto w-full max-w-[300px] rounded border border-[color:var(--line)] p-2" }), _jsxs("ol", { className: "mt-4 list-decimal space-y-1 pl-5 text-[13px]", children: [_jsx("li", { children: "Buka WhatsApp di ponsel nomor bot." }), _jsxs("li", { children: ["Ketuk menu, lalu ", _jsx("b", { children: "Perangkat tertaut" }), ", lalu ", _jsx("b", { children: "Tautkan perangkat" }), "."] }), _jsx("li", { children: "Arahkan kamera ke QR ini. QR berganti setiap \u00B120 detik dan halaman ini mengikutinya." })] })] })) : (_jsxs("div", { children: [_jsxs("p", { className: "text-[13px] text-[color:var(--ink-2)]", children: ["Menunggu QR dari bot", setup.connectionState ? ` (status: ${setup.connectionState})` : '', "\u2026"] }), setup.connectionError && _jsx("p", { className: "mt-2 text-xs text-[#a4262c]", children: setup.connectionError }), _jsx("button", { type: "button", className: "btn-outline mt-3 w-full", onClick: () => void regenerateQr(), disabled: regenerating, children: regenerating ? 'Meminta QR baru…' : 'Buat QR baru' })] })), error && _jsx("p", { className: "mt-3 text-[13px] text-[#a4262c]", children: error })] }))] }) }) }));
}
