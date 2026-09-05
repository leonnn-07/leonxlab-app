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
