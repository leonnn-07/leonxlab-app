import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { Code, DocsShell, Endpoint, Section, Table } from '../components/docs';
const BASE = 'https://leonxlab.app/api/rh/v1';
const SECTIONS = [
    ['mulai', 'Mulai cepat'],
    ['konsep', 'Konsep'],
    ['cek-update', 'Cek update (aplikasi)'],
    ['changelog', 'Format catatan perubahan'],
    ['auth', 'Autentikasi'],
    ['versi', 'Buat versi'],
    ['upload', 'Unggah installer'],
    ['github', 'Pakai GitHub Releases'],
    ['publish', 'Publikasikan'],
    ['webhook', 'Webhook'],
    ['contoh', 'Contoh integrasi'],
    ['lainnya', 'Endpoint lain'],
    ['error', 'Kode error'],
];
export function ReleaseHubDocsPage() {
    return (_jsxs(DocsShell, { current: "/docs/releasehub", title: "ReleaseHub", intro: "Update otomatis untuk aplikasi desktop Anda. Unggah satu silent installer per versi beserta catatan perubahan dalam JSON; aplikasi Anda memanggil endpoint publik untuk mengetahui apakah ada versi baru dan apa saja yang berubah. Unduhan dilayani oleh endpoint berlisensi dengan tiket singkat.", actions: _jsxs(_Fragment, { children: [_jsx("a", { href: "/products/releasehub", className: "btn-primary", children: "Berlangganan" }), _jsx("a", { href: "/console/releasehub", className: "btn-outline", children: "Buka konsol" })] }), sections: SECTIONS, children: [_jsxs(Section, { id: "mulai", title: "Mulai cepat", children: [_jsxs("ol", { className: "list-decimal space-y-2 pl-5", children: [_jsxs("li", { children: ["Beli ReleaseHub. Satu pembelian menghasilkan satu ", _jsx("b", { children: "project" }), " dengan ", _jsx("b", { children: "Project ID" }), ", ", _jsx("b", { children: "API key" }), ", dan ", _jsx("b", { children: "webhook secret" }), " (tampil di halaman pesanan)."] }), _jsxs("li", { children: ["Di ", _jsx("a", { href: "/console/releasehub", className: "link", children: "konsol" }), " atau lewat API: buat versi, unggah installer, lalu publikasikan."] }), _jsxs("li", { children: ["Di aplikasi Anda, panggil ", _jsx("code", { children: "GET /projects/{projectId}/latest?current=<versi terpasang>" }), " saat aplikasi dibuka. Jika ", _jsx("code", { children: "updateAvailable" }), " bernilai ", _jsx("code", { children: "true" }), ", unduh ", _jsx("code", { children: "latest.file.url" }), " (endpoint pengganti yang memeriksa lisensi aktif dan memberi tiket R2 singkat), cocokkan SHA-256, lalu jalankan installer dengan ", _jsx("code", { children: "silentArgs" }), "."] })] }), _jsx("p", { children: "Base URL:" }), _jsx(Code, { children: BASE })] }), _jsx(Section, { id: "konsep", title: "Konsep", children: _jsx(Table, { head: ['Istilah', 'Penjelasan'], rows: [
                        ['Project', 'Satu aplikasi Anda. 1 langganan = 1 project. Perpanjangan memperpanjang project yang sama (isi Project ID saat membeli).'],
                        ['Versi', _jsxs(_Fragment, { children: ["Semver: ", _jsx("code", { children: "1.4.0" }), ", ", _jsx("code", { children: "2.0.0-beta.1" }), ". Status ", _jsx("code", { children: "draft" }), " (belum terlihat) atau ", _jsx("code", { children: "published" }), "."] })],
                        ['Channel', _jsxs(_Fragment, { children: ["Jalur rilis, default ", _jsx("code", { children: "stable" }), ". Contoh lain: ", _jsx("code", { children: "beta" }), ". Aplikasi memilih channel lewat query ", _jsx("code", { children: "?channel=" }), "."] })],
                        ['Installer', 'Tepat satu file per versi: .exe, .msi, .msix, .dmg, .pkg, .deb, .rpm, .AppImage atau .zip. File versi yang sudah dipublikasikan tidak bisa diganti; buat versi baru.'],
                        ['Mandatory', _jsxs(_Fragment, { children: ["Tandai versi yang wajib dipasang. Respons cek update memberi ", _jsx("code", { children: "mandatory: true" }), " bila ada satu saja versi wajib yang terlewat."] })],
                    ] }) }), _jsxs(Section, { id: "cek-update", title: "Cek update (dari aplikasi)", children: [_jsx("p", { children: "Publik, tanpa rahasia, aman dipanggil langsung dari aplikasi. Respons di-cache 30 detik." }), _jsx(Endpoint, { method: "GET", path: "/projects/{projectId}/latest?channel=stable&current=1.0.0", auth: "public" }), _jsx(Table, { head: ['Query', 'Keterangan'], rows: [
                            [_jsx("code", { children: "current" }), 'Versi yang sedang terpasang (semver). Opsional, tetapi dibutuhkan untuk updateAvailable dan daftar perubahan.'],
                            [_jsx("code", { children: "channel" }), _jsxs(_Fragment, { children: ["Default ", _jsx("code", { children: "stable" }), "."] })],
                        ] }), _jsx(Code, { title: "200 OK", children: `{
  "ok": true,
  "projectId": "rh_3f9c1a7b2e44",
  "channel": "stable",
  "current": "1.0.0",
  "updateAvailable": true,
  "mandatory": false,
  "latest": {
    "version": "1.2.0",
    "channel": "stable",
    "status": "published",
    "mandatory": false,
    "publishedAt": "2026-10-20T08:15:00.000Z",
    "notes": [
      { "type": "added", "text": "Ekspor laporan ke PDF" },
      { "type": "fixed", "text": "Crash saat mencetak struk" }
    ],
    "file": {
      "name": "KasirPro_Setup_1.2.0.exe",
      "url": "https://leonxlab.app/api/rh/v1/projects/rh_3f9c1a7b2e44/versions/1.2.0/download",
      "size": 48213760,
      "sha256": "9f2c…e81a",
      "silentArgs": "/S"
    }
  },
  "changes": [
    { "version": "1.2.0", "publishedAt": "…", "notes": [ … ] },
    { "version": "1.1.0", "publishedAt": "…", "notes": [ … ] }
  ]
}` }), _jsxs("p", { children: [_jsx("code", { children: "file.url" }), " adalah endpoint unduhan berlisensi, bukan URL file R2. Panggil saat pengguna memulai unduhan; endpoint memvalidasi langganan aktif dan mengalihkan ke tiket sekali pakai 60 detik. Jangan cache URL redirect tersebut."] }), _jsxs("p", { children: [_jsx("code", { children: "changes" }), " berisi semua versi yang lebih baru dari ", _jsx("code", { children: "current" }), ", terbaru lebih dulu, sehingga aplikasi bisa menampilkan gabungan catatan perubahan."] })] }), _jsxs(Section, { id: "changelog", title: "Format catatan perubahan (JSON)", children: [_jsxs("p", { children: ["Setiap versi menyimpan array ", _jsx("code", { children: "notes" }), ". Setiap item punya ", _jsx("code", { children: "type" }), " dan ", _jsx("code", { children: "text" }), " (maks. 100 item, 500 karakter per item)."] }), _jsx(Code, { children: `[
  { "type": "added",    "text": "Fitur baru" },
  { "type": "changed",  "text": "Perubahan perilaku" },
  { "type": "fixed",    "text": "Perbaikan bug" },
  { "type": "removed",  "text": "Fitur yang dihapus" },
  { "type": "security", "text": "Perbaikan keamanan" }
]` })] }), _jsxs(Section, { id: "auth", title: "Autentikasi (pengelolaan)", children: [_jsx("p", { children: "Endpoint pengelolaan (membuat versi, mengunggah, mempublikasikan) memakai API key project. Simpan di server, CI, atau mesin build, jangan di aplikasi yang Anda distribusikan." }), _jsx(Code, { children: `Authorization: Bearer rhk_live_xxxxxxxxxxxxxxxx` }), _jsx(Endpoint, { method: "GET", path: "/project", auth: "secret" }), _jsxs("p", { children: ["Mengembalikan info project, semua versi (termasuk draft), dan 20 pengiriman webhook terakhir. Jika langganan berakhir, endpoint mengembalikan ", _jsx("code", { children: "402 subscription_expired" }), " dan cek update publik ikut berhenti."] })] }), _jsxs(Section, { id: "versi", title: "Buat versi", children: [_jsx(Endpoint, { method: "POST", path: "/project/versions", auth: "secret" }), _jsx(Code, { children: `curl -X POST ${BASE}/project/versions \\
  -H "Authorization: Bearer $RH_API_KEY" -H "Content-Type: application/json" \\
  -d '{
    "version": "1.2.0",
    "channel": "stable",
    "mandatory": false,
    "silentArgs": "/S",
    "notes": [
      { "type": "added", "text": "Ekspor laporan ke PDF" },
      { "type": "fixed", "text": "Crash saat mencetak struk" }
    ]
  }'` }), _jsxs("p", { children: [_jsx("code", { children: "silentArgs" }), " adalah argumen yang harus dipakai aplikasi saat menjalankan installer tanpa interaksi, misalnya ", _jsx("code", { children: "/S" }), " (NSIS), ", _jsx("code", { children: "/VERYSILENT" }), " (Inno Setup) atau ", _jsx("code", { children: "/quiet" }), " (MSI via msiexec)."] }), _jsx(Endpoint, { method: "PATCH", path: "/project/versions/{version}", auth: "secret" }), _jsxs("p", { children: ["Ubah ", _jsx("code", { children: "notes" }), ", ", _jsx("code", { children: "mandatory" }), ", ", _jsx("code", { children: "silentArgs" }), " atau ", _jsx("code", { children: "channel" }), "."] })] }), _jsxs(Section, { id: "upload", title: "Unggah installer", children: [_jsx("p", { children: "File besar dikirim langsung ke storage memakai URL unggah sekali pakai, jadi tidak melewati server API." }), _jsx(Endpoint, { method: "POST", path: "/project/versions/{version}/upload-url", auth: "secret" }), _jsx(Code, { children: `curl -X POST ${BASE}/project/versions/1.2.0/upload-url \\
  -H "Authorization: Bearer $RH_API_KEY" -H "Content-Type: application/json" \\
  -d '{ "fileName": "KasirPro Setup 1.2.0.exe" }'

# → { "ok": true, "fileName": "KasirPro_Setup_1.2.0.exe",
#     "upload": { "method": "PUT", "url": "https://…r2.cloudflarestorage.com/…?X-Amz-Signature=…" } }

curl -X PUT "<upload.url>" -H "Content-Type: application/octet-stream" \\
  --data-binary @"dist/KasirPro Setup 1.2.0.exe"

curl -X POST ${BASE}/project/versions/1.2.0/complete \\
  -H "Authorization: Bearer $RH_API_KEY" -H "Content-Type: application/json" \\
  -d "{ \\"sha256\\": \\"$(sha256sum 'dist/KasirPro Setup 1.2.0.exe' | cut -d' ' -f1)\\" }"` }), _jsxs("p", { children: [_jsx("code", { children: "/complete" }), " memeriksa bahwa file sudah tersimpan, mencatat ukurannya, dan menyimpan SHA-256 yang Anda kirim. Mengunggah ulang ke versi draft akan mengganti file sebelumnya, karena satu versi hanya memiliki satu installer."] }), _jsx("p", { className: "text-[13px] text-[color:var(--ink-2)]", children: "Batas ukuran file ReleaseHub saat ini 4 GB. Upload langsung melalui API dibatasi 95 MB; file lebih besar memakai URL unggah bertanda tangan ke bucket privat." })] }), _jsxs(Section, { id: "github", title: "Impor GitHub Releases ke R2", children: [_jsx("p", { children: "Gunakan GitHub Release sebagai sumber impor saja. ReleaseHub menyalin asset ke bucket R2 privat saat Anda menyimpan URL; aplikasi pengguna hanya menerima endpoint unduh berlisensi, bukan URL GitHub." }), _jsx(Endpoint, { method: "POST", path: "/project/versions/{version}/file-url", auth: "secret" }), _jsx(Code, { children: `curl -X POST ${BASE}/project/versions/1.2.0/file-url \\
  -H "Authorization: Bearer $RH_API_KEY" -H "Content-Type: application/json" \\
  -d '{ "url": "https://github.com/akun/kasir-pro/releases/download/v1.2.0/KasirPro-Setup-1.2.0.exe" }'` }), _jsxs("ul", { className: "list-disc space-y-1.5 pl-5", children: [_jsxs("li", { children: ["Gunakan link aset release (", _jsx("code", { children: "/releases/download/<tag>/<file>" }), "), bukan halaman release."] }), _jsxs("li", { children: ["Backend membaca metadata dan menyalin asset ke R2 privat. Untuk repo private, set ", _jsx("code", { children: "GITHUB_TOKEN" }), " read-only di server."] }), _jsxs("li", { children: ["Ukuran dan SHA-256 diambil dari GitHub API secara otomatis. Jika Anda mengirim ", _jsx("code", { children: "sha256" }), ", nilainya harus cocok."] }), _jsx("li", { children: "Release tidak boleh berstatus draft, dan jangan hapus atau ganti asetnya setelah versi dipublikasikan, karena checksum akan berbeda." }), _jsx("li", { children: "URL eksternal selain aset GitHub tidak diterima pada endpoint impor ini; unggah file langsung ke R2." })] }), _jsxs("p", { children: ["Di respons cek update, ", _jsx("code", { children: "latest.file.url" }), " menunjuk endpoint unduh berlisensi; tiap unduhan mendapat tiket Worker 60 detik yang terikat IP dan hanya bisa dipakai sekali."] })] }), _jsxs(Section, { id: "publish", title: "Publikasikan", children: [_jsx(Endpoint, { method: "POST", path: "/project/versions/{version}/publish", auth: "secret" }), _jsxs("p", { children: ["Versi langsung terlihat di endpoint cek update dan webhook ", _jsx("code", { children: "version.published" }), " dikirim. Batalkan dengan ", _jsx("code", { children: "/unpublish" }), " (kembali ke draft)."] })] }), _jsxs(Section, { id: "webhook", title: "Webhook", children: [_jsxs("p", { children: ["Atur URL webhook di konsol atau ", _jsx("code", { children: "PATCH /project" }), " dengan ", _jsx("code", { children: '{ "webhookUrl": "https://…" }' }), ". Harus https dengan nama domain publik. Setiap kali versi dipublikasikan kami mengirim:"] }), _jsx(Code, { title: "POST ke webhookUrl", children: `X-ReleaseHub-Event: version.published
X-ReleaseHub-Timestamp: 1760948100
X-ReleaseHub-Signature: sha256=<hex HMAC-SHA256(webhookSecret, timestamp + "." + body)>

{
  "event": "version.published",
  "projectId": "rh_3f9c1a7b2e44",
  "version": { "version": "1.2.0", "notes": [ … ], "file": { … }, … },
  "sentAt": "2026-10-20T08:15:00.000Z"
}` }), _jsx("p", { children: "Verifikasi tanda tangan sebelum mempercayai isinya, dan tolak timestamp yang lebih tua dari 5 menit:" }), _jsx(Code, { title: "Node.js", children: `import crypto from 'node:crypto';

function verifyReleaseHub(req, rawBody, secret) {
  const ts = req.headers['x-releasehub-timestamp'];
  const sig = req.headers['x-releasehub-signature'] || '';
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;
  const expected = 'sha256=' + crypto.createHmac('sha256', secret).update(ts + '.' + rawBody).digest('hex');
  return sig.length === expected.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
}` }), _jsx(Endpoint, { method: "POST", path: "/project/webhook/test", auth: "secret" }), _jsxs("p", { children: ["Mengirim event ", _jsx("code", { children: "webhook.test" }), " ke URL Anda dan mengembalikan status HTTP yang diterima."] })] }), _jsxs(Section, { id: "contoh", title: "Contoh integrasi", children: [_jsx(Code, { title: "Electron / Node.js \u2014 cek, unduh, verifikasi, pasang", children: `import { app } from 'electron';
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';

const PROJECT_ID = 'rh_3f9c1a7b2e44';

export async function checkForUpdate() {
  const url = \`${BASE}/projects/\${PROJECT_ID}/latest?current=\${app.getVersion()}\`;
  const res = await fetch(url);
  if (!res.ok) return null;
  const info = await res.json();
  return info.updateAvailable ? info : null;
}

export async function installUpdate(info) {
  const file = info.latest.file;
  const data = Buffer.from(await (await fetch(file.url)).arrayBuffer());
  if (createHash('sha256').update(data).digest('hex') !== file.sha256) throw new Error('Checksum tidak cocok');
  const target = path.join(app.getPath('temp'), file.name);
  await writeFile(target, data);
  spawn(target, file.silentArgs.split(' ').filter(Boolean), { detached: true, stdio: 'ignore' }).unref();
  app.quit();
}` }), _jsx(Code, { title: "C# (.NET) \u2014 cek update", children: `using var http = new HttpClient();
var json = await http.GetStringAsync(
  $"${BASE}/projects/rh_3f9c1a7b2e44/latest?current={Application.ProductVersion}");
using var doc = JsonDocument.Parse(json);
if (doc.RootElement.GetProperty("updateAvailable").GetBoolean())
{
    var file = doc.RootElement.GetProperty("latest").GetProperty("file");
    var url = file.GetProperty("url").GetString();
    var args = file.GetProperty("silentArgs").GetString();
    // unduh ke %TEMP%, cocokkan sha256, lalu Process.Start(path, args)
}` })] }), _jsxs(Section, { id: "lainnya", title: "Endpoint lain", children: [_jsx(Endpoint, { method: "GET", path: "/projects/{projectId}/versions?channel=stable&limit=20", auth: "public" }), _jsx(Endpoint, { method: "GET", path: "/projects/{projectId}/versions/{version}", auth: "public" }), _jsx(Endpoint, { method: "PATCH", path: "/project", auth: "secret" }), _jsx(Endpoint, { method: "POST", path: "/project/rotate", auth: "secret" }), _jsxs("p", { children: [_jsx("code", { children: '{ "what": "apiKey" }' }), " atau ", _jsx("code", { children: '{ "what": "webhookSecret" }' }), ". Nilai lama langsung tidak berlaku."] }), _jsx(Endpoint, { method: "POST", path: "/project/versions/{version}/unpublish", auth: "secret" }), _jsx(Endpoint, { method: "DELETE", path: "/project/versions/{version}", auth: "secret" }), _jsx(Endpoint, { method: "PUT", path: "/project/versions/{version}/file?fileName=\u2026", auth: "secret" }), _jsx("p", { children: "Unggah langsung lewat API (body = isi file, maks. 95 MB). Dipakai konsol bila storage tidak menyediakan URL unggah." }), _jsxs("p", { children: ["Daftar endpoint dalam JSON: ", _jsx("a", { href: "/api/rh/v1", className: "link", children: "GET /api/rh/v1" }), "."] })] }), _jsxs(Section, { id: "error", title: "Kode error", children: [_jsxs("p", { children: ["Semua error berbentuk ", _jsx("code", { children: '{ "ok": false, "error": "<kode>", "message": "<penjelasan>" }' }), "."] }), _jsx(Table, { head: ['HTTP', 'error', 'Arti'], rows: [
                            ['400', _jsx("code", { children: "invalid_request / invalid_file" }), 'Body atau parameter salah, versi bukan semver, atau jenis file bukan installer'],
                            ['401', _jsx("code", { children: "unauthorized" }), 'API key tidak ada atau salah'],
                            ['402', _jsx("code", { children: "subscription_expired" }), 'Langganan project berakhir'],
                            ['404', _jsx("code", { children: "project_not_found / version_not_found / not_found" }), 'Project, versi, atau endpoint tidak ada (periksa method GET/POST)'],
                            ['409', _jsx("code", { children: "version_exists / already_published / no_file / file_missing" }), 'Konflik status versi atau file'],
                            ['413', _jsx("code", { children: "too_large" }), 'File melebihi batas'],
                            ['429', _jsx("code", { children: "rate_limited" }), '240/menit untuk endpoint publik, 120/menit untuk pengelolaan'],
                        ] })] })] }));
}
