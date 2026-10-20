import type { ReactNode } from 'react';
import { KeyRound } from 'lucide-react';
import { SiteLayout } from '../components/site';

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
] as const;

function Code({ children }: { children: string }) {
  return <pre className="code mt-3 overflow-x-auto whitespace-pre">{children}</pre>;
}

function Endpoint({ method, path, auth }: { method: string; path: string; auth: 'secret' | 'public' }) {
  const color = method === 'GET' ? 'bg-emerald-100 text-emerald-700' : method === 'PATCH' ? 'bg-amber-100 text-amber-800' : 'bg-blue-100 text-blue-700';
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm">
      <span className={`rounded-md px-2 py-0.5 text-xs font-bold ${color}`}>{method}</span>
      <span>{path}</span>
      <span className={`badge ml-auto ${auth === 'secret' ? 'bg-red-50 text-red-700' : 'bg-slate-200 text-slate-600'}`}>{auth === 'secret' ? 'API key (server)' : 'Publik (aplikasi)'}</span>
    </div>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24 border-b border-slate-200 py-10 first:pt-0 last:border-0">
      <h2 className="text-2xl font-extrabold tracking-tight">{title}</h2>
      <div className="mt-3 space-y-3 leading-relaxed text-slate-700">{children}</div>
    </section>
  );
}

