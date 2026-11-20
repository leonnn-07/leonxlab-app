import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useState } from 'react';
const PENDING_OTP_KEY = 'leonxlab_otp_pending';
function readPendingOtp() {
    try {
        const value = localStorage.getItem(PENDING_OTP_KEY);
        if (!value)
            return null;
        const pending = JSON.parse(value);
        return typeof pending.phone === 'string' && typeof pending.resendAt === 'number' ? pending : null;
    }
    catch {
        return null;
    }
}
function formatCountdown(seconds) {
    const minutes = Math.floor(seconds / 60);
    const remainder = seconds % 60;
    return `${minutes}:${String(remainder).padStart(2, '0')}`;
}
/** WhatsApp OTP sign-in (creates the account on first use). */
export function OtpLogin({ onDone, title = 'Masuk dengan WhatsApp' }) {
    const [phone, setPhone] = useState(() => readPendingOtp()?.phone || localStorage.getItem('leonxlab_phone') || '');
    const [otp, setOtp] = useState('');
    const [sent, setSent] = useState(() => Boolean(readPendingOtp()));
    const [resendAt, setResendAt] = useState(() => readPendingOtp()?.resendAt || 0);
    const [secondsLeft, setSecondsLeft] = useState(() => Math.max(0, Math.ceil(((readPendingOtp()?.resendAt || 0) - Date.now()) / 1000)));
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');
    useEffect(() => {
        const updateCountdown = () => setSecondsLeft(Math.max(0, Math.ceil((resendAt - Date.now()) / 1000)));
        updateCountdown();
        if (!sent || resendAt <= Date.now())
            return;
        const timer = window.setInterval(updateCountdown, 1000);
        return () => window.clearInterval(timer);
    }, [resendAt, sent]);
    function rememberPendingPhone(targetPhone, seconds) {
        const next = { phone: targetPhone, resendAt: Date.now() + seconds * 1000 };
        localStorage.setItem(PENDING_OTP_KEY, JSON.stringify(next));
        setResendAt(next.resendAt);
        setSecondsLeft(seconds);
    }
    async function request() {
        setBusy(true);
        setMessage('');
        try {
            const response = await fetch('/api/auth/request-otp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone }) });
            const body = await response.json();
            if (!response.ok || !body.ok) {
                if (response.status === 429 && Number(body.retryAfterSeconds) > 0) {
                    const retryAfterSeconds = Number(body.retryAfterSeconds);
                    setSent(true);
                    setOtp('');
                    rememberPendingPhone(body.phone || phone, retryAfterSeconds);
                }
                throw new Error(body.message || 'Gagal mengirim OTP');
            }
            const targetPhone = body.phone || phone;
            setPhone(targetPhone);
            setSent(true);
            setOtp('');
            rememberPendingPhone(targetPhone, Number(body.resendAfterSeconds) || 60);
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
            localStorage.removeItem(PENDING_OTP_KEY);
            onDone();
        }
        catch (error) {
            setMessage(error instanceof Error ? error.message : 'Login gagal');
        }
        finally {
            setBusy(false);
        }
    }
    function editPhone() {
        setMessage('');
        setSent(false);
        setOtp('');
        setResendAt(0);
        setSecondsLeft(0);
        localStorage.removeItem(PENDING_OTP_KEY);
    }
    return (_jsxs("form", { onSubmit: (e) => { e.preventDefault(); void (sent ? verify() : request()); }, className: "card mx-auto max-w-md p-6 sm:p-8", children: [_jsx("h1", { className: "mt-4 text-2xl font-extrabold", children: title }), _jsx("p", { className: "mt-1 text-sm text-slate-600", children: "Gunakan nomor WhatsApp yang dipakai saat membeli." }), _jsxs("div", { className: "mt-6 space-y-3", children: [_jsxs("div", { children: [_jsx("label", { className: "label", htmlFor: "otp-phone", children: "Nomor WhatsApp" }), _jsx("input", { id: "otp-phone", className: "input", value: phone, disabled: sent, inputMode: "tel", placeholder: "0812xxxxxxxx", onChange: (e) => setPhone(e.target.value) })] }), sent && _jsxs("div", { children: [_jsx("label", { className: "label", htmlFor: "otp-code", children: "Kode OTP" }), _jsx("input", { id: "otp-code", className: "input font-mono text-lg tracking-[0.4em]", value: otp, autoFocus: true, inputMode: "numeric", placeholder: "\u2022\u2022\u2022\u2022\u2022\u2022", onChange: (e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6)) })] })] }), sent && secondsLeft > 0 && _jsxs("p", { className: "mt-4 text-center text-sm text-slate-600", children: ["Kirim ulang kode tersedia dalam ", formatCountdown(secondsLeft), "."] }), _jsx("button", { disabled: busy || (sent ? otp.length !== 6 : phone.replace(/\D/g, '').length < 9), className: "btn-primary btn-lg mt-6 w-full", children: sent ? 'Masuk' : 'Kirim kode OTP' }), sent && secondsLeft === 0 && _jsx("button", { type: "button", className: "btn-ghost mt-2 w-full", disabled: busy, onClick: () => void request(), children: "Kirim ulang kode OTP" }), sent && _jsx("button", { type: "button", className: "btn-ghost mt-2 w-full", disabled: busy, onClick: editPhone, children: "Ubah nomor WhatsApp" }), message && _jsx("p", { className: "mt-4 rounded-xl bg-slate-100 px-3 py-2 text-sm text-slate-700", children: message })] }));
}
