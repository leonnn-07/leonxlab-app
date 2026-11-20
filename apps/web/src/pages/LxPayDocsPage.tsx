import { Code, DocsShell, Endpoint, Section, Table } from '../components/docs';

const BASE = '/api/lxpay/v1';

const SECTIONS = [
  ['mulai', 'Mulai cepat'],
  ['konsep', 'Konsep pembayaran'],
  ['auth', 'Autentikasi'],
  ['merchant', 'Info merchant'],
  ['buat', 'Buat transaksi'],
  ['cek', 'Cek status transaksi'],
  ['daftar', 'Daftar transaksi'],
  ['tarik', 'Penarikan dana'],
  ['webhook', 'Webhook'],
  ['portal', 'Portal merchant'],
  ['batas', 'Batas & aturan'],
  ['error', 'Kode error'],
  ['contoh', 'Contoh integrasi'],
] as const;

/** Halaman referensi API publik LxPay — payment gateway milik LeonXLab. */
export function LxPayDocsPage() {
  return (
    <DocsShell
      current="/docs/lxpay"
      title="LxPay"
      intro="Terima pembayaran QRIS untuk aplikasi atau toko Anda lewat gateway milik LeonXLab. Daftar sebagai merchant, dapatkan API key, buat transaksi lewat API, dan tarik saldonya ke rekening bank. Setiap transaksi diberi kode unik sehingga satu akun QRIS bisa melayani banyak merchant tanpa salah match."
      actions={<>
        <a href="/lxpay" className="btn-primary">Buka dashboard merchant</a>
        <a href="/docs/otp" className="btn-outline">LxOTP</a>
      </>}
      sections={SECTIONS}
    >
      <Section id="mulai" title="Mulai cepat">
        <ol className="list-decimal space-y-2 pl-5">
          <li>Daftar di <a href="/lxpay" className="link">dashboard LxPay</a> dengan nomor WhatsApp Anda. API key (<code>xpk_live_…</code>) ditampilkan sekali saat pendaftaran — simpan langsung.</li>
          <li>Buat transaksi PENDING lewat <code>POST /transactions</code> dari server Anda. Respons berisi <code>amountWithCode</code> dan payload QRIS siap render.</li>
          <li>Tampilkan QRIS ke pelanggan dan minta mereka membayar tepat sebesar <code>amountWithCode</code>.</li>
          <li>Terima webhook <code>transaction.paid</code>, atau poll <code>GET /transactions/:reference</code> sampai status <code>PAID</code>.</li>
          <li>Saldo merchant bertambah otomatis. Ajukan penarikan lewat <code>POST /withdrawals</code>.</li>
        </ol>
        <p>Base URL:</p>
        <Code>{BASE}</Code>
        <p className="text-[13px] text-[color:var(--ink-2)]">Semua nominal dalam rupiah bulat (integer). Semua waktu dalam ISO-8601 UTC.</p>
      </Section>

      <Section id="konsep" title="Konsep pembayaran">
        <Table head={['Istilah', 'Artinya']} rows={[
          [<code>amount</code>, <>Nominal asli yang Anda tagih ke pelanggan.</>],
          [<code>feePercent</code>, <>Pajak platform 1% (bisa 0–10%, diatur di pengaturan merchant).</>],
          [<code>feeMode</code>, <><code>customer</code>: pajak ditambahkan ke nominal pelanggan. <code>platform</code>: pajak dipotong dari saldo Anda.</>],
          [<code>uniqueCode</code>, <>Kode unik 3–4 digit yang ditambahkan ke nominal pembayaran sehingga setiap transaksi PENDING punya nominal berbeda. Ini yang membuat satu rekening QRIS bisa di-match otomatis.</>],
          [<code>amountWithCode</code>, <>Nominal yang harus dibayar pelanggan = <code>amount</code> (+ pajak bila feeMode <code>customer</code>) + <code>uniqueCode</code>.</>],
          [<code>netAmount</code>, <>Yang masuk ke saldo Anda = <code>amountWithCode</code> − pajak.</>],
        ]} />
        <p>
          Transaksi PENDING kedaluwarsa dalam 60 menit (bisa diatur sampai 24 jam). Setelah dibayar, saldo merchant
          langsung bertambah dan webhook dikirim.
        </p>
      </Section>

      <Section id="auth" title="Autentikasi">
        <p>Setiap permintaan ke <code>/v1</code> memakai API key pada header <code>Authorization</code>:</p>
        <Code>{`Authorization: Bearer xpk_live_xxxxxxxxxxxxxxxxxxxx`}</Code>
        <Table head={['Key', 'Dipakai untuk']} rows={[
          [<code>xpk_live_…</code>, 'Seluruh endpoint merchant di /v1. Jangan pernah ditaruh di kode klien (browser/aplikasi mobile); panggil dari server Anda.'],
          [<code>webhookSecret</code>, 'Menandatangani payload webhook yang kami kirim ke Anda (header X-Lxpay-Signature).'],
        ]} />
        <p>
          Jika key bocor, minta pemutar ulang lewat dashboard merchant atau dari admin LeonXLab
          (<code>POST /api/lxpay/admin/merchants/:merchantId/register-api-key</code>). Key lama langsung tidak berlaku.
        </p>
      </Section>

      <Section id="merchant" title="Info merchant">
        <Endpoint method="GET" path="/me" auth="secret" />
        <Code title="200 OK">{`{
  "ok": true,
  "merchant": {
    "merchantId": "xp_m3k9x2a1f4c8",
    "name": "Toko Contoh",
    "status": "active",
    "feeMode": "customer",
    "feePercent": 1,
    "balance": 250000,
    "withdrawFee": 1000,
    "uniqueCodeEnabled": true,
    "provider": "qrisstatik",
    "qrisConfigured": true,
    "ownQris": false,
    "apiWebhookUrl": "https://tokosaya.com/webhook/lxpay",
    "apiWebhookSecretConfigured": true
  },
  "limits": { "min": 500, "max": 10000000, "withdrawMin": 10000, "withdrawFee": 1000 }
}`}</Code>
        <p>Limits global juga tersedia tanpa autentikasi:</p>
        <Endpoint method="GET" path="/limits" auth="public" />
      </Section>

      <Section id="buat" title="Buat transaksi">
        <Endpoint method="POST" path="/transactions" auth="secret" />
        <Code title="Request">{`{
  "amount": 250000,
  "reference": "INV-2026-0042",
  "feeBearer": "customer",
  "expiresInMinutes": 60,
  "metadata": { "orderId": "INV-2026-0042", "customerPhone": "62812…" }
}`}</Code>
        <Table head={['Field', 'Keterangan']} rows={[
          [<code>amount</code>, <>Nominal tagihan, <b>Rp500 – Rp10.000.000</b>, bulat tanpa desimal.</>],
          [<code>reference</code>, <>Referensi bebas Anda, maks. 64 karakter, unik per merchant. Kirim <code>reference</code> yang sama lagi saat transaksi lama masih PENDING → respons idempoten 200 dengan transaksi yang sama, tidak dibuat dua kali.</>],
          [<code>feeBearer</code>, <>Bisa <code>customer</code> atau <code>platform</code>. Default mengikuti pengaturan merchant.</>],
          [<code>expiresInMinutes</code>, <>Umur transaksi PENDING, 5 – 1440 menit. Default 60.</>],
          [<code>metadata</code>, <>Objek bebas yang dikembalikan apa adanya. Tautkan <code>orderId</code> sistem Anda di sini.</>],
        ]} />
        <Code title="201 Created">{`{
  "ok": true,
  "idempotent": false,
  "transaction": {
    "reference": "lxq_m3k9x2a1f4c8",
    "status": "PENDING",
    "amount": 250000,
    "uniqueCode": 417,
    "amountWithCode": 252917,
    "feeAmount": 2529,
    "netAmount": 250388,
    "channel": "qris",
    "expiresAt": "2026-10-20T09:15:00.000Z",
    "qrisPayload": "00020101021226…"
  },
  "pay": { "amountWithCode": 252917, "qrisPayload": "00020101021226…" }
}`}</Code>
        <p>
          Render <code>pay.qrisPayload</code> sebagai QR image (mis. dengan pustaka qrcode) dan tampilkan
          <code> pay.amountWithCode</code> besar-besar dengan instruksi "bayar tepat sampai 3 digit terakhir".
          Kode uniknya adalah <code>transaction.uniqueCode</code>.
        </p>
      </Section>

      <Section id="cek" title="Cek status transaksi">
        <Endpoint method="GET" path="/transactions/{reference}" auth="secret" />
        <Code title="200 OK">{`{
  "ok": true,
  "transaction": {
    "reference": "lxq_m3k9x2a1f4c8",
    "status": "PAID",
    "amount": 250000,
    "amountWithCode": 252917,
    "payerPaid": 252917,
    "paidAt": "2026-10-20T08:41:22.900Z"
  }
}`}</Code>
        <Table head={['Status', 'Artinya']} rows={[
          [<code>PENDING</code>, 'Belum dibayar; payload QRIS masih berlaku.'],
          [<code>PAID</code>, 'Sudah dibayar dan saldo merchant sudah dikredit.'],
          [<code>EXPIRED</code>, 'Waktu pembayaran habis tanpa pembayaran cocok.'],
        ]} />
      </Section>

      <Section id="daftar" title="Daftar transaksi">
        <Endpoint method="GET" path="/transactions?limit=50&offset=0" auth="secret" />
        <p>
          Mengembalikan maksimal 200 transaksi terbaru merchant, terbaru dulu. Gunakan <code>limit</code> dan
          <code> offset</code> untuk halaman berikutnya.
        </p>
      </Section>

      <Section id="tarik" title="Penarikan dana">
        <p>
          Saldo bisa ditarik minimal <b>Rp10.000</b> dengan biaya flat <b>Rp1.000</b> per penarikan.
          Saldo dipotong saat pengajuan; transfer dilakukan admin LxPay.
        </p>
        <Endpoint method="POST" path="/withdrawals" auth="secret" />
        <Code title="Request">{`{
  "amount": 100000,
  "bankCode": "BCA",
  "accountIdentifier": "1234567890",
  "accountName": "PT Contoh Indonesia"
}`}</Code>
        <Code title="201 Created">{`{
  "ok": true,
  "withdrawal": {
    "reference": "xpw_m3k9x2a1f4c8",
    "status": "PENDING",
    "amount": 100000,
    "feeAmount": 1000,
    "netAmount": 99000,
    "bankCode": "BCA",
    "accountIdentifier": "1234567890"
  }
}`}</Code>
        <Endpoint method="GET" path="/withdrawals?limit=50" auth="secret" />
        <Table head={['Status', 'Artinya']} rows={[
          [<code>PENDING</code>, 'Menunggu transfer dari admin LxPay.'],
          [<code>COMPLETED</code>, 'Sudah ditransfer ke rekening.'],
          [<code>CANCELLED</code>, 'Dibatalkan; saldo dikembalikan penuh.'],
        ]} />
      </Section>

      <Section id="webhook" title="Webhook">
        <p>
          Isi <b>Webhook URL</b> di pengaturan dashboard merchant. Setiap kali transaksi lunas, LxPay mengirim
          POST JSON dengan header tanda tangan:
        </p>
        <Code>{`X-Lxpay-Signature: sha256(webhookSecret + "." + body)`}</Code>
        <Code title="Body">{`{
  "event": "transaction.paid",
  "reference": "lxq_m3k9x2a1f4c8",
  "amount": 250000,
  "amountWithCode": 252917,
  "payerPaid": 252917,
  "paidAt": "2026-10-20T08:41:22.900Z"
}`}</Code>
        <p>
          Verifikasi tanda tangan di server Anda dengan menghitung <code>sha256(webhookSecret + "." + rawBody)</code>
          dan membandingkannya dengan header — pakai perbandingan konstan-waktu. Kirim ulang webhook gagal
          dilakukan 3 kali dengan jeda; setelah itu Anda bisa poll status lewat <code>GET /transactions/:reference</code>.
        </p>
      </Section>

      <Section id="portal" title="Portal merchant">
        <p>
          Endpoint <code>/api/lxpay/portal/…</code> dipakai dashboard merchant di <a href="/lxpay" className="link">/lxpay</a>
          dan diautentikasi dengan sesi login situs (cookie), bukan API key. Tersedia: pendaftaran merchant
          (<code>POST /portal/register</code>), daftar transaksi & penarikan (<code>GET /portal/transactions</code>),
          pengaturan toko (<code>POST /portal/settings</code>), dan pengajuan pembatalan penarikan.
        </p>
      </Section>

      <Section id="batas" title="Batas & aturan">
        <Table head={['Aturan', 'Nilai']} rows={[
          ['Nominal transaksi', 'Rp500 – Rp10.000.000'],
          ['Umur transaksi PENDING', '5 – 1440 menit (default 60)'],
          ['Penarikan', 'Minimal Rp10.000, biaya Rp1.000 per penarikan'],
          ['Rate limit API', '240 permintaan per menit per API key'],
          ['Kode unik', '3 digit, menjadi 4 saat saldo platform > Rp90.000 (ruang kode lebih luas)'],
        ]} />
      </Section>

      <Section id="error" title="Kode error">
        <Table head={['HTTP', 'error', 'Artinya']} rows={[
          ['401', <code>unauthorized</code>, 'API key tidak ada atau tidak valid.'],
          ['400', <code>invalid_request</code>, 'Payload tidak lolos validasi; message menjelaskan field-nya.'],
          ['400', <code>invalid_amount</code>, 'Nominal di luar Rp500 – Rp10.000.000.'],
          ['409', <code>reference_taken</code>, 'Reference sudah dipakai transaksi yang sudah selesai.'],
          ['403', <code>merchant_suspended</code>, 'Merchant sedang dinonaktifkan.'],
          ['503', <code>qris_unavailable</code>, 'QRIS belum tersedia; hubungi admin atau isi QRIS milik sendiri di pengaturan.'],
          ['429', <code>rate_limited</code>, 'Melewati batas 240 permintaan/menit.'],
        ]} />
      </Section>

      <Section id="contoh" title="Contoh integrasi">
        <Code title="Node.js — buat transaksi dan render QRIS">{`import QRCode from 'qrcode';

const res = await fetch('https://leonxlab.app/api/lxpay/v1/transactions', {
  method: 'POST',
  headers: {
    'Authorization': 'Bearer ' + process.env.LXPAY_API_KEY,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({ amount: 250000, reference: 'INV-0042' }),
});
const { transaction, pay } = await res.json();

// QR siap ditampilkan ke pelanggan
const qrDataUrl = await QRCode.toDataURL(pay.qrisPayload);
console.log('Bayar tepat Rp' + pay.amountWithCode.toLocaleString('id-ID'));`}</Code>
        <Code title="Node.js — verifikasi webhook">{`import { createHash, timingSafeEqual } from 'node:crypto';

app.post('/webhook/lxpay', express.raw({ type: '*/*' }), (req, res) => {
  const expected = createHash('sha256')
    .update(process.env.LXPAY_WEBHOOK_SECRET + '.' + req.body.toString())
    .digest('hex');
  const received = String(req.header('X-Lxpay-Signature') || '');
  const ok = received.length === expected.length
    && timingSafeEqual(Buffer.from(received), Buffer.from(expected));
  if (!ok) return res.status(401).end();

  const event = JSON.parse(req.body);
  if (event.event === 'transaction.paid') {
    // tandai order event.reference sebagai lunas di sistem Anda
  }
  res.json({ ok: true });
});`}</Code>
        <Code title="curl">{`curl -X POST https://leonxlab.app/api/lxpay/v1/transactions \\
  -H "Authorization: Bearer xpk_live_xxx" \\
  -H "Content-Type: application/json" \\
  -d '{"amount": 250000, "reference": "INV-0042"}'`}</Code>
      </Section>
    </DocsShell>
  );
}
