import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { Code, DocsShell, Endpoint, Section } from '../components/docs';
const BASE = 'https://leonxlab.app/api/lm/v1';
const SECTIONS = [
    ['mulai', 'Mulai cepat'],
    ['konsep', 'Konsep'],
    ['auth', 'Autentikasi'],
    ['buat', 'Buat lisensi'],
    ['daftar', 'Daftar lisensi'],
    ['ubah', 'Ubah / cabut'],
    ['aktivasi', 'Aktivasi perangkat'],
    ['validasi', 'Validasi'],
    ['nonaktif', 'Nonaktifkan'],
    ['tanda-tangan', 'Verifikasi offline'],
    ['error', 'Kode error'],
];
export function LicenseManagerDocsPage() {
    return (_jsxs(DocsShell, { current: "/docs/license-manager", title: "License Manager", intro: "Tambahkan sistem lisensi ke aplikasi desktop, web, atau mobile Anda: buat kode lisensi, batasi jumlah perangkat, validasi online, dan verifikasi respons secara offline dengan tanda tangan Ed25519.", actions: _jsxs(_Fragment, { children: [_jsx("a", { href: "/products/license-manager", className: "btn-primary", children: "Berlangganan Rp100.000/bulan" }), _jsx("a", { href: "/orders", className: "btn-outline", children: "Lihat API key saya" })] }), sections: SECTIONS, children: [_jsxs(Section, { id: "mulai", title: "Mulai cepat", children: [_jsxs("ol", { className: "list-decimal space-y-2 pl-5", children: [_jsxs("li", { children: ["Beli langganan License Manager. Setelah bayar, halaman pesanan menampilkan ", _jsx("b", { children: "Account ID" }), ", ", _jsx("b", { children: "API key" }), ", dan ", _jsx("b", { children: "public key" }), "."] }), _jsxs("li", { children: ["Di ", _jsx("b", { children: "server" }), " Anda, buat lisensi untuk setiap pelanggan dengan API key."] }), _jsxs("li", { children: ["Di ", _jsx("b", { children: "aplikasi" }), " Anda, panggil ", _jsx("code", { children: "/activate" }), " sekali saat pelanggan memasukkan kode, lalu ", _jsx("code", { children: "/validate" }), " saat aplikasi dibuka."] })] }), _jsxs("p", { children: ["Base URL: ", _jsx("code", { className: "rounded bg-slate-100 px-1.5 py-0.5", children: BASE }), ". Semua request dan respons memakai JSON."] })] }), _jsx(Section, { id: "konsep", title: "Konsep", children: _jsxs("ul", { className: "list-disc space-y-2 pl-5", children: [_jsxs("li", { children: [_jsx("b", { children: "Account ID" }), " (", _jsx("code", { children: "lm_\u2026" }), "): identitas publik Anda. Aman ditanam di aplikasi."] }), _jsxs("li", { children: [_jsx("b", { children: "API key" }), " (", _jsx("code", { children: "lmk_live_\u2026" }), "): rahasia untuk membuat/mengubah lisensi. Simpan hanya di server."] }), _jsxs("li", { children: [_jsx("b", { children: "License key" }), ": kode 5\u00D74 karakter (mis. ", _jsx("code", { children: "K7P4-9X2M-Q8HF-3T6W-8R2N" }), ") yang Anda berikan ke pelanggan. Huruf besar/kecil dan tanda hubung diabaikan."] }), _jsxs("li", { children: [_jsx("b", { children: "Device ID" }), ": string unik per perangkat dari aplikasi Anda (mis. hash machine ID). Dipakai untuk batas aktivasi."] }), _jsxs("li", { children: [_jsx("b", { children: "Product" }), ": label bebas untuk membedakan aplikasi Anda (default ", _jsx("code", { children: "default" }), ")."] })] }) }), _jsxs(Section, { id: "auth", title: "Autentikasi", children: [_jsx("p", { children: "Endpoint pengelolaan memakai header Bearer dengan API key:" }), _jsx(Code, { children: `Authorization: Bearer lmk_live_xxxxxxxxxxxxxxxx` }), _jsxs("p", { children: ["Endpoint klien (", _jsx("code", { children: "activate" }), ", ", _jsx("code", { children: "validate" }), ", ", _jsx("code", { children: "deactivate" }), ") tidak memakai rahasia, cukup Account ID. Jika langganan berakhir, semua endpoint mengembalikan ", _jsx("code", { children: "402 subscription_expired" }), "."] }), _jsx(Endpoint, { method: "GET", path: "/account", auth: "secret" }), _jsx(Endpoint, { method: "POST", path: "/account/rotate-key", auth: "secret" }), _jsx("p", { className: "text-sm text-slate-500", children: "Rotasi key langsung menonaktifkan key lama." })] }), _jsxs(Section, { id: "buat", title: "Buat lisensi", children: [_jsx(Endpoint, { method: "POST", path: "/licenses", auth: "secret" }), _jsxs("p", { children: ["Body (semua opsional): ", _jsx("code", { children: "product" }), ", ", _jsx("code", { children: "customerRef" }), ", ", _jsx("code", { children: "maxActivations" }), " (default 1), ", _jsx("code", { children: "expiresAt" }), " (ISO 8601 atau null), ", _jsx("code", { children: "metadata" }), " (objek)."] }), _jsx(Code, { children: `curl -X POST ${BASE}/licenses \\
  -H "Authorization: Bearer $LM_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"product":"kasir-pro","customerRef":"INV-1029","maxActivations":2,"expiresAt":"2027-12-31T23:59:59Z"}'` }), _jsx(Code, { children: `{
  "ok": true,
  "license": {
    "licenseKey": "K7P4-9X2M-Q8HF-3T6W-8R2N",
    "product": "kasir-pro",
    "customerRef": "INV-1029",
    "status": "active",
    "maxActivations": 2,
    "activations": 0,
    "expiresAt": "2027-12-31T23:59:59.000Z",
    "metadata": null,
    "createdAt": "2026-10-20T08:00:00.000Z"
  }
}` })] }), _jsxs(Section, { id: "daftar", title: "Daftar lisensi", children: [_jsx(Endpoint, { method: "GET", path: "/licenses?product=kasir-pro&status=active&limit=50&offset=0", auth: "secret" }), _jsxs("p", { children: ["Mengembalikan ", _jsx("code", { children: "licenses[]" }), " beserta jumlah perangkat aktif tiap lisensi."] })] }), _jsxs(Section, { id: "ubah", title: "Ubah atau cabut lisensi", children: [_jsx(Endpoint, { method: "PATCH", path: "/licenses/{licenseKey}", auth: "secret" }), _jsxs("p", { children: ["Field yang bisa diubah: ", _jsx("code", { children: "status" }), " (", _jsx("code", { children: "active" }), " | ", _jsx("code", { children: "revoked" }), "), ", _jsx("code", { children: "maxActivations" }), ", ", _jsx("code", { children: "expiresAt" }), ", ", _jsx("code", { children: "customerRef" }), ", ", _jsx("code", { children: "metadata" }), "."] }), _jsx(Code, { children: `curl -X PATCH ${BASE}/licenses/K7P4-9X2M-Q8HF-3T6W-8R2N \\
  -H "Authorization: Bearer $LM_API_KEY" -H "Content-Type: application/json" \\
  -d '{"status":"revoked"}'` })] }), _jsxs(Section, { id: "aktivasi", title: "Aktivasi perangkat", children: [_jsx(Endpoint, { method: "POST", path: "/activate", auth: "public" }), _jsx("p", { children: "Dipanggil dari aplikasi saat pelanggan memasukkan kode. Perangkat yang sama boleh memanggil berulang tanpa memakai slot baru." }), _jsx(Code, { children: `const res = await fetch('${BASE}/activate', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ accountId: 'lm_xxxxxxxxxxxx', licenseKey, deviceId, deviceName: 'Kasir Depan' }),
});
const result = await res.json();
if (!result.valid) throw new Error(result.reason); // activation_limit, revoked, expired` }), _jsx(Code, { children: `{
  "ok": true,
  "accountId": "lm_xxxxxxxxxxxx",
  "licenseKey": "K7P4-9X2M-Q8HF-3T6W-8R2N",
  "product": "kasir-pro",
  "deviceId": "a1b2c3",
  "valid": true,
  "status": "active",
  "reason": null,
  "expiresAt": "2027-12-31T23:59:59.000Z",
  "issuedAt": "2026-10-20T08:01:00.000Z",
  "signature": "base64…"
}` })] }), _jsxs(Section, { id: "validasi", title: "Validasi", children: [_jsx(Endpoint, { method: "POST", path: "/validate", auth: "public" }), _jsxs("p", { children: ["Panggil saat aplikasi dibuka atau berkala (mis. tiap 6 jam). ", _jsx("code", { children: "valid: false" }), " dengan ", _jsx("code", { children: "reason" }), " ", _jsx("code", { children: "not_activated" }), ", ", _jsx("code", { children: "revoked" }), ", atau ", _jsx("code", { children: "expired" }), " berarti fitur harus dikunci. Simpan respons terakhir yang valid agar aplikasi tetap berjalan sementara saat offline."] })] }), _jsxs(Section, { id: "nonaktif", title: "Nonaktifkan perangkat", children: [_jsx(Endpoint, { method: "POST", path: "/deactivate", auth: "public" }), _jsx("p", { children: "Membebaskan slot perangkat (mis. saat pelanggan pindah komputer). Body sama dengan aktivasi." })] }), _jsxs(Section, { id: "tanda-tangan", title: "Verifikasi offline (Ed25519)", children: [_jsxs("p", { children: ["Setiap respons ", _jsx("code", { children: "activate" }), "/", _jsx("code", { children: "validate" }), "/", _jsx("code", { children: "deactivate" }), " ditandatangani dengan private key akun Anda. Verifikasi dengan public key dari halaman pesanan. Data yang ditandatangani adalah semua field respons kecuali ", _jsx("code", { children: "ok" }), " dan ", _jsx("code", { children: "signature" }), ", diserialisasi JSON dengan kunci diurutkan alfabetis."] }), _jsx(Code, { children: `import { verify } from 'node:crypto';

function verifyLicense(response, publicKeyPem) {
  const { ok, signature, ...payload } = response;
  const canonical = JSON.stringify(payload, Object.keys(payload).sort());
  return verify(null, Buffer.from(canonical), publicKeyPem, Buffer.from(signature, 'base64'));
}` }), _jsx("p", { className: "text-sm text-slate-500", children: "Dengan verifikasi ini, respons yang disimpan di disk tidak bisa dipalsukan pengguna untuk membuka aplikasi." })] }), _jsx(Section, { id: "error", title: "Kode error", children: _jsx("div", { className: "overflow-x-auto", children: _jsxs("table", { className: "w-full text-left text-sm", children: [_jsx("thead", { className: "text-slate-500", children: _jsxs("tr", { children: [_jsx("th", { className: "py-2 pr-4", children: "HTTP" }), _jsx("th", { className: "py-2 pr-4", children: "error" }), _jsx("th", { className: "py-2", children: "Arti" })] }) }), _jsx("tbody", { className: "divide-y divide-[color:var(--line)]", children: [
                                    ['400', 'invalid_request', 'Body tidak lengkap atau format salah'],
                                    ['401', 'unauthorized', 'API key tidak ada atau salah'],
                                    ['402', 'subscription_expired', 'Langganan License Manager berakhir'],
                                    ['404', 'unknown_account / invalid_license / not_found', 'Account ID atau kode lisensi tidak dikenal'],
                                    ['429', 'rate_limited', 'Terlalu banyak request (120/menit klien, 300/menit pengelolaan)'],
                                ].map(([code, error, meaning]) => _jsxs("tr", { children: [_jsx("td", { className: "py-2 pr-4 font-mono", children: code }), _jsx("td", { className: "py-2 pr-4 font-mono", children: error }), _jsx("td", { className: "py-2", children: meaning })] }, error)) })] }) }) })] }));
}
