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
] as const;

export function ReleaseHubDocsPage() {
  return (
    <DocsShell
      current="/docs/releasehub"
      title="ReleaseHub"
      intro="Update otomatis untuk aplikasi desktop Anda. Unggah satu silent installer per versi beserta catatan perubahan dalam JSON; aplikasi Anda memanggil endpoint publik untuk mengetahui apakah ada versi baru dan apa saja yang berubah. Unduhan dilayani oleh endpoint berlisensi dengan tiket singkat."
      actions={<><a href="/products/releasehub" className="btn-primary">Berlangganan</a><a href="/console/releasehub" className="btn-outline">Buka konsol</a></>}
      sections={SECTIONS}
    >
      <Section id="mulai" title="Mulai cepat">
        <ol className="list-decimal space-y-2 pl-5">
          <li>Beli ReleaseHub. Satu pembelian menghasilkan satu <b>project</b> dengan <b>Project ID</b>, <b>API key</b>, dan <b>webhook secret</b> (tampil di halaman pesanan).</li>
          <li>Di <a href="/console/releasehub" className="link">konsol</a> atau lewat API: buat versi, unggah installer, lalu publikasikan.</li>
          <li>Di aplikasi Anda, panggil <code>GET /projects/&#123;projectId&#125;/latest?current=&lt;versi terpasang&gt;</code> saat aplikasi dibuka. Jika <code>updateAvailable</code> bernilai <code>true</code>, unduh <code>latest.file.url</code> (endpoint pengganti yang memeriksa lisensi aktif dan memberi tiket R2 singkat), cocokkan SHA-256, lalu jalankan installer dengan <code>silentArgs</code>.</li>
        </ol>
        <p>Base URL:</p>
        <Code>{BASE}</Code>
      </Section>

      <Section id="konsep" title="Konsep">
        <Table head={['Istilah', 'Penjelasan']} rows={[
          ['Project', 'Satu aplikasi Anda. 1 langganan = 1 project. Perpanjangan memperpanjang project yang sama (isi Project ID saat membeli).'],
          ['Versi', <>Semver: <code>1.4.0</code>, <code>2.0.0-beta.1</code>. Status <code>draft</code> (belum terlihat) atau <code>published</code>.</>],
          ['Channel', <>Jalur rilis, default <code>stable</code>. Contoh lain: <code>beta</code>. Aplikasi memilih channel lewat query <code>?channel=</code>.</>],
          ['Installer', 'Tepat satu file per versi: .exe, .msi, .msix, .dmg, .pkg, .deb, .rpm, .AppImage atau .zip. File versi yang sudah dipublikasikan tidak bisa diganti; buat versi baru.'],
          ['Mandatory', <>Tandai versi yang wajib dipasang. Respons cek update memberi <code>mandatory: true</code> bila ada satu saja versi wajib yang terlewat.</>],
        ]} />
      </Section>

      <Section id="cek-update" title="Cek update (dari aplikasi)">
        <p>Publik, tanpa rahasia, aman dipanggil langsung dari aplikasi. Respons di-cache 30 detik.</p>
        <Endpoint method="GET" path="/projects/{projectId}/latest?channel=stable&current=1.0.0" auth="public" />
        <Table head={['Query', 'Keterangan']} rows={[
          [<code>current</code>, 'Versi yang sedang terpasang (semver). Opsional, tetapi dibutuhkan untuk updateAvailable dan daftar perubahan.'],
          [<code>channel</code>, <>Default <code>stable</code>.</>],
        ]} />
        <Code title="200 OK">{`{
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
}`}</Code>
        <p><code>file.url</code> adalah endpoint unduhan berlisensi, bukan URL file R2. Panggil saat pengguna memulai unduhan; endpoint memvalidasi langganan aktif dan mengalihkan ke tiket sekali pakai 60 detik. Jangan cache URL redirect tersebut.</p>
        <p><code>changes</code> berisi semua versi yang lebih baru dari <code>current</code>, terbaru lebih dulu, sehingga aplikasi bisa menampilkan gabungan catatan perubahan.</p>
      </Section>

      <Section id="changelog" title="Format catatan perubahan (JSON)">
        <p>Setiap versi menyimpan array <code>notes</code>. Setiap item punya <code>type</code> dan <code>text</code> (maks. 100 item, 500 karakter per item).</p>
        <Code>{`[
  { "type": "added",    "text": "Fitur baru" },
  { "type": "changed",  "text": "Perubahan perilaku" },
  { "type": "fixed",    "text": "Perbaikan bug" },
  { "type": "removed",  "text": "Fitur yang dihapus" },
  { "type": "security", "text": "Perbaikan keamanan" }
]`}</Code>
      </Section>

      <Section id="auth" title="Autentikasi (pengelolaan)">
        <p>Endpoint pengelolaan (membuat versi, mengunggah, mempublikasikan) memakai API key project. Simpan di server, CI, atau mesin build, jangan di aplikasi yang Anda distribusikan.</p>
        <Code>{`Authorization: Bearer rhk_live_xxxxxxxxxxxxxxxx`}</Code>
        <Endpoint method="GET" path="/project" auth="secret" />
        <p>Mengembalikan info project, semua versi (termasuk draft), dan 20 pengiriman webhook terakhir. Jika langganan berakhir, endpoint mengembalikan <code>402 subscription_expired</code> dan cek update publik ikut berhenti.</p>
      </Section>

      <Section id="versi" title="Buat versi">
        <Endpoint method="POST" path="/project/versions" auth="secret" />
        <Code>{`curl -X POST ${BASE}/project/versions \\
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
  }'`}</Code>
        <p><code>silentArgs</code> adalah argumen yang harus dipakai aplikasi saat menjalankan installer tanpa interaksi, misalnya <code>/S</code> (NSIS), <code>/VERYSILENT</code> (Inno Setup) atau <code>/quiet</code> (MSI via msiexec).</p>
        <Endpoint method="PATCH" path="/project/versions/{version}" auth="secret" />
        <p>Ubah <code>notes</code>, <code>mandatory</code>, <code>silentArgs</code> atau <code>channel</code>.</p>
      </Section>

      <Section id="upload" title="Unggah installer">
        <p>File besar dikirim langsung ke storage memakai URL unggah sekali pakai, jadi tidak melewati server API.</p>
        <Endpoint method="POST" path="/project/versions/{version}/upload-url" auth="secret" />
        <Code>{`curl -X POST ${BASE}/project/versions/1.2.0/upload-url \\
  -H "Authorization: Bearer $RH_API_KEY" -H "Content-Type: application/json" \\
  -d '{ "fileName": "KasirPro Setup 1.2.0.exe" }'

# → { "ok": true, "fileName": "KasirPro_Setup_1.2.0.exe",
#     "upload": { "method": "PUT", "url": "https://…r2.cloudflarestorage.com/…?X-Amz-Signature=…" } }

curl -X PUT "<upload.url>" -H "Content-Type: application/octet-stream" \\
  --data-binary @"dist/KasirPro Setup 1.2.0.exe"

curl -X POST ${BASE}/project/versions/1.2.0/complete \\
  -H "Authorization: Bearer $RH_API_KEY" -H "Content-Type: application/json" \\
  -d "{ \\"sha256\\": \\"$(sha256sum 'dist/KasirPro Setup 1.2.0.exe' | cut -d' ' -f1)\\" }"`}</Code>
        <p><code>/complete</code> memeriksa bahwa file sudah tersimpan, mencatat ukurannya, dan menyimpan SHA-256 yang Anda kirim. Mengunggah ulang ke versi draft akan mengganti file sebelumnya, karena satu versi hanya memiliki satu installer.</p>
        <p className="text-[13px] text-[color:var(--ink-2)]">Batas ukuran file ReleaseHub saat ini 4 GB. Upload langsung melalui API dibatasi 95 MB; file lebih besar memakai URL unggah bertanda tangan ke bucket privat.</p>
      </Section>

      <Section id="github" title="Impor GitHub Releases ke R2">
        <p>Gunakan GitHub Release sebagai sumber impor saja. ReleaseHub menyalin asset ke bucket R2 privat saat Anda menyimpan URL; aplikasi pengguna hanya menerima endpoint unduh berlisensi, bukan URL GitHub.</p>
        <Endpoint method="POST" path="/project/versions/{version}/file-url" auth="secret" />
        <Code>{`curl -X POST ${BASE}/project/versions/1.2.0/file-url \\
  -H "Authorization: Bearer $RH_API_KEY" -H "Content-Type: application/json" \\
  -d '{ "url": "https://github.com/akun/kasir-pro/releases/download/v1.2.0/KasirPro-Setup-1.2.0.exe" }'`}</Code>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Gunakan link aset release (<code>/releases/download/&lt;tag&gt;/&lt;file&gt;</code>), bukan halaman release.</li>
          <li>Backend membaca metadata dan menyalin asset ke R2 privat. Untuk repo private, set <code>GITHUB_TOKEN</code> read-only di server.</li>
          <li>Ukuran dan SHA-256 diambil dari GitHub API secara otomatis. Jika Anda mengirim <code>sha256</code>, nilainya harus cocok.</li>
          <li>Release tidak boleh berstatus draft, dan jangan hapus atau ganti asetnya setelah versi dipublikasikan, karena checksum akan berbeda.</li>
          <li>URL eksternal selain aset GitHub tidak diterima pada endpoint impor ini; unggah file langsung ke R2.</li>
        </ul>
        <p>Di respons cek update, <code>latest.file.url</code> menunjuk endpoint unduh berlisensi; tiap unduhan mendapat tiket Worker 60 detik yang terikat IP dan hanya bisa dipakai sekali.</p>
      </Section>

      <Section id="publish" title="Publikasikan">
        <Endpoint method="POST" path="/project/versions/{version}/publish" auth="secret" />
        <p>Versi langsung terlihat di endpoint cek update dan webhook <code>version.published</code> dikirim. Batalkan dengan <code>/unpublish</code> (kembali ke draft).</p>
      </Section>

      <Section id="webhook" title="Webhook">
        <p>Atur URL webhook di konsol atau <code>PATCH /project</code> dengan <code>{'{ "webhookUrl": "https://…" }'}</code>. Harus https dengan nama domain publik. Setiap kali versi dipublikasikan kami mengirim:</p>
        <Code title="POST ke webhookUrl">{`X-ReleaseHub-Event: version.published
X-ReleaseHub-Timestamp: 1760948100
X-ReleaseHub-Signature: sha256=<hex HMAC-SHA256(webhookSecret, timestamp + "." + body)>

{
  "event": "version.published",
  "projectId": "rh_3f9c1a7b2e44",
  "version": { "version": "1.2.0", "notes": [ … ], "file": { … }, … },
  "sentAt": "2026-10-20T08:15:00.000Z"
}`}</Code>
        <p>Verifikasi tanda tangan sebelum mempercayai isinya, dan tolak timestamp yang lebih tua dari 5 menit:</p>
        <Code title="Node.js">{`import crypto from 'node:crypto';

function verifyReleaseHub(req, rawBody, secret) {
  const ts = req.headers['x-releasehub-timestamp'];
  const sig = req.headers['x-releasehub-signature'] || '';
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;
  const expected = 'sha256=' + crypto.createHmac('sha256', secret).update(ts + '.' + rawBody).digest('hex');
  return sig.length === expected.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
}`}</Code>
        <Endpoint method="POST" path="/project/webhook/test" auth="secret" />
        <p>Mengirim event <code>webhook.test</code> ke URL Anda dan mengembalikan status HTTP yang diterima.</p>
      </Section>

      <Section id="contoh" title="Contoh integrasi">
        <Code title="Electron / Node.js — cek, unduh, verifikasi, pasang">{`import { app } from 'electron';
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
}`}</Code>
        <Code title="C# (.NET) — cek update">{`using var http = new HttpClient();
var json = await http.GetStringAsync(
  $"${BASE}/projects/rh_3f9c1a7b2e44/latest?current={Application.ProductVersion}");
using var doc = JsonDocument.Parse(json);
if (doc.RootElement.GetProperty("updateAvailable").GetBoolean())
{
    var file = doc.RootElement.GetProperty("latest").GetProperty("file");
    var url = file.GetProperty("url").GetString();
    var args = file.GetProperty("silentArgs").GetString();
    // unduh ke %TEMP%, cocokkan sha256, lalu Process.Start(path, args)
}`}</Code>
      </Section>

      <Section id="lainnya" title="Endpoint lain">
        <Endpoint method="GET" path="/projects/{projectId}/versions?channel=stable&limit=20" auth="public" />
        <Endpoint method="GET" path="/projects/{projectId}/versions/{version}" auth="public" />
        <Endpoint method="PATCH" path="/project" auth="secret" />
        <Endpoint method="POST" path="/project/rotate" auth="secret" />
        <p><code>{'{ "what": "apiKey" }'}</code> atau <code>{'{ "what": "webhookSecret" }'}</code>. Nilai lama langsung tidak berlaku.</p>
        <Endpoint method="POST" path="/project/versions/{version}/unpublish" auth="secret" />
        <Endpoint method="DELETE" path="/project/versions/{version}" auth="secret" />
        <Endpoint method="PUT" path="/project/versions/{version}/file?fileName=…" auth="secret" />
        <p>Unggah langsung lewat API (body = isi file, maks. 95 MB). Dipakai konsol bila storage tidak menyediakan URL unggah.</p>
        <p>Daftar endpoint dalam JSON: <a href="/api/rh/v1" className="link">GET /api/rh/v1</a>.</p>
      </Section>

      <Section id="error" title="Kode error">
        <p>Semua error berbentuk <code>{'{ "ok": false, "error": "<kode>", "message": "<penjelasan>" }'}</code>.</p>
        <Table head={['HTTP', 'error', 'Arti']} rows={[
          ['400', <code>invalid_request / invalid_file</code>, 'Body atau parameter salah, versi bukan semver, atau jenis file bukan installer'],
          ['401', <code>unauthorized</code>, 'API key tidak ada atau salah'],
          ['402', <code>subscription_expired</code>, 'Langganan project berakhir'],
          ['404', <code>project_not_found / version_not_found / not_found</code>, 'Project, versi, atau endpoint tidak ada (periksa method GET/POST)'],
          ['409', <code>version_exists / already_published / no_file / file_missing</code>, 'Konflik status versi atau file'],
          ['413', <code>too_large</code>, 'File melebihi batas'],
          ['429', <code>rate_limited</code>, '240/menit untuk endpoint publik, 120/menit untuk pengelolaan'],
        ]} />
      </Section>
    </DocsShell>
  );
}
