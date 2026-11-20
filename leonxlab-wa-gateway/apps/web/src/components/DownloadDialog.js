import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useState } from 'react';
import { OtpLogin } from './OtpLogin';
import { AppIcon, fileSizeLabel } from './site';
/**
 * Download flow for protected store apps: sign in on leonxlab.app, enter the install password when
 * the app has one, then the browser receives a 60-second link that only works from this device.
 */
export function DownloadDialog({ app, onClose, guestToken }) {
    const [signedIn, setSignedIn] = useState(null);
    const [password, setPassword] = useState('');
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');
    const [started, setStarted] = useState(false);
    const checkSession = () => {
        if (guestToken) {
            setSignedIn(true);
            return;
        }
        return fetch('/api/auth/me', { credentials: 'include' }).then((r) => setSignedIn(r.ok)).catch(() => setSignedIn(false));
    };
    useEffect(() => { void checkSession(); }, []);
    useEffect(() => {
        const onKey = (event) => { if (event.key === 'Escape')
            onClose(); };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [onClose]);
    async function start(event) {
        event?.preventDefault();
        setBusy(true);
        setMessage('');
        try {
            const response = await fetch(guestToken ? `/api/downloads/guest/${guestToken}/ticket` : `/api/downloads/apps/${app.slug}/ticket`, {
                method: 'POST',
                credentials: 'include',
                referrerPolicy: 'no-referrer',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(password ? { password } : {}),
            });
            const body = await response.json().catch(() => ({}));
            if (response.status === 401 && body.error === 'login_required') {
                setSignedIn(false);
                return;
            }
            if (!response.ok)
                throw new Error(body.message || 'Gagal menyiapkan unduhan');
            setStarted(true);
            window.location.href = body.url;
        }
        catch (error) {
            setMessage(error instanceof Error ? error.message : 'Gagal menyiapkan unduhan');
        }
        finally {
            setBusy(false);
        }
    }
    return (_jsx("div", { className: "fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4", onMouseDown: (e) => { if (e.target === e.currentTarget)
            onClose(); }, children: _jsxs("div", { role: "dialog", "aria-modal": "true", "aria-label": `Unduh ${app.name}`, className: "max-h-[92vh] w-full overflow-y-auto rounded-t-lg bg-white shadow-[0_32px_64px_rgba(0,0,0,0.24)] sm:max-w-[460px] sm:rounded-lg", children: [_jsxs("div", { className: "flex items-center gap-3 border-b border-[color:var(--line)] p-5", children: [_jsx(AppIcon, { product: app, size: 40 }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("div", { className: "font-semibold", children: app.name }), _jsx("div", { className: "text-[13px] text-[color:var(--ink-2)]", children: [app.download.version && `Versi ${app.download.version}`, fileSizeLabel(app.download.fileSize)].filter(Boolean).join(' · ') })] }), _jsx("button", { type: "button", onClick: onClose, className: "btn-ghost px-3", children: "Tutup" })] }), signedIn === null && _jsx("div", { className: "m-5 h-24 animate-pulse rounded bg-[#f3f3f3]" }), signedIn === false && (_jsxs("div", { className: "p-5 [&_form]:border-0 [&_form]:p-0 [&_form]:shadow-none", children: [_jsx("p", { className: "mb-2 text-[13px] text-[color:var(--ink-2)]", children: "Masuk dengan WhatsApp untuk mengunduh. Link unduhan hanya berlaku sebentar dan tidak dapat dibagikan." }), _jsx(OtpLogin, { title: "Masuk untuk mengunduh", onDone: () => { setSignedIn(true); if (!app.download.requiresPassword)
                                void start(); } })] })), signedIn && (_jsxs("form", { onSubmit: (e) => void start(e), className: "space-y-4 p-5", children: [app.download.requiresPassword && (_jsxs("div", { children: [_jsx("label", { className: "label", htmlFor: "dl-password", children: "Password instalasi" }), _jsx("input", { id: "dl-password", type: "password", autoFocus: true, value: password, onChange: (e) => setPassword(e.target.value), className: "input", autoComplete: "off" }), _jsx("p", { className: "mt-1 text-xs text-[color:var(--ink-2)]", children: "Password diberikan oleh LeonXLab atau penyelenggara Anda." })] })), started && !message && _jsx("p", { className: "rounded bg-[#f0f6fc] px-3 py-2 text-[13px]", children: "Unduhan dimulai. Jika tidak, tekan Unduh lagi." }), message && _jsx("p", { className: "rounded border border-[#f1bbbc] bg-[#fde7e9] px-3 py-2 text-[13px] text-[#a4262c]", children: message }), _jsx("button", { type: "submit", className: "btn-primary btn-lg w-full", disabled: busy || (app.download.requiresPassword && !password), children: busy ? 'Menyiapkan…' : 'Unduh' })] }))] }) }));
}
