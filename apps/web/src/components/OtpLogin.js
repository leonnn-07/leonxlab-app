import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from 'react';
/** WhatsApp OTP sign-in (creates the account on first use). */
export function OtpLogin({ onDone, title = 'Masuk dengan WhatsApp' }) {
    const [phone, setPhone] = useState(() => localStorage.getItem('leonxlab_phone') || '');
    const [otp, setOtp] = useState('');
    const [sent, setSent] = useState(false);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');
    async function request() {
        setBusy(true);
        setMessage('');
        try {
            const response = await fetch('/api/auth/request-otp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone }) });
            const body = await response.json();
            if (!response.ok || !body.ok)
                throw new Error(body.message || 'Gagal mengirim OTP');
            setSent(true);
            setMessage('Kode OTP dikirim ke WhatsApp Anda.');
        }
        catch (error) {
            setMessage(error instanceof Error ? error.message : 'Gagal mengirim OTP');
        }
        finally {
            setBusy(false);
        }
    }
    async function verify() {
        setBusy(true);
        setMessage('');
        try {
            let response = await fetch('/api/auth/login', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone, otp }) });
            let body = await response.json();
            if (response.status === 401 && /belum terdaftar/i.test(body.message || '')) {
                response = await fetch('/api/auth/register', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone, otp, name: 'Pelanggan' }) });
                body = await response.json();
            }
            if (!response.ok || !body.ok)
                throw new Error(body.message || 'Login gagal');
            localStorage.setItem('leonxlab_phone', phone);
            onDone();
        }
        catch (error) {
            setMessage(error instanceof Error ? error.message : 'Login gagal');
        }
        finally {
            setBusy(false);
        }
    }
    return (_jsxs("form", { onSubmit: (e) => { e.preventDefault(); void (sent ? verify() : request()); }, className: "card mx-auto max-w-md p-6 sm:p-8", children: [_jsx("h1", { className: "mt-4 text-2xl font-extrabold", children: title }), _jsx("p", { className: "mt-1 text-sm text-slate-600", children: "Gunakan nomor WhatsApp yang dipakai saat membeli." }), _jsxs("div", { className: "mt-6 space-y-3", children: [_jsxs("div", { children: [_jsx("label", { className: "label", htmlFor: "otp-phone", children: "Nomor WhatsApp" }), _jsx("input", { id: "otp-phone", className: "input", value: phone, disabled: sent, inputMode: "tel", placeholder: "0812xxxxxxxx", onChange: (e) => setPhone(e.target.value) })] }), sent && _jsxs("div", { children: [_jsx("label", { className: "label", htmlFor: "otp-code", children: "Kode OTP" }), _jsx("input", { id: "otp-code", className: "input font-mono text-lg tracking-[0.4em]", value: otp, autoFocus: true, inputMode: "numeric", placeholder: "\u2022\u2022\u2022\u2022\u2022\u2022", onChange: (e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6)) })] })] }), _jsx("button", { disabled: busy || (sent ? otp.length !== 6 : phone.replace(/\D/g, '').length < 9), className: "btn-primary btn-lg mt-6 w-full", children: sent ? 'Masuk' : 'Kirim kode OTP' }), sent && _jsx("button", { type: "button", className: "btn-ghost mt-2 w-full", onClick: () => { setSent(false); setOtp(''); }, children: "Ganti nomor" }), message && _jsx("p", { className: "mt-4 rounded-xl bg-slate-100 px-3 py-2 text-sm text-slate-700", children: message })] }));
}
