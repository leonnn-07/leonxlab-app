import type { ReactNode } from 'react';
import { SiteLayout } from '../components/site';

/** Pertanyaan yang paling sering masuk ke WhatsApp CS dan email dukungan. */
type FaqItem = { q: string; a: ReactNode };
type FaqGroup = { id: string; title: string; items: FaqItem[] };

const waCs = '6285117571834';

const GROUPS: FaqGroup[] = [
  {
    id: 'akun',
    title: 'Akun & Masuk',
    items: [
      {
        q: 'Bagaimana cara membuat akun di LeonXLab?',
        a: <>Klik <a className="link" href="/account">Akun</a>, masukkan nomor WhatsApp Anda, lalu masukkan kode OTP yang dikirim ke WhatsApp. Akun dibuat otomatis saat pertama kali masuk &mdash; tidak perlu kata sandi.</>,
      },
      {
        q: 'Kenapa saya juga diminta memasukkan alamat email?',
        a: <>Email dipakai untuk menerima kode OTP cadangan, invoice, dan bukti pembayaran. Jika akun Anda belum memiliki email, halaman akun akan meminta email sekali saja sebelum lanjut.</>,
      },
      {
        q: 'Bagaimana cara masuk jika nomor WhatsApp sedang bermasalah?',
        a: <>Ada dua jalur masuk: <b>WhatsApp</b> dan <b>Email</b>. Pilih tab &ldquo;Email&rdquo; di halaman masuk, lalu kode OTP akan dikirim ke email terdaftar Anda. Jika gateway WhatsApp sedang mati dan akun Anda punya email terdaftar, kode OTP otomatis dikirim ke email tanpa perlu mengubah apa pun.</>,
      },
      {
        q: 'Kode OTP saya tidak masuk, apa yang harus dilakukan?',
        a: <>Pastikan nomor WhatsApp aktif dan tidak memblokir nomor bot. Untuk OTP email, periksa folder spam. Kode berlaku 5 menit; jika kedaluwarsa, gunakan tombol &ldquo;Kirim ulang kode OTP&rdquo;.</>,
      },
      {
        q: 'Apakah saya bisa mengganti nomor WhatsApp atau email akun?',
        a: <>Nomor WhatsApp adalah identitas masuk dan tidak bisa diganti sendiri. Email bisa diperbarui kapan saja di halaman <a className="link" href="/account">Akun</a> bagian Profil.</>,
      },
    ],
  },
  {
    id: 'pembelian',
    title: 'Pembelian & Pembayaran',
    items: [
      {
        q: 'Metode pembayaran apa saja yang tersedia?',
        a: <>Pembayaran utama menggunakan QRIS (semua e-wallet dan mobile banking). Untuk pesanan tertentu tersedia juga tautan pembayaran dari gateway mitra LxPay seperti Midtrans, Duitku, Xendit, DOKU, iPaymu, Faspay, dan Fasypay.</>,
      },
      {
        q: 'Apakah saya menerima invoice?',
        a: <>Ya. Setiap pesanan otomatis dikirim invoice ke alamat email yang Anda isi saat checkout, berisi rincian produk, total, dan tautan &ldquo;Lihat &amp; bayar pesanan&rdquo;. Setelah pembayaran diterima, bukti pembayaran juga dikirim ke email yang sama.</>,
      },
      {
        q: 'Berapa lama pesanan saya berlaku sebelum kadaluarsa?',
        a: <>Umumnya 30 menit sejak pesanan dibuat. Batas waktu ditampilkan pada halaman pesanan dan di email invoice. Jika pesanan kadaluarsa, buat pesanan baru &mdash; tidak ada dana yang tertagih dari pesanan yang kadaluarsa.</>,
      },
      {
        q: 'Saya sudah bayar tetapi status pesanan belum berubah.',
        a: <>Konfirmasi pembayaran biasanya berlangsung beberapa detik hingga beberapa menit. Jika lebih dari 15 menit, buka halaman pesanan dan hubungi <a className="link" href={`https://wa.me/${waCs}`}>WhatsApp CS</a> dengan menyertakan ID pesanan.</>,
      },
    ],
  },
  {
    id: 'lisensi',
    title: 'Lisensi & Aktivasi',
    items: [
      {
        q: 'Di mana kode lisensi saya?',
        a: <>Kode lisensi muncul di halaman pesanan setelah pembayaran diterima, dan juga tersimpan di <a className="link" href="/account">Akun &amp; lisensi</a> selama Anda masuk dengan nomor WhatsApp yang dipakai saat membeli.</>,
      },
      {
        q: 'Di berapa perangkat kode lisensi bisa dipakai?',
        a: <>Satu lisensi aktif di 3 perangkat (perangkat utama dan cadangan). Untuk PC tanpa internet, gunakan kode offline yang tersedia di halaman pesanan.</>,
      },
      {
        q: 'Lisensi hilang atau terhapus, bagaimana mengembalikannya?',
        a: <>Masuk ke <a className="link" href="/account">Akun</a> dengan nomor WhatsApp yang dipakai saat membeli &mdash; semua lisensi tetap tersimpan di akun. Jika masih bermasalah, hubungi WhatsApp CS dengan menyertakan ID pesanan.</>,
      },
    ],
  },
  {
    id: 'langganan',
    title: 'Langganan & Produk',
    items: [
      {
        q: 'Apa bedanya DonasiX3, License Manager, dan ReleaseHub?',
        a: <><b>DonasiX3</b> adalah aplikasi input donasi untuk acara (lisensi per tahun/bulan). <b>License Manager</b> adalah layanan API untuk mengelola lisensi aplikasi Anda sendiri (langganan bulanan). <b>ReleaseHub</b> adalah ruang kerja distribusi rilis (satu pembelian = satu project, perpanjangan menambah masa aktif).</>,
      },
      {
        q: 'Bagaimana cara memperpanjang langganan?',
        a: <>Untuk ReleaseHub, buka halaman produk dan pilih perpanjangan dengan memasukkan Project ID Anda &mdash; masa aktif ditambahkan, bukan membuat project baru. Untuk License Manager, akun API otomatis diperpanjang saat pembayaran bulan berikutnya diterima.</>,
      },
      {
        q: 'Apakah ada aplikasi gratis?',
        a: <>Ada. Aplikasi gratis di <a className="link" href="/store">toko</a> tidak lewat pembayaran &mdash; cukup masuk dengan nomor WhatsApp, lalu unduh langsung dari halaman akun.</>,
      },
    ],
  },
  {
    id: 'dukungan',
    title: 'Dukungan',
    items: [
      {
        q: 'Bagaimana cara menghubungi dukungan?',
        a: <>Paling cepat lewat <a className="link" href={`https://wa.me/${waCs}`}>WhatsApp CS</a>. Untuk hal bisnis &amp; kerja sama gunakan <a className="link" href="mailto:business@leonxlab.com">business@leonxlab.com</a>; untuk dukungan klien &amp; mitra gunakan <a className="link" href="mailto:support@leonxlab.com">support@leonxlab.com</a>.</>,
      },
      {
        q: 'Kapan dukungan merespons?',
        a: <>Pada hari kerja pelayanan berjalan sepanjang jam operasional; pesanan pembayaran diproses otomatis 24 jam oleh sistem, termasuk di luar jam CS.</>,
      },
      {
        q: 'Apakah data pribadi saya aman?',
        a: <>Kami hanya menyimpan data yang diperlukan untuk akun, pesanan, dan pengiriman lisensi (nama, nomor WhatsApp, email). Detail lengkap ada di <a className="link" href="/kebijakan-privasi">Kebijakan Privasi</a>.</>,
      },
    ],
  },
];