export function LicenseManagerDocsPage() {
  return (
    <SiteLayout>
      <div className="border-b border-slate-200 bg-white">
        <div className="container-page py-10">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-500 text-white"><KeyRound className="h-6 w-6" /></span>
            <div>
              <div className="eyebrow">Dokumentasi API · v1</div>
              <h1 className="text-3xl font-extrabold tracking-tight">License Manager</h1>
            </div>
          </div>
          <p className="mt-4 max-w-3xl text-slate-600">Tambahkan sistem lisensi ke aplikasi desktop, web, atau mobile Anda: buat kode lisensi, batasi jumlah perangkat, validasi online, dan verifikasi respons secara offline dengan tanda tangan Ed25519.</p>
          <div className="mt-5 flex flex-wrap gap-2">
            <a href="/products/license-manager" className="btn-primary">Berlangganan Rp100.000/bulan</a>
            <a href="/orders" className="btn-outline">Lihat API key saya</a>
          </div>
        </div>
      </div>
      <div className="container-page grid gap-10 py-10 lg:grid-cols-[220px_1fr]">
        <aside className="hidden lg:block">
          <nav className="sticky top-24 space-y-1 text-sm">
            {SECTIONS.map(([id, label]) => <a key={id} href={`#${id}`} className="block rounded-lg px-3 py-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900">{label}</a>)}
          </nav>
        </aside>
        <article className="card min-w-0 p-6 sm:p-10">
          <Section id="mulai" title="Mulai cepat">
            <ol className="list-decimal space-y-2 pl-5">
              <li>Beli langganan License Manager. Setelah bayar, halaman pesanan menampilkan <b>Account ID</b>, <b>API key</b>, dan <b>public key</b>.</li>
              <li>Di <b>server</b> Anda, buat lisensi untuk setiap pelanggan dengan API key.</li>
              <li>Di <b>aplikasi</b> Anda, panggil <code>/activate</code> sekali saat pelanggan memasukkan kode, lalu <code>/validate</code> saat aplikasi dibuka.</li>
            </ol>
            <p>Base URL: <code className="rounded bg-slate-100 px-1.5 py-0.5">{BASE}</code>. Semua request dan respons memakai JSON.</p>
          </Section>

          <Section id="konsep" title="Konsep">
            <ul className="list-disc space-y-2 pl-5">
              <li><b>Account ID</b> (<code>lm_…</code>): identitas publik Anda. Aman ditanam di aplikasi.</li>
              <li><b>API key</b> (<code>lmk_live_…</code>): rahasia untuk membuat/mengubah lisensi. Simpan hanya di server.</li>
              <li><b>License key</b>: kode 5×4 karakter (mis. <code>K7P4-9X2M-Q8HF-3T6W-8R2N</code>) yang Anda berikan ke pelanggan. Huruf besar/kecil dan tanda hubung diabaikan.</li>
              <li><b>Device ID</b>: string unik per perangkat dari aplikasi Anda (mis. hash machine ID). Dipakai untuk batas aktivasi.</li>
              <li><b>Product</b>: label bebas untuk membedakan aplikasi Anda (default <code>default</code>).</li>
            </ul>
          </Section>

          <Section id="auth" title="Autentikasi">
            <p>Endpoint pengelolaan memakai header Bearer dengan API key:</p>
            <Code>{`Authorization: Bearer lmk_live_xxxxxxxxxxxxxxxx`}</Code>
            <p>Endpoint klien (<code>activate</code>, <code>validate</code>, <code>deactivate</code>) tidak memakai rahasia, cukup Account ID. Jika langganan berakhir, semua endpoint mengembalikan <code>402 subscription_expired</code>.</p>
            <Endpoint method="GET" path="/account" auth="secret" />
            <Endpoint method="POST" path="/account/rotate-key" auth="secret" />
            <p className="text-sm text-slate-500">Rotasi key langsung menonaktifkan key lama.</p>
          </Section>

          <Section id="buat" title="Buat lisensi">
            <Endpoint method="POST" path="/licenses" auth="secret" />
            <p>Body (semua opsional): <code>product</code>, <code>customerRef</code>, <code>maxActivations</code> (default 1), <code>expiresAt</code> (ISO 8601 atau null), <code>metadata</code> (objek).</p>
            <Code>{`curl -X POST ${BASE}/licenses \\
  -H "Authorization: Bearer $LM_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"product":"kasir-pro","customerRef":"INV-1029","maxActivations":2,"expiresAt":"2027-12-31T23:59:59Z"}'`}</Code>
            <Code>{`{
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
}`}</Code>
          </Section>

          <Section id="daftar" title="Daftar lisensi">
            <Endpoint method="GET" path="/licenses?product=kasir-pro&status=active&limit=50&offset=0" auth="secret" />
            <p>Mengembalikan <code>licenses[]</code> beserta jumlah perangkat aktif tiap lisensi.</p>
          </Section>

          <Section id="ubah" title="Ubah atau cabut lisensi">
            <Endpoint method="PATCH" path="/licenses/{licenseKey}" auth="secret" />
            <p>Field yang bisa diubah: <code>status</code> (<code>active</code> | <code>revoked</code>), <code>maxActivations</code>, <code>expiresAt</code>, <code>customerRef</code>, <code>metadata</code>.</p>
            <Code>{`curl -X PATCH ${BASE}/licenses/K7P4-9X2M-Q8HF-3T6W-8R2N \\
  -H "Authorization: Bearer $LM_API_KEY" -H "Content-Type: application/json" \\
  -d '{"status":"revoked"}'`}</Code>
          </Section>

          <Section id="aktivasi" title="Aktivasi perangkat">
            <Endpoint method="POST" path="/activate" auth="public" />
            <p>Dipanggil dari aplikasi saat pelanggan memasukkan kode. Perangkat yang sama boleh memanggil berulang tanpa memakai slot baru.</p>
            <Code>{`const res = await fetch('${BASE}/activate', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ accountId: 'lm_xxxxxxxxxxxx', licenseKey, deviceId, deviceName: 'Kasir Depan' }),
});
const result = await res.json();
if (!result.valid) throw new Error(result.reason); // activation_limit, revoked, expired`}</Code>
            <Code>{`{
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
}`}</Code>
          </Section>

          <Section id="validasi" title="Validasi">
            <Endpoint method="POST" path="/validate" auth="public" />
            <p>Panggil saat aplikasi dibuka atau berkala (mis. tiap 6 jam). <code>valid: false</code> dengan <code>reason</code> <code>not_activated</code>, <code>revoked</code>, atau <code>expired</code> berarti fitur harus dikunci. Simpan respons terakhir yang valid agar aplikasi tetap berjalan sementara saat offline.</p>
          </Section>

          <Section id="nonaktif" title="Nonaktifkan perangkat">
            <Endpoint method="POST" path="/deactivate" auth="public" />
            <p>Membebaskan slot perangkat (mis. saat pelanggan pindah komputer). Body sama dengan aktivasi.</p>
          </Section>

          <Section id="tanda-tangan" title="Verifikasi offline (Ed25519)">
            <p>Setiap respons <code>activate</code>/<code>validate</code>/<code>deactivate</code> ditandatangani dengan private key akun Anda. Verifikasi dengan public key dari halaman pesanan. Data yang ditandatangani adalah semua field respons kecuali <code>ok</code> dan <code>signature</code>, diserialisasi JSON dengan kunci diurutkan alfabetis.</p>
            <Code>{`import { verify } from 'node:crypto';

function verifyLicense(response, publicKeyPem) {
  const { ok, signature, ...payload } = response;
  const canonical = JSON.stringify(payload, Object.keys(payload).sort());
  return verify(null, Buffer.from(canonical), publicKeyPem, Buffer.from(signature, 'base64'));
}`}</Code>
            <p className="text-sm text-slate-500">Dengan verifikasi ini, respons yang disimpan di disk tidak bisa dipalsukan pengguna untuk membuka aplikasi.</p>
          </Section>

          <Section id="error" title="Kode error">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-slate-500"><tr><th className="py-2 pr-4">HTTP</th><th className="py-2 pr-4">error</th><th className="py-2">Arti</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {[
                    ['400', 'invalid_request', 'Body tidak lengkap atau format salah'],
                    ['401', 'unauthorized', 'API key tidak ada atau salah'],
                    ['402', 'subscription_expired', 'Langganan License Manager berakhir'],
                    ['404', 'unknown_account / invalid_license / not_found', 'Account ID atau kode lisensi tidak dikenal'],
                    ['429', 'rate_limited', 'Terlalu banyak request (120/menit klien, 300/menit pengelolaan)'],
                  ].map(([code, error, meaning]) => <tr key={error}><td className="py-2 pr-4 font-mono">{code}</td><td className="py-2 pr-4 font-mono">{error}</td><td className="py-2">{meaning}</td></tr>)}
                </tbody>
              </table>
            </div>
          </Section>
        </article>
      </div>
    </SiteLayout>
  );
}
