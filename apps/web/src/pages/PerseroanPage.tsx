import { SiteLayout } from '../components/site';

const IDENTITY = [
  ['Nama perseroan', 'PT LUMINOUS LEON LABS'],
  ['Bentuk badan hukum', 'Perseroan Perorangan'],
  ['Merek', 'LeonXLab'],
  ['Nomor SK AHU', 'AHU-A140832.AH.01.30.Tahun 2026'],
  ['NPWP perseroan', '1000000012036574'],
  ['Domisili', 'Kabupaten Bekasi, Jawa Barat, Indonesia 17510'],
];

const ACTIVITIES = [
  {
    code: '58290',
    title: 'Penerbitan Perangkat Lunak (Software) Lainnya',
    description: 'Penerbitan perangkat lunak siap pakai (bukan atas dasar pesanan), seperti aplikasi bisnis dan aplikasi lainnya.',
  },
  {
    code: '62199',
    title: 'Aktivitas Pemrograman Komputer Lainnya YTDL',
    description: 'Perancangan, penulisan, modifikasi, kustomisasi, pengujian, dan dukungan terhadap kode program komputer.',
  },
];

export function PerseroanPage() {
  return (
    <SiteLayout>
      <div className="container-page max-w-3xl py-8">
        <p className="eyebrow">Legalitas</p>
        <h1 className="mt-1 text-2xl font-semibold">Informasi Perseroan</h1>
        <p className="mt-2 text-[13px] text-[color:var(--ink-2)]">
          Data badan hukum yang menaungi merek LeonXLab.
        </p>

        <section className="card mt-6 p-5">
          <h2 className="text-base font-semibold">Identitas perseroan</h2>
          <dl className="mt-4 divide-y divide-[color:var(--line)]">
            {IDENTITY.map(([label, value]) => (
              <div key={label} className="grid gap-1 py-3 first:pt-0 sm:grid-cols-[200px_1fr] sm:gap-4">
                <dt className="text-[13px] text-[color:var(--ink-2)]">{label}</dt>
                <dd className="text-[13px] font-medium">{value}</dd>
              </div>
            ))}
            <div className="grid gap-1 py-3 sm:grid-cols-[200px_1fr] sm:gap-4">
              <dt className="text-[13px] text-[color:var(--ink-2)]">Email perusahaan</dt>
              <dd className="text-[13px]"><a className="link" href="mailto:company@leonxlab.com">company@leonxlab.com</a></dd>
            </div>
          </dl>
        </section>

        <section className="mt-8">
          <h2 className="text-lg font-semibold">Kegiatan usaha (KBLI 2025)</h2>
          <div className="mt-3 grid gap-3">
            {ACTIVITIES.map((activity) => (
              <article key={activity.code} className="card p-5">
                <p className="font-mono text-xs text-[color:var(--ink-2)]">{activity.code}</p>
                <h3 className="mt-1 font-semibold">{activity.title}</h3>
                <p className="mt-2 text-[13px] leading-relaxed text-[color:var(--ink-2)]">{activity.description}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="card mt-8 p-5">
          <h2 className="text-base font-semibold">Manajemen</h2>
          <div className="mt-4">
            <h3 className="text-sm font-semibold">Pendiri dan Direktur</h3>
            <dl className="mt-2 divide-y divide-[color:var(--line)]">
              <div className="grid gap-1 py-3 first:pt-0 sm:grid-cols-[200px_1fr] sm:gap-4">
                <dt className="text-[13px] text-[color:var(--ink-2)]">Nama</dt>
                <dd className="text-[13px] font-medium">Manurung Leonard Togi</dd>
              </div>
              <div className="grid gap-1 py-3 sm:grid-cols-[200px_1fr] sm:gap-4">
                <dt className="text-[13px] text-[color:var(--ink-2)]">Email</dt>
                <dd className="text-[13px]"><a className="link" href="mailto:leonard.manurung@leonxlab.com">leonard.manurung@leonxlab.com</a></dd>
              </div>
            </dl>
          </div>
          <div className="mt-5 border-t border-[color:var(--line)] pt-4">
            <h3 className="text-sm font-semibold">Kontak</h3>
            <dl className="mt-2 divide-y divide-[color:var(--line)]">
              <div className="grid gap-1 py-3 first:pt-0 sm:grid-cols-[200px_1fr] sm:gap-4">
                <dt className="text-[13px] text-[color:var(--ink-2)]">Bisnis &amp; Kerjasama</dt>
                <dd className="text-[13px]"><a className="link" href="mailto:business@leonxlab.com">business@leonxlab.com</a></dd>
              </div>
              <div className="grid gap-1 py-3 sm:grid-cols-[200px_1fr] sm:gap-4">
                <dt className="text-[13px] text-[color:var(--ink-2)]">Dukungan Klien &amp; Mitra</dt>
                <dd className="text-[13px]"><a className="link" href="mailto:support@leonxlab.com">support@leonxlab.com</a></dd>
              </div>
              <div className="grid gap-1 py-3 last:pb-0 sm:grid-cols-[200px_1fr] sm:gap-4">
                <dt className="text-[13px] text-[color:var(--ink-2)]">Layanan Pelanggan</dt>
                <dd className="text-[13px]"><a className="link" href="mailto:support@leonxlab.app">support@leonxlab.app</a></dd>
              </div>
            </dl>
          </div>
        </section>
      </div>
    </SiteLayout>
  );
}