function FaqGroupCard({ group }: { group: FaqGroup }) {
  return (
    <section className="card overflow-hidden" aria-labelledby={`faq-${group.id}`}>
      <h2 id={`faq-${group.id}`} className="border-b border-[color:var(--line)] px-5 py-4 text-base font-semibold">{group.title}</h2>
      <div>
        {group.items.map((item) => (
          <details key={item.q} className="group border-t border-[color:var(--line)] first:border-t-0 open:bg-[#f7f9fc]">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 text-[14px] font-medium text-[color:var(--ink)]">
              {item.q}
              <span aria-hidden className="text-[color:var(--ink-3)] transition-transform group-open:rotate-45">+</span>
            </summary>
            <div className="px-5 pb-4 text-[13px] leading-relaxed text-[color:var(--ink-2)]">{item.a}</div>
          </details>
        ))}
      </div>
    </section>
  );
}

export function FaqPage() {
  return (
    <SiteLayout>
      <article className="container-page max-w-3xl py-10 sm:py-14">
        <p className="eyebrow">Bantuan</p>
        <h1 className="mt-1 text-2xl font-semibold sm:text-3xl">Pertanyaan yang sering diajukan</h1>
        <p className="mt-3 text-[13px] leading-relaxed text-[color:var(--ink-2)]">
          Jawaban singkat untuk hal-hal seputar akun, pembayaran, lisensi, dan langganan LeonXLab.
          Tidak menemukan jawabannya? <a className="link" href={`https://wa.me/${waCs}`}>Hubungi WhatsApp CS</a> kami.
        </p>
        <div className="mt-8 space-y-4">
          {GROUPS.map((group) => <FaqGroupCard key={group.id} group={group} />)}
        </div>
      </article>
    </SiteLayout>
  );
}
