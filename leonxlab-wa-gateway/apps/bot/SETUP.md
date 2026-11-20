# LeonXLab WhatsApp Bot — Setup Guide

## 1. Install Dependencies
```bash
cd apps/bot
npm install
```

## 2. Konfigurasi .env
Edit file `.env`:
```
OWNER_NUMBER=628xxxx   # nomor WA owner (format 628...)
PORT=4001
API_BASE=http://localhost:3001
```

## 3. Setup QRIS (PENTING)
Letakkan file QRIS kamu di: `apps/bot/qris.jpg`

Bot akan otomatis mengirim gambar QRIS ini ke pembeli setelah order dibuat.

Jika tidak ada file qris.jpg, bot akan tetap jalan tapi tanpa gambar QRIS.

## 4. Jalankan Bot
```bash
npm start
# atau dev mode:
npm run dev
```

Scan QR Code yang muncul di terminal menggunakan WhatsApp.

## 5. Perintah Owner (via WA)
- `.approve [orderId]` — Approve pembayaran & kirim license ke buyer
- `.orders` — Lihat daftar order terbaru

## 6. Alur Transaksi
1. User buka web → klik Buy → isi form (judul, penyelenggara, tanggal)
2. User diarahkan ke WA bot dengan pesan `.order ...`
3. Bot membalas dengan ringkasan order + gambar QRIS
4. User bayar → kirim screenshot bukti ke bot
5. Bot forward bukti + info order ke OWNER
6. Owner ketik `.approve [orderId]`
7. Bot generate license & kirim detail lengkap ke buyer ✅

## 7. Heroku: sesi WhatsApp di Supabase

Baileys menyimpan credentials, Signal keys, tiket, dan pesan retry di tabel Supabase
`public.whatsapp_sessions`. Jalankan SQL dari
`supabase/migrations/20261116110500_whatsapp_sessions.sql` di Supabase SQL Editor sebelum
deploy. Saat tabel baru masih kosong, sesi lama di tabel `wa_auth` akan disalin otomatis
jika tabel tersebut masih tersedia.

Install dependency workspace dari root repository:

```bash
npm install
```

Set Heroku Config Vars berikut (jangan menaruh service-role key di frontend atau Git):

- `SUPABASE_URL` — Project URL Supabase.
- `SUPABASE_SERVICE_ROLE_KEY` — service-role key Supabase; hanya untuk backend.
- `OWNER_NUMBER` — nomor WhatsApp owner, format internasional seperti `62812...`.
- `API_KEY` — secret acak kuat untuk endpoint ping owner.
- `INTERNAL_API_SECRET` — secret internal yang sama untuk proses API dan bot.
- `BOT_API_BASE` — URL internal bot, biasanya sudah diatur `server.js`.
- `WA_SESSION_NAME` — opsional, nama namespace sesi; default `owner`.
- `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` — akses backend ke bucket Cloudflare R2.
- `R2_PUBLIC_URL` — domain publik R2 yang dipakai untuk URL media WhatsApp.
- `R2_ENDPOINT` — opsional, endpoint S3-compatible khusus.

Di production, bot akan gagal start jika kredensial Supabase tidak disetel; ia tidak akan
diam-diam kembali ke filesystem ephemeral Heroku. Sesi yang sebelumnya hanya ada di file
lokal mungkin perlu dipasangkan ulang dengan QR.

Jika halaman setup tetap menunggu QR, tombol **Buat QR baru** akan menghapus sesi tersimpan
dan memulai pairing ulang. Perangkat WhatsApp perlu ditautkan kembali setelah tindakan ini.

Endpoint ping dapat dipanggil tiap 5–6 hari menggunakan header (disarankan):

```bash
curl -H "x-api-key: $API_KEY" https://leonxlab.app/api/ping-owner
```

Query string `?api_key=...` juga didukung jika scheduler tidak dapat mengatur header.

## Menu pelanggan dan upload media

Pelanggan dapat mengirim `menu` di chat pribadi untuk melihat pesanan, lisensi/akses,
unduhan yang dimiliki, serta ringkasan akun ReleaseHub, License Manager, LxPay, dan LxOTP.
Perintah singkatnya: `pesanan`, `lisensi`, `unduh [slug] [password]`, dan
`konsol [releasehub|license-manager|lxpay|lxotp]`. Link unduhan berlaku singkat dan sekali pakai.

Media masuk disimpan di Cloudflare R2 pada `wa-media/YYYY-MM/`. Gambar diubah ke JPEG
maksimal 1080 px (quality 75), voice note menjadi OGG, dan video di atas 15 MiB dilewati.
Bucket publik harus dilayani oleh custom domain yang diatur pada `R2_PUBLIC_URL`.
