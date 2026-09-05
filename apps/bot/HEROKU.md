# Deploy ke Heroku

## Prasyarat
- Heroku CLI sudah terinstall
- Sudah login: `heroku login`

---

## 1. Buat App & Set Buildpack

```bash
heroku create nama-app-kamu

# Buildpack Puppeteer HARUS dipasang SEBELUM Node.js
heroku buildpacks:add https://github.com/jontewks/puppeteer-heroku-buildpack
heroku buildpacks:add heroku/nodejs
```

Cek urutan buildpack (Puppeteer harus index 1):
```bash
heroku buildpacks
```

---

## 2. Set Config Vars

```bash
heroku config:set OWNER_NUMBER=628xxxxxxxxxx
heroku config:set API_BASE=https://your-api.herokuapp.com
heroku config:set QRIS_STRING=00020101...  # string QRIS kamu
```

> **Jangan set `WA_SESSION` dulu** — diisi setelah scan QR (langkah 4).

---

## 3. Deploy

```bash
git init  # kalau belum
git add .
git commit -m "initial deploy"
heroku git:remote -a nama-app-kamu
git push heroku main
```

---

## 4. Scan QR & Simpan Session

Buka log untuk scan QR:
```bash
heroku logs --tail
```

QR code akan muncul di log — scan pakai WhatsApp.

Setelah muncul `✅ WhatsApp Bot terhubung dan siap!`, **segera export session**:

```bash
# Buka URL ini di browser:
https://nama-app-kamu.herokuapp.com/bot/export-session

# Copy nilai WA_SESSION dari response JSON, lalu:
heroku config:set WA_SESSION='{"key1":"...","key2":"..."}'
```

> Ini penting! Tanpa ini, session hilang setiap kali Heroku restart dyno dan harus scan QR ulang.

---

## 5. Cegah Dyno Sleep (Opsional, Free Tier)

Free dyno Heroku tidur setelah 30 menit tidak ada request.
Pakai [UptimeRobot](https://uptimerobot.com) untuk ping `/bot/status` setiap 25 menit.

---

## Catatan Penting

| Hal | Lokal | Heroku |
|-----|-------|--------|
| Session WA | Tersimpan di disk (`/.wwebjs_auth`) | Tersimpan di env var `WA_SESSION` |
| Database | `bot.db` di project folder | `/tmp/bot.db` (reset tiap restart) |
| Port | 4001 (dari `.env`) | Otomatis dari Heroku |
| Chromium | Diinstall manual | Otomatis via buildpack |

**Database `/tmp` akan reset** kalau dyno restart — pending orders yang belum di-approve bisa hilang. Kalau butuh persistent, upgrade ke PostgreSQL: `heroku addons:create heroku-postgresql:mini`.
