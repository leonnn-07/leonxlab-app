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
] as const;

export function OtpDocsPage() {
  return (
    <DocsShell
      current="/docs/otp"
      title="LxOTP"
      intro="Kirim kode OTP lewat WhatsApp tanpa harus menyiapkan nomor, sesi, atau server WhatsApp sendiri. Anda membeli saldo prabayar, lalu setiap OTP dipotong dari saldo itu sebesar harga layanan yang berlaku. Kode disimpan hanya sebagai hash SHA-256, jadi tidak ada seorang pun — termasuk kami — yang bisa membacanya kembali."
      actions={<><a href="/console/otp" className="btn-primary">Buka dashboard</a><a href="/docs/lxpay" className="btn-outline">LxPay</a></>}
      sections={SECTIONS}
    >
      <Section id="mulai" title="Mulai cepat">
        <ol className="list-decimal space-y-2 pl-5">
          <li>Daftar di <a href="/console/otp" className="link">dashboard LxOTP</a>. Akun baru langsung mendapat bonus saldo percobaan.</li>
          <li>Salin <b>API key</b> (<code>otpk_live_…</code>) — hanya ditampilkan sekali saat pendaftaran. Jika hilang, putar ulang dari dashboard.</li>
          <li>Isi saldo lewat QRIS di menu <b>Top-up</b>. Nominal yang dibayar = jumlah top-up + kode unik; saldo yang masuk sebesar jumlah top-up.</li>
          <li>Panggil <code>POST /send-otp</code> dengan nomor tujuan. Respons berisi <code>reference</code> order — simpan itu untuk verifikasi.</li>
        </ol>
        <p>Base URL:</p>
        <Code>{BASE}</Code>
        <p>URL lama di leonxlab.app tetap berfungsi sementara. Tanggal penonaktifan URL lama: __________.</p>
        <p className="text-[13px] text-[color:var(--ink-2)]">Semua nominal dalam rupiah bulat. Semua waktu dalam ISO-8601 UTC.</p>
      </Section>

      <Section id="harga" title="Harga & tier volume">
        <p>
          Harga per OTP turun otomatis mengikuti jumlah yang dikirim dalam satu permintaan (<code>qty</code>).
          Harga yang berlaku adalah tier terdalam yang tercapai, bukan rata-rata bertingkat.
        </p>
        <Endpoint method="GET" path="/services" auth="public" />
        <Code title="200 OK">{`{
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
}`}</Code>
        <Table head={['Kolom', 'Artinya']} rows={[
          [<code>basePrice</code>, 'Harga satuan sebelum tier dan diskon.'],
          [<code>price</code>, <>Harga yang Anda bayar untuk <code>qty</code> = 1, sudah termasuk diskon akun Anda.</>],
          [<code>priceFrom</code>, 'Harga terendah yang bisa dicapai pada tier terdalam, sebelum diskon akun.'],
          [<code>tiers[].priceAfterDiscount</code>, 'Harga satuan pada tier tersebut setelah diskon akun Anda.'],
        ]} />
        <p>
          Akun dengan volume besar mendapat <b>diskon akun</b> (0–60%) yang diatur oleh admin dan berlaku di atas tier.
          Diskon tidak akan pernah menurunkan harga di bawah harga modal layanan, jadi harga yang tampil selalu bisa dipakai.
        </p>
        <p>Untuk menghitung biaya sebelum mengirim, gunakan <code>POST /quote</code> — endpoint ini tidak memotong saldo.</p>
        <Endpoint method="POST" path="/quote" auth="secret" />
        <Code title="Request">{`{ "serviceCode": "wa-otp", "qty": 1000 }`}</Code>
        <Code title="200 OK">{`{
  "ok": true,
  "quote": { "serviceCode": "wa-otp", "name": "WhatsApp OTP", "qty": 1000, "unitPrice": 265, "total": 265000, "currency": "IDR" }
}`}</Code>
      </Section>

      <Section id="saldo" title="Saldo & top-up">
        <p>
          Saldo adalah prabayar: OTP tidak akan terkirim bila saldo tidak mencukupi, dan permintaan dijawab
          <code>402 insufficient_balance</code>. Setiap perubahan saldo tercatat di ledger, sehingga saldo akun
          selalu bisa direkonsiliasi.
        </p>
        <Endpoint method="GET" path="/balance" auth="secret" />
        <Endpoint method="POST" path="/topups" auth="secret" />
        <Code title="Request">{`{ "amount": 50000 }`}</Code>
        <Code title="201 Created">{`{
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
}`}</Code>
        <Table head={['Aturan', 'Keterangan']} rows={[
          ['Nominal', <>Minimal <b>Rp10.000</b>, maksimal <b>Rp20.000.000</b> per top-up.</>],
          ['Kode unik', 'Ditambahkan ke nominal yang harus dibayar, 1–999, unik di antara top-up PENDING akun Anda. Fungsinya memisahkan pembayaran masuk pada satu akun QRIS yang sama.'],
          ['Yang dikreditkan', <>Sejumlah <code>amount</code>, bukan <code>totalAmount</code>. Kode unik bukan biaya layanan.</>],
          ['Kedaluwarsa', 'Top-up PENDING berlaku 60 menit. Setelah dibayar, admin mengonfirmasi dan saldo masuk.'],
        ]} />
        <p>Render <code>qrisPayload</code> sebagai QR di aplikasi Anda, atau tampilkan sebagai teks agar bisa disalin ke m-banking.</p>
      </Section>

      <Section id="auth" title="Autentikasi">
        <p>Setiap permintaan ke <code>/v1</code> memakai API key pada header <code>Authorization</code>:</p>
        <Code>{`Authorization: Bearer otpk_live_xxxxxxxxxxxxxxxxxxxx`}</Code>
        <Table head={['Key', 'Dipakai untuk']} rows={[
          [<code>otpk_live_…</code>, 'Seluruh endpoint akun di /v1. Jangan pernah ditaruh di kode klien (browser/aplikasi mobile); panggil dari server Anda.'],
          [<code>webhookSecret</code>, 'Menandatangani payload webhook yang kami kirim ke Anda (header X-Otp-Signature).'],
        ]} />
        <p>Jika key bocor, putar ulang lewat dashboard atau <code>POST /portal/rotate-api-key</code>. Key lama langsung tidak berlaku.</p>
      </Section>

      <Section id="kirim" title="Kirim OTP">
        <Endpoint method="POST" path="/send-otp" auth="secret" />
        <Code title="Request">{`{
  "serviceCode": "wa-otp",
  "phone": "62812****1234",
  "qty": 1,
  "metadata": { "orderId": "INV-2026-0042" }
}`}</Code>
        <Table head={['Field', 'Keterangan']} rows={[
          [<code>serviceCode</code>, <>Kode layanan dari <code>GET /services</code>. Default <code>wa-otp</code>.</>],
          [<code>phone</code>, <>Nomor tujuan. Boleh <code>08…</code>, <code>8…</code>, atau <code>62…</code>; dinormalkan ke format <code>62…</code>.</>],
          [<code>qty</code>, <>Jumlah OTP dalam satu permintaan, 1–1000. Setiap OTP adalah satu order dengan <code>reference</code> sendiri.</>],
          [<code>metadata</code>, 'Objek bebas (maks. 8 MB) yang dikembalikan apa adanya di order. Berguna untuk menautkan ke order sistem Anda.'],
        ]} />
        <Code title="201 Created">{`{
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
}`}</Code>
        <p>
          Respons <b>tidak pernah</b> memuat kode OTP. Kode hanya dikirim ke nomor tujuan; di database hanya tersimpan
          hash SHA-256-nya. Jika pengiriman gagal, saldo dikembalikan penuh dan order ditutup sebagai
          <code>FAILED</code> — permintaan dijawab <code>502 delivery_failed</code>.
        </p>
        <p>Kirim ulang memakai order yang sudah ada (memotong saldo lagi, satu order baru):</p>
        <Endpoint method="POST" path="/resend-otp" auth="secret" />
        <Code title="Request">{`{ "reference": "otpo_m3k9x2a1f4c8", "phone": "62812****1234" }`}</Code>
      </Section>

      <Section id="verifikasi" title="Verifikasi kode">
        <p>Panggil endpoint ini dari server Anda ketika pengguna mengetik kode yang mereka terima.</p>
        <Endpoint method="POST" path="/orders/{reference}/verify" auth="secret" />
        <Code title="Request">{`{ "otp": "483920" }`}</Code>
        <Code title="200 OK — cocok">{`{
  "ok": true,
  "verified": true,
  "alreadyVerified": false,
  "order": { "reference": "otpo_m3k9x2a1f4c8", "status": "VERIFIED", "verifiedAt": "2026-10-20T08:16:11.004Z" }
}`}</Code>
        <Code title="400 Bad Request — tidak cocok">{`{ "ok": false, "verified": false, "alreadyVerified": false, "order": { "attempts": 1, "status": "SENT" } }`}</Code>
        <Table head={['Aturan', 'Keterangan']} rows={[
          ['Sekali pakai', <>Order yang sudah <code>VERIFIED</code> mengembalikan <code>alreadyVerified: true</code>, bukan kesalahan. Verifikasi ulang tidak pernah berhasil dua kali untuk kode yang sama.</>],
          ['Batas percobaan', <>Setelah <b>5</b> kode salah, order dikunci menjadi <code>FAILED</code>. Kirim OTP baru bila pengguna salah terus.</>],
          ['Kedaluwarsa', <>Kode berlaku <b>5 menit</b>. Setelah itu order menjadi <code>EXPIRED</code> dan verifikasi dijawab <code>410 otp_expired</code>.</>],
          ['Perbandingan', 'Hash dibandingkan dengan timingSafeEqual, sehingga waktu respons tidak membocorkan seberapa dekat tebakan.'],
        ]} />
      </Section>

      <Section id="order" title="Riwayat order">
        <Endpoint method="GET" path="/orders?limit=50&offset=0" auth="secret" />
        <Endpoint method="GET" path="/orders/{reference}" auth="secret" />
        <p>Status order:</p>
        <Table head={['Status', 'Artinya']} rows={[
          [<code>PENDING</code>, 'Order dibuat dan saldo dipotong, pengiriman sedang berjalan.'],
          [<code>SENT</code>, 'Pesan terkirim ke WhatsApp. Menunggu verifikasi.'],
          [<code>VERIFIED</code>, 'Kode dimasukkan dengan benar. Final.'],
          [<code>EXPIRED</code>, 'Batas waktu verifikasi habis. Final.'],
          [<code>FAILED</code>, 'Pengiriman gagal (saldo sudah dikembalikan) atau percobaan verifikasi habis.'],
        ]} />
      </Section>

      <Section id="ledger" title="Mutasi saldo">
        <Endpoint method="GET" path="/ledger?limit=50" auth="secret" />
        <Code title="200 OK">{`{
  "ok": true,
  "entries": [
    { "type": "OTP_SENT", "direction": "debit",  "amount": 350,  "balanceAfter": 49650, "reference": "otpo_m3k9x2a1f4c8", "createdAt": "2026-10-20T08:15:03.900Z" },
    { "type": "TOPUP",    "direction": "credit", "amount": 50000, "balanceAfter": 50000, "reference": "otpt_m3k9x2a1f4c8", "createdAt": "2026-10-20T08:02:44.011Z" },
    { "type": "BONUS",    "direction": "credit", "amount": 1000,  "balanceAfter": 1000,  "reference": null,              "createdAt": "2026-10-20T08:00:12.500Z" }
  ]
}`}</Code>
        <Table head={['type', 'Kapan muncul']} rows={[
          [<code>BONUS</code>, 'Bonus saldo saat akun pertama kali didaftarkan.'],
          [<code>TOPUP</code>, 'Top-up dikonfirmasi setelah pembayaran QRIS diterima.'],
          [<code>OTP_SENT</code>, 'Saldo dipotong saat OTP dibuat dan dikirim.'],
          [<code>OTP_REFUND</code>, 'Pengiriman gagal; potongan dikembalikan penuh.'],
          [<code>ADJUSTMENT</code>, 'Koreksi manual oleh admin (promo, kompensasi, pembetulan).'],
        ]} />
        <p><code>balanceAfter</code> adalah saldo setelah mutasi tersebut, sehingga entri terbaru harus sama dengan <code>GET /balance</code>.</p>
      </Section>

      <Section id="webhook" title="Webhook">
        <p>
          Isi <b>URL webhook</b> di dashboard. Kami mengirim POST JSON setiap kali order terkirim atau top-up dibayar,
          dengan tanda tangan di header <code>X-Otp-Signature</code>:
        </p>
        <Code>{`X-Otp-Signature: sha256_hex(webhookSecret + "." + rawBody)`}</Code>
        <Code title="otp.sent">{`{
  "event": "otp.sent",
  "reference": "otpo_m3k9x2a1f4c8",
  "phone": "62812****1234",
  "serviceCode": "wa-otp",
  "status": "SENT",
  "price": 350,
  "balance": 49650,
  "sentAt": "2026-10-20T08:15:04.120Z"
}`}</Code>
        <Code title="topup.paid">{`{
  "event": "topup.paid",
  "reference": "otpt_m3k9x2a1f4c8",
  "amount": 50000,
  "balance": 50000,
  "paidAt": "2026-10-20T08:02:44.000Z"
}`}</Code>
        <Table head={['Aturan', 'Keterangan']} rows={[
          ['Balas 2xx', 'Setiap balasan non-2xx diulang hingga 3 kali (1,5 detik lalu 3 detik).'],
          ['Idempoten', <>Pakai <code>reference</code> sebagai kunci idempoten; event yang sama bisa tiba lebih dari sekali.</>],
          ['Verifikasi dulu', 'Hitung ulang tanda tangan dari body mentah sebelum memproses. Jangan percaya body tanpa tanda tangan yang cocok.'],
        ]} />
      </Section>

      <Section id="contoh" title="Contoh integrasi">
        <Code title="Node.js — kirim lalu verifikasi">{`const BASE = 'https://lma1s-wa.leonxlab.com/api/otp/v1';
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

if (result.verified) await login(user);`}</Code>
        <Code title="PHP — kirim OTP">{`<?php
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
$reference = $result['order']['reference'];`}</Code>
        <Code title="Verifikasi tanda tangan webhook (Node.js)">{`import { createHash, timingSafeEqual } from 'node:crypto';

const expected = createHash('sha256').update(\`\${secret}.\${rawBody}\`).digest('hex');
const given = String(req.headers['x-otp-signature'] || '');
const valid = given.length === expected.length && timingSafeEqual(Buffer.from(given), Buffer.from(expected));
if (!valid) return res.sendStatus(401);`}</Code>
      </Section>

      <Section id="lainnya" title="Endpoint lain">
        <Endpoint method="GET" path="/me" auth="secret" />
        <p>Profil akun, status, diskon, konfigurasi webhook, dan sisa saldo dalam satu panggilan.</p>
        <Endpoint method="GET" path="/topups" auth="secret" />
        <Endpoint method="GET" path="/topups/{reference}" auth="secret" />
        <Endpoint method="GET" path="/v1" auth="public" />
        <p>Indeks seluruh endpoint LxOTP beserta dokumentasinya.</p>
      </Section>

      <Section id="error" title="Kode error">
        <p>Semua kesalahan berbentuk <code>{`{ "ok": false, "error": "kode", "message": "penjelasan" }`}</code>.</p>
        <Table head={['HTTP', 'error', 'Penyebab']} rows={[
          ['400', <code>invalid_request</code>, 'Body tidak lolos validasi (field wajib, tipe, atau batas nilai).'],
          ['400', <code>invalid_phone</code>, 'Nomor tidak bisa dinormalkan ke format 62… yang valid.'],
          ['400', <code>invalid_qty</code>, 'Jumlah di luar 1–1000 per permintaan.'],
          ['400', <code>amount_too_small</code>, 'Top-up di bawah Rp10.000.'],
          ['400', <code>amount_too_large</code>, 'Top-up di atas Rp20.000.000.'],
          ['401', <code>unauthorized</code>, 'API key tidak ada atau tidak dikenal.'],
          ['402', <code>insufficient_balance</code>, 'Saldo tidak mencukupi untuk order ini.'],
          ['403', <code>account_suspended</code>, 'Akun dinonaktifkan oleh admin.'],
          ['404', <code>order_not_found</code>, 'Reference bukan milik akun ini, atau tidak ada.'],
          ['404', <code>service_not_found</code>, 'Kode layanan tidak ada atau sudah nonaktif.'],
          ['409', <code>order_not_verifiable</code>, 'Order sudah EXPIRED atau FAILED.'],
          ['409', <code>channel_unavailable</code>, 'Channel layanan tersebut belum diaktifkan.'],
          ['409', <code>topup_not_pending</code>, 'Top-up sudah dibayar atau dibatalkan.'],
          ['410', <code>otp_expired</code>, 'Kode melewati masa berlaku 5 menit.'],
          ['429', <code>rate_limited</code>, 'Lebih dari 120 permintaan per menit dari satu IP.'],
          ['502', <code>delivery_failed</code>, 'WhatsApp gagal mengirim; saldo sudah dikembalikan.'],
          ['503', <code>qris_unavailable</code>, 'QRIS sedang tidak tersedia; coba lagi beberapa saat.'],
        ]} />
      </Section>
    </DocsShell>
  );
}
