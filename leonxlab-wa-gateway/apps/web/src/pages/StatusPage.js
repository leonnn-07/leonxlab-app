import { jsx as _jsx, Fragment as _Fragment, jsxs as _jsxs } from "react/jsx-runtime";
import { useCallback, useEffect, useState } from 'react';
import { SiteLayout } from '../components/site';
const LABEL = { operational: 'Normal', degraded: 'Terganggu', down: 'Tidak berfungsi', unconfigured: 'Tidak aktif' };
const DOT = { operational: 'bg-[#0f7b0f]', degraded: 'bg-[#c19c00]', down: 'bg-[#c42b1c]', unconfigured: 'bg-[#8a8a8a]' };
const BANNER = {
    operational: { text: 'Semua layanan berjalan normal', cls: 'border-l-[#0f7b0f]' },
    degraded: { text: 'Sebagian layanan terganggu', cls: 'border-l-[#c19c00]' },
    down: { text: 'Ada layanan yang tidak berfungsi', cls: 'border-l-[#c42b1c]' },
    unconfigured: { text: 'Status belum tersedia', cls: 'border-l-[#8a8a8a]' },
};
const REFRESH_SECONDS = 20;
function uptime(seconds) {
    const d = Math.floor(seconds / 86400);
    const h = Math.floor((seconds % 86400) / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    return d ? `${d} hari ${h} jam` : h ? `${h} jam ${m} menit` : `${m} menit`;
}
export function StatusPage() {
    const [report, setReport] = useState(null);
    const [failed, setFailed] = useState(false);
    const [countdown, setCountdown] = useState(REFRESH_SECONDS);
    const load = useCallback(async () => {
        try {
            const response = await fetch('/api/status', { cache: 'no-store' });
            if (!response.ok)
                throw new Error(String(response.status));
            setReport(await response.json());
            setFailed(false);
        }
        catch {
            setFailed(true);
        }
        setCountdown(REFRESH_SECONDS);
    }, []);
    useEffect(() => { void load(); }, [load]);
    useEffect(() => {
        const timer = window.setInterval(() => {
            setCountdown((value) => {
                if (value > 1)
                    return value - 1;
                if (document.visibilityState === 'visible')
                    void load();
                return REFRESH_SECONDS;
            });
        }, 1000);
        return () => window.clearInterval(timer);
    }, [load]);
    // If the API itself is unreachable the page still renders (it is served statically).
    const overall = failed ? 'down' : report?.state || 'unconfigured';
    const banner = failed ? { text: 'API tidak dapat dihubungi', cls: BANNER.down.cls } : BANNER[overall];
    return (_jsx(SiteLayout, { children: _jsxs("div", { className: "container-page max-w-3xl py-8", children: [_jsx("h1", { className: "text-2xl font-semibold", children: "Status layanan" }), _jsx("p", { className: "mt-1 text-[13px] text-[color:var(--ink-2)]", children: "Pemeriksaan langsung terhadap setiap layanan LeonXLab. Diperbarui otomatis." }), _jsx("section", { className: `card mt-6 border-l-4 p-5 ${report || failed ? banner.cls : ''}`, children: report || failed ? (_jsxs("div", { className: "flex flex-wrap items-center justify-between gap-2", children: [_jsx("div", { className: "text-lg font-semibold", children: banner.text }), _jsxs("div", { className: "text-[13px] text-[color:var(--ink-2)]", children: [report && _jsxs(_Fragment, { children: ["Diperiksa ", new Date(report.checkedAt).toLocaleTimeString('id-ID'), " \u00B7 "] }), "pembaruan dalam ", countdown, " dtk"] })] })) : _jsx("div", { className: "h-7 animate-pulse rounded bg-[#ebebeb]" }) }), _jsxs("section", { className: "card mt-4 overflow-hidden", children: [(report?.components || []).map((c) => (_jsxs("div", { className: "flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-[color:var(--line)] px-5 py-4 first:border-t-0", children: [_jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("div", { className: "font-semibold", children: c.name }), _jsx("div", { className: "text-[13px] text-[color:var(--ink-2)]", children: c.description })] }), _jsxs("div", { className: "text-right", children: [_jsxs("div", { className: "flex items-center justify-end gap-2 text-[13px] font-semibold", children: [_jsx("span", { className: `h-2.5 w-2.5 rounded-full ${DOT[c.state]}`, "aria-hidden": true }), LABEL[c.state]] }), _jsxs("div", { className: "text-xs text-[color:var(--ink-2)]", children: [c.detail, c.latencyMs !== null && c.latencyMs > 0 ? ` · ${c.latencyMs} ms` : ''] })] })] }, c.id))), !report && !failed && [0, 1, 2, 3].map((i) => _jsx("div", { className: "m-5 h-8 animate-pulse rounded bg-[#ebebeb]" }, i)), failed && !report && _jsx("p", { className: "p-5 text-[13px]", children: "Server API tidak merespons. Toko dan pembayaran mungkin tidak dapat digunakan untuk sementara." })] }), report && _jsxs("p", { className: "mt-4 text-xs text-[color:var(--ink-2)]", children: ["Server berjalan selama ", uptime(report.uptimeSeconds), ". Data JSON: ", _jsx("a", { href: "/api/status", className: "link", children: "/api/status" })] })] }) }));
}
