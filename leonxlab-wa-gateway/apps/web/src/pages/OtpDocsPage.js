import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { Code, DocsShell, Endpoint, Section, Table } from '../components/docs';
const BASE = 'https://lma1s-wa.leonxlab.com/api/otp/v1';
const SECTIONS = [
    ['mulai', 'Mulai cepat'],
    ['harga', 'Harga & tier volume'],
    ['saldo', 'Saldo & top-up'],
    ['auth', 'Autentikasi'],
    ['kirim', 'Kirim OTP'],
    ['verifikasi', 'Verifikasi kode'],
    ['order', 'Riwayat order'],
    ['ledger', 'Mutasi saldo'],
    ['webhook', 'Webhook'],
    ['contoh', 'Contoh integrasi'],
    ['lainnya', 'Endpoint lain'],
    ['error', 'Kode error'],
];
export function OtpDocsPage() {
    return (_jsxs(DocsShell, { current: "/docs/otp", title: "LxOTP", intro: "Kirim kode OTP lewat WhatsApp tanpa harus menyiapkan nomor, sesi, atau server WhatsApp sendiri. Anda membeli saldo prabayar, lalu setiap OTP dipotong dari saldo itu sebesar harga layanan yang berlaku. Kode disimpan hanya sebagai hash SHA-256, jadi tidak ada seorang pun \u2014 termasuk kami \u2014 yang bisa membacanya kembali.", actions: _jsxs(_Fragment, { children: [_jsx("a", { href: "/console/otp", className: "btn-primary", children: "Buka dashboard" }), _jsx("a", { href: "/docs/lxpay", className: "btn-outline", children: "LxPay" })] }), sections: SECTIONS, children: [_jsxs(Section, { id: "mulai", title: "Mulai cepat", children: [_jsxs("ol", { className: "list-decimal space-y-2 pl-5", children: [_jsxs("li", { children: ["Daftar di ", _jsx("a", { href: "/console/otp", className: "link", children: "dashboard LxOTP" }), ". Akun baru langsung mendapat bonus saldo percobaan."] }), _jsxs("li", { children: ["Salin ", _jsx("b", { children: "API key" }), " (", _jsx("code", { children: "otpk_live_\u2026" }), ") \u2014 hanya ditampilkan sekali saat pendaftaran. Jika hilang, putar ulang dari dashboard."] }), _jsxs("li", { children: ["Isi saldo lewat QRIS di menu ", _jsx("b", { children: "Top-up" }), ". Nominal yang dibayar = jumlah top-up + kode unik; saldo yang masuk sebesar jumlah top-up."] }), _jsxs("li", { children: ["Panggil ", _jsx("code", { children: "POST /send-otp" }), " dengan nomor tujuan. Respons berisi ", _jsx("code", { children: "reference" }), " order \u2014 simpan itu untuk verifikasi."] })] }), _jsx("p", { children: "Base URL:" }), _jsx(Code, { children: BASE }), _jsx("p", { children: "URL lama di leonxlab.app tetap berfungsi sementara. Tanggal penonaktifan URL lama: __________." }), _jsx("p", { className: "text-[13px] text-[color:var(--ink-2)]", children: "Semua nominal dalam rupiah bulat. Semua waktu dalam ISO-8601 UTC." })] }), _jsxs(Section, { id: "harga", title: "Harga & tier volume", children: [_jsxs("p", { children: ["Harga per OTP turun otomatis mengikuti jumlah yang dikirim dalam satu permintaan (", _jsx("code", { children: "qty" }), "). Harga yang berlaku adalah tier terdalam yang tercapai, bukan rata-rata bertingkat."] }), _jsx(Endpoint, { method: "GET", path: "/services", auth: "public" }), _jsx(Code, { title: "200 OK", children: `{
  "ok": true,
  "currency": "IDR",
  "limits": { "minTopup": 10000, "maxTopup": 20000000, "maxOrderQty": 1000 },
  "services": [
    {
      "code": "wa-otp",
      "name": "WhatsApp OTP",
      "channel": "whatsapp",
      "basePrice": 350,
      "price": 350,
      "priceFrom": 235,
      "tiers": [
        { "minQty": 1,    "unitPrice": 350, "priceAfterDiscount": 350 },
        { "minQty": 100,  "unitPrice": 300, "priceAfterDiscount": 300 },
        { "minQty": 1000, "unitPrice": 265, "priceAfterDiscount": 265 },
        { "minQty": 10000, "unitPrice": 235, "priceAfterDiscount": 235 }
      ]
    }
  ]
}` }), _jsx(Table, { head: ['Kolom', 'Artinya'], rows: [
                            [_jsx("code", { children: "basePrice" }), 'Harga satuan sebelum tier dan diskon.'],
                            [_jsx("code", { children: "price" }), _jsxs(_Fragment, { children: ["Harga yang Anda bayar untuk ", _jsx("code", { children: "qty" }), " = 1, sudah termasuk diskon akun Anda."] })],
                            [_jsx("code", { children: "priceFrom" }), 'Harga terendah yang bisa dicapai pada tier terdalam, sebelum diskon akun.'],
                            [_jsx("code", { children: "tiers[].priceAfterDiscount" }), 'Harga satuan pada tier tersebut setelah diskon akun Anda.'],
                        ] }), _jsxs("p", { children: ["Akun dengan volume besar mendapat ", _jsx("b", { children: "diskon akun" }), " (0\u201360%) yang diatur oleh admin dan berlaku di atas tier. Diskon tidak akan pernah menurunkan harga di bawah harga modal layanan, jadi harga yang tampil selalu bisa dipakai."] }), _jsxs("p", { children: ["Untuk menghitung biaya sebelum mengirim, gunakan ", _jsx("code", { children: "POST /quote" }), " \u2014 endpoint ini tidak memotong saldo."] }), _jsx(Endpoint, { method: "POST", path: "/quote", auth: "secret" }), _jsx(Code, { title: "Request", children: `{ "serviceCode": "wa-otp", "qty": 1000 }` }), _jsx(Code, { title: "200 OK", children: `{
  "ok": true,
  "quote": { "serviceCode": "wa-otp", "name": "WhatsApp OTP", "qty": 1000, "unitPrice": 265, "total": 265000, "currency": "IDR" }
}` })] }), _jsxs(Section, { id: "saldo", title: "Saldo & top-up", children: [_jsxs("p", { children: ["Saldo adalah prabayar: OTP tidak akan terkirim bila saldo tidak mencukupi, dan permintaan dijawab", _jsx("code", { children: "402 insufficient_balance" }), ". Setiap perubahan saldo tercatat di ledger, sehingga saldo akun selalu bisa direkonsiliasi."] }), _jsx(Endpoint, { method: "GET", path: "/balance", auth: "secret" }), _jsx(Endpoint, { method: "POST", path: "/topups", auth: "secret" }), _jsx(Code, { title: "Request", children: `{ "amount": 50000 }` }), _jsx(Code, { title: "201 Created", children: `{
  "ok": true,
  "topup": {
    "reference": "otpt_m3k9x2a1f4c8",
    "amount": 50000,
    "totalAmount": 50417,
    "uniqueCode": 417,
    "status": "PENDING",
    "expiresAt": "2026-10-20T09:15:00.000Z",
    "qrisPayload": "00020101021226…"
  },
  "pay": { "amount": 50417, "uniqueCode": 417, "qrisPayload": "00020101021226…" }
}` }), _jsx(Table, { head: ['Aturan', 'Keterangan'], rows: [
                            ['Nominal', _jsxs(_Fragment, { children: ["Minimal ", _jsx("b", { children: "Rp10.000" }), ", maksimal ", _jsx("b", { children: "Rp20.000.000" }), " per top-up."] })],
                            ['Kode unik', 'Ditambahkan ke nominal yang harus dibayar, 1–999, unik di antara top-up PENDING akun Anda. Fungsinya memisahkan pembayaran masuk pada satu akun QRIS yang sama.'],
                            ['Yang dikreditkan', _jsxs(_Fragment, { children: ["Sejumlah ", _jsx("code", { children: "amount" }), ", bukan ", _jsx("code", { children: "totalAmount" }), ". Kode unik bukan biaya layanan."] })],
                            ['Kedaluwarsa', 'Top-up PENDING berlaku 60 menit. Setelah dibayar, admin mengonfirmasi dan saldo masuk.'],
                        ] }), _jsxs("p", { children: ["Render ", _jsx("code", { children: "qrisPayload" }), " sebagai QR di aplikasi Anda, atau tampilkan sebagai teks agar bisa disalin ke m-banking."] })] }), _jsxs(Section, { id: "auth", title: "Autentikasi", children: [_jsxs("p", { children: ["Setiap permintaan ke ", _jsx("code", { children: "/v1" }), " memakai API key pada header ", _jsx("code", { children: "Authorization" }), ":"] }), _jsx(Code, { children: `Authorization: Bearer otpk_live_xxxxxxxxxxxxxxxxxxxx` }), _jsx(Table, { head: ['Key', 'Dipakai untuk'], rows: [
                            [_jsx("code", { children: "otpk_live_\u2026" }), 'Seluruh endpoint akun di /v1. Jangan pernah ditaruh di kode klien (browser/aplikasi mobile); panggil dari server Anda.'],
                            [_jsx("code", { children: "webhookSecret" }), 'Menandatangani payload webhook yang kami kirim ke Anda (header X-Otp-Signature).'],
                        ] }), _jsxs("p", { children: ["Jika key bocor, putar ulang lewat dashboard atau ", _jsx("code", { children: "POST /portal/rotate-api-key" }), ". Key lama langsung tidak berlaku."] })] }), _jsxs(Section, { id: "kirim", title: "Kirim OTP", children: [_jsx(Endpoint, { method: "POST", path: "/send-otp", auth: "secret" }), _jsx(Code, { title: "Request", children: `{
  "serviceCode": "wa-otp",
  "phone": "62812****1234",
  "qty": 1,
  "metadata": { "orderId": "INV-2026-0042" }
}` }), _jsx(Table, { head: ['Field', 'Keterangan'], rows: [
                            [_jsx("code", { children: "serviceCode" }), _jsxs(_Fragment, { children: ["Kode layanan dari ", _jsx("code", { children: "GET /services" }), ". Default ", _jsx("code", { children: "wa-otp" }), "."] })],
                            [_jsx("code", { children: "phone" }), _jsxs(_Fragment, { children: ["Nomor tujuan. Boleh ", _jsx("code", { children: "08\u2026" }), ", ", _jsx("code", { children: "8\u2026" }), ", atau ", _jsx("code", { children: "62\u2026" }), "; dinormalkan ke format ", _jsx("code", { children: "62\u2026" }), "."] })],
                            [_jsx("code", { children: "qty" }), _jsxs(_Fragment, { children: ["Jumlah OTP dalam satu permintaan, 1\u20131000. Setiap OTP adalah satu order dengan ", _jsx("code", { children: "reference" }), " sendiri."] })],
                            [_jsx("code", { children: "metadata" }), 'Objek bebas (maks. 8 MB) yang dikembalikan apa adanya di order. Berguna untuk menautkan ke order sistem Anda.'],
                        ] }), _jsx(Code, { title: "201 Created", children: `{
  "ok": true,
  "order": {
    "reference": "otpo_m3k9x2a1f4c8",
    "serviceCode": "wa-otp",
    "channel": "whatsapp",
    "phone": "62812****1234",
    "status": "SENT",
    "price": 350,
    "attempts": 0,
    "expiresAt": "2026-10-20T08:20:00.000Z",
    "sentAt": "2026-10-20T08:15:04.120Z",
    "verifiedAt": null
  },
  "charged": { "unitPrice": 350, "total": 350, "currency": "IDR" },
  "balance": 49650,
  "verifyUrl": "https://lma1s-wa.leonxlab.com/api/otp/v1/orders/otpo_m3k9x2a1f4c8/verify"
}` }), _jsxs("p", { children: ["Respons ", _jsx("b", { children: "tidak pernah" }), " memuat kode OTP. Kode hanya dikirim ke nomor tujuan; di database hanya tersimpan hash SHA-256-nya. Jika pengiriman gagal, saldo dikembalikan penuh dan order ditutup sebagai", _jsx("code", { children: "FAILED" }), " \u2014 permintaan dijawab ", _jsx("code", { children: "502 delivery_failed" }), "."] }), _jsx("p", { children: "Kirim ulang memakai order yang sudah ada (memotong saldo lagi, satu order baru):" }), _jsx(Endpoint, { method: "POST", path: "/resend-otp", auth: "secret" }), _jsx(Code, { title: "Request", children: `{ "reference": "otpo_m3k9x2a1f4c8", "phone": "62812****1234" }` })] }), _jsxs(Section, { id: "verifikasi", title: "Verifikasi kode", children: [_jsx("p", { children: "Panggil endpoint ini dari server Anda ketika pengguna mengetik kode yang mereka terima." }), _jsx(Endpoint, { method: "POST", path: "/orders/{reference}/verify", auth: "secret" }), _jsx(Code, { title: "Request", children: `{ "otp": "483920" }` }), _jsx(Code, { title: "200 OK \u2014 cocok", children: `{
  "ok": true,
  "verified": true,
  "alreadyVerified": false,
  "order": { "reference": "otpo_m3k9x2a1f4c8", "status": "VERIFIED", "verifiedAt": "2026-10-20T08:16:11.004Z" }
}` }), _jsx(Code, { title: "400 Bad Request \u2014 tidak cocok", children: `{ "ok": false, "verified": false, "alreadyVerified": false, "order": { "attempts": 1, "status": "SENT" } }` }), _jsx(Table, { head: ['Aturan', 'Keterangan'], rows: [
                            ['Sekali pakai', _jsxs(_Fragment, { children: ["Order yang sudah ", _jsx("code", { children: "VERIFIED" }), " mengembalikan ", _jsx("code", { children: "alreadyVerified: true" }), ", bukan kesalahan. Verifikasi ulang tidak pernah berhasil dua kali untuk kode yang sama."] })],
                            ['Batas percobaan', _jsxs(_Fragment, { children: ["Setelah ", _jsx("b", { children: "5" }), " kode salah, order dikunci menjadi ", _jsx("code", { children: "FAILED" }), ". Kirim OTP baru bila pengguna salah terus."] })],
                            ['Kedaluwarsa', _jsxs(_Fragment, { children: ["Kode berlaku ", _jsx("b", { children: "5 menit" }), ". Setelah itu order menjadi ", _jsx("code", { children: "EXPIRED" }), " dan verifikasi dijawab ", _jsx("code", { children: "410 otp_expired" }), "."] })],
                            ['Perbandingan', 'Hash dibandingkan dengan timingSafeEqual, sehingga waktu respons tidak membocorkan seberapa dekat tebakan.'],
                        ] })] }), _jsxs(Section, { id: "order", title: "Riwayat order", children: [_jsx(Endpoint, { method: "GET", path: "/orders?limit=50&offset=0", auth: "secret" }), _jsx(Endpoint, { method: "GET", path: "/orders/{reference}", auth: "secret" }), _jsx("p", { children: "Status order:" }), _jsx(Table, { head: ['Status', 'Artinya'], rows: [
                            [_jsx("code", { children: "PENDING" }), 'Order dibuat dan saldo dipotong, pengiriman sedang berjalan.'],
                            [_jsx("code", { children: "SENT" }), 'Pesan terkirim ke WhatsApp. Menunggu verifikasi.'],
                            [_jsx("code", { children: "VERIFIED" }), 'Kode dimasukkan dengan benar. Final.'],
                            [_jsx("code", { children: "EXPIRED" }), 'Batas waktu verifikasi habis. Final.'],
                            [_jsx("code", { children: "FAILED" }), 'Pengiriman gagal (saldo sudah dikembalikan) atau percobaan verifikasi habis.'],
                        ] })] }), _jsxs(Section, { id: "ledger", title: "Mutasi saldo", children: [_jsx(Endpoint, { method: "GET", path: "/ledger?limit=50", auth: "secret" }), _jsx(Code, { title: "200 OK", children: `{
  "ok": true,
  "entries": [
    { "type": "OTP_SENT", "direction": "debit",  "amount": 350,  "balanceAfter": 49650, "reference": "otpo_m3k9x2a1f4c8", "createdAt": "2026-10-20T08:15:03.900Z" },
    { "type": "TOPUP",    "direction": "credit", "amount": 50000, "balanceAfter": 50000, "reference": "otpt_m3k9x2a1f4c8", "createdAt": "2026-10-20T08:02:44.011Z" },
    { "type": "BONUS",    "direction": "credit", "amount": 1000,  "balanceAfter": 1000,  "reference": null,              "createdAt": "2026-10-20T08:00:12.500Z" }
  ]
}` }), _jsx(Table, { head: ['type', 'Kapan muncul'], rows: [
                            [_jsx("code", { children: "BONUS" }), 'Bonus saldo saat akun pertama kali didaftarkan.'],
                            [_jsx("code", { children: "TOPUP" }), 'Top-up dikonfirmasi setelah pembayaran QRIS diterima.'],
                            [_jsx("code", { children: "OTP_SENT" }), 'Saldo dipotong saat OTP dibuat dan dikirim.'],
                            [_jsx("code", { children: "OTP_REFUND" }), 'Pengiriman gagal; potongan dikembalikan penuh.'],
                            [_jsx("code", { children: "ADJUSTMENT" }), 'Koreksi manual oleh admin (promo, kompensasi, pembetulan).'],
                        ] }), _jsxs("p", { children: [_jsx("code", { children: "balanceAfter" }), " adalah saldo setelah mutasi tersebut, sehingga entri terbaru harus sama dengan ", _jsx("code", { children: "GET /balance" }), "."] })] }), _jsxs(Section, { id: "webhook", title: "Webhook", children: [_jsxs("p", { children: ["Isi ", _jsx("b", { children: "URL webhook" }), " di dashboard. Kami mengirim POST JSON setiap kali order terkirim atau top-up dibayar, dengan tanda tangan di header ", _jsx("code", { children: "X-Otp-Signature" }), ":"] }), _jsx(Code, { children: `X-Otp-Signature: sha256_hex(webhookSecret + "." + rawBody)` }), _jsx(Code, { title: "otp.sent", children: `{
  "event": "otp.sent",
  "reference": "otpo_m3k9x2a1f4c8",
  "phone": "62812****1234",
  "serviceCode": "wa-otp",
  "status": "SENT",
  "price": 350,
  "balance": 49650,
  "sentAt": "2026-10-20T08:15:04.120Z"
}` }), _jsx(Code, { title: "topup.paid", children: `{
  "event": "topup.paid",
  "reference": "otpt_m3k9x2a1f4c8",
  "amount": 50000,
  "balance": 50000,
  "paidAt": "2026-10-20T08:02:44.000Z"
}` }), _jsx(Table, { head: ['Aturan', 'Keterangan'], rows: [
                            ['Balas 2xx', 'Setiap balasan non-2xx diulang hingga 3 kali (1,5 detik lalu 3 detik).'],
                            ['Idempoten', _jsxs(_Fragment, { children: ["Pakai ", _jsx("code", { children: "reference" }), " sebagai kunci idempoten; event yang sama bisa tiba lebih dari sekali."] })],
                            ['Verifikasi dulu', 'Hitung ulang tanda tangan dari body mentah sebelum memproses. Jangan percaya body tanpa tanda tangan yang cocok.'],
                        ] })] }), _jsxs(Section, { id: "contoh", title: "Contoh integrasi", children: [_jsx(Code, { title: "Node.js \u2014 kirim lalu verifikasi", children: `const BASE = 'https://lma1s-wa.leonxlab.com/api/otp/v1';
const headers = { Authorization: \`Bearer \${process.env.OTP_API_KEY}\`, 'Content-Type': 'application/json' };

// 1. Kirim kode ke nomor pengguna.
const sent = await fetch(\`\${BASE}/send-otp\`, {
  method: 'POST',
  headers,
  body: JSON.stringify({ serviceCode: 'wa-otp', phone: user.phone, metadata: { userId: user.id } }),
}).then((r) => r.json());

if (!sent.ok) throw new Error(sent.message); // 402 = saldo habis, 502 = gagal kirim (saldo sudah kembali)
const reference = sent.order.reference;

// 2. Saat pengguna mengetik kode yang diterima.
const result = await fetch(\`\${BASE}/orders/\${reference}/verify\`, {
  method: 'POST',
  headers,
  body: JSON.stringify({ otp: input }),
}).then((r) => r.json());

if (result.verified) await login(user);` }), _jsx(Code, { title: "PHP \u2014 kirim OTP", children: `<?php
$ch = curl_init('https://lma1s-wa.leonxlab.com/api/otp/v1/send-otp');
curl_setopt_array($ch, [
    CURLOPT_POST => true,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_HTTPHEADER => [
        'Authorization: Bearer ' . getenv('OTP_API_KEY'),
        'Content-Type: application/json',
    ],
    CURLOPT_POSTFIELDS => json_encode([
        'serviceCode' => 'wa-otp',
        'phone' => $user->phone,
        'metadata' => ['orderId' => $order->id],
    ]),
]);
$result = json_decode(curl_exec($ch), true);
if (!$result['ok']) {
    throw new RuntimeException($result['message']);
}
$reference = $result['order']['reference'];` }), _jsx(Code, { title: "Verifikasi tanda tangan webhook (Node.js)", children: `import { createHash, timingSafeEqual } from 'node:crypto';

const expected = createHash('sha256').update(\`\${secret}.\${rawBody}\`).digest('hex');
const given = String(req.headers['x-otp-signature'] || '');
const valid = given.length === expected.length && timingSafeEqual(Buffer.from(given), Buffer.from(expected));
if (!valid) return res.sendStatus(401);` })] }), _jsxs(Section, { id: "lainnya", title: "Endpoint lain", children: [_jsx(Endpoint, { method: "GET", path: "/me", auth: "secret" }), _jsx("p", { children: "Profil akun, status, diskon, konfigurasi webhook, dan sisa saldo dalam satu panggilan." }), _jsx(Endpoint, { method: "GET", path: "/topups", auth: "secret" }), _jsx(Endpoint, { method: "GET", path: "/topups/{reference}", auth: "secret" }), _jsx(Endpoint, { method: "GET", path: "/v1", auth: "public" }), _jsx("p", { children: "Indeks seluruh endpoint LxOTP beserta dokumentasinya." })] }), _jsxs(Section, { id: "error", title: "Kode error", children: [_jsxs("p", { children: ["Semua kesalahan berbentuk ", _jsx("code", { children: `{ "ok": false, "error": "kode", "message": "penjelasan" }` }), "."] }), _jsx(Table, { head: ['HTTP', 'error', 'Penyebab'], rows: [
                            ['400', _jsx("code", { children: "invalid_request" }), 'Body tidak lolos validasi (field wajib, tipe, atau batas nilai).'],
                            ['400', _jsx("code", { children: "invalid_phone" }), 'Nomor tidak bisa dinormalkan ke format 62… yang valid.'],
                            ['400', _jsx("code", { children: "invalid_qty" }), 'Jumlah di luar 1–1000 per permintaan.'],
                            ['400', _jsx("code", { children: "amount_too_small" }), 'Top-up di bawah Rp10.000.'],
                            ['400', _jsx("code", { children: "amount_too_large" }), 'Top-up di atas Rp20.000.000.'],
                            ['401', _jsx("code", { children: "unauthorized" }), 'API key tidak ada atau tidak dikenal.'],
                            ['402', _jsx("code", { children: "insufficient_balance" }), 'Saldo tidak mencukupi untuk order ini.'],
                            ['403', _jsx("code", { children: "account_suspended" }), 'Akun dinonaktifkan oleh admin.'],
                            ['404', _jsx("code", { children: "order_not_found" }), 'Reference bukan milik akun ini, atau tidak ada.'],
                            ['404', _jsx("code", { children: "service_not_found" }), 'Kode layanan tidak ada atau sudah nonaktif.'],
                            ['409', _jsx("code", { children: "order_not_verifiable" }), 'Order sudah EXPIRED atau FAILED.'],
                            ['409', _jsx("code", { children: "channel_unavailable" }), 'Channel layanan tersebut belum diaktifkan.'],
                            ['409', _jsx("code", { children: "topup_not_pending" }), 'Top-up sudah dibayar atau dibatalkan.'],
                            ['410', _jsx("code", { children: "otp_expired" }), 'Kode melewati masa berlaku 5 menit.'],
                            ['429', _jsx("code", { children: "rate_limited" }), 'Lebih dari 120 permintaan per menit dari satu IP.'],
                            ['502', _jsx("code", { children: "delivery_failed" }), 'WhatsApp gagal mengirim; saldo sudah dikembalikan.'],
                            ['503', _jsx("code", { children: "qris_unavailable" }), 'QRIS sedang tidak tersedia; coba lagi beberapa saat.'],
                        ] })] })] }));
}
