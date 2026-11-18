import type { ReactNode } from 'react';
import { SiteLayout } from '../components/site';

const LAST_UPDATED = '18 November 2026';
const COMPANY_EMAIL = 'company@leonxlab.com';
const emailLink = <a className="link" href={`mailto:${COMPANY_EMAIL}`}>{COMPANY_EMAIL}</a>;

type PolicySection = { title: string; content: ReactNode };

function PolicyPage({ title, intro, sections }: { title: string; intro: string; sections: PolicySection[] }) {
  return (
    <SiteLayout>
      <article className="container-page max-w-3xl py-10 sm:py-14">
        <p className="eyebrow">Informasi Legal</p>
        <h1 className="mt-1 text-2xl font-semibold sm:text-3xl">{title}</h1>
        <p className="mt-3 text-[13px] leading-relaxed text-[color:var(--ink-2)]">{intro}</p>
        <p className="mt-2 text-xs text-[color:var(--ink-3)]">Terakhir diperbarui: {LAST_UPDATED}</p>
        <div className="mt-8 space-y-4">
          {sections.map((section) => (
            <section key={section.title} className="card p-5 sm:p-6">
              <h2 className="text-base font-semibold">{section.title}</h2>
              <div className="mt-3 space-y-3 text-[13px] leading-relaxed text-[color:var(--ink-2)]">{section.content}</div>
            </section>
          ))}
        </div>
        <p className="mt-6 text-xs leading-relaxed text-[color:var(--ink-3)]">
          Dokumen ini menjelaskan kebijakan layanan LeonXLab dan bukan pengganti nasihat hukum. Ketentuan wajib
          berdasarkan peraturan yang berlaku tetap berlaku.
        </p>
      </article>
    </SiteLayout>
  );
}

export function PrivacyPolicyPage() {
  const sections: PolicySection[] = [
    {
      title: '1. Pengelola dan cakupan',
      content: <>
        <p>Pengelola data pada situs, toko, akun, produk, dan layanan developer LeonXLab adalah PT LUMINOUS LEON LABS (“LeonXLab”, “kami”). Kebijakan ini menjelaskan data yang diproses ketika Anda mengunjungi situs, membuat akun, memesan produk, menghubungi dukungan, atau menggunakan API.</p>
        <p>Informasi badan hukum tersedia di <a className="link" href="/perseroan">halaman Perseroan</a>. Untuk pertanyaan privasi, hubungi {emailLink}.</p>
      </>,
    },
    {
      title: '2. Data yang kami proses',
      content: <>
        <ul className="list-disc space-y-2 pl-5">
          <li><b>Identitas dan kontak:</b> nama, nomor WhatsApp/telepon, dan email jika Anda memberikannya. Nomor telepon digunakan untuk login dengan OTP dan pencocokan pesanan.</li>
          <li><b>Pesanan dan layanan:</b> produk/paket, nama acara atau project, penyelenggara/perusahaan, nomor tujuan pengiriman, status pembayaran, masa lisensi, serta data penggunaan layanan/API yang diperlukan untuk menyediakan produk.</li>
          <li><b>Pembayaran:</b> referensi transaksi, jumlah, metode, status, dan bukti pembayaran yang Anda kirim. Jangan mengirim kata sandi bank, PIN, CVV, atau kredensial pembayaran.</li>
          <li><b>Dukungan dan komunikasi:</b> isi informasi yang Anda kirim melalui WhatsApp, email, formulir, atau saluran dukungan lainnya.</li>
          <li><b>Data teknis dan keamanan:</b> alamat IP untuk pembatasan permintaan dan keamanan, waktu permintaan, serta data teknis yang diproses oleh penyedia hosting.</li>
        </ul>
        <p>Jika Anda memakai LxOTP atau API lain, permintaan dapat berisi nomor penerima, referensi, dan metadata layanan. Pengguna API bertanggung jawab memastikan pengumpulan dan pengiriman data penerima dilakukan secara sah dan disertai pemberitahuan yang diperlukan.</p>
      </>,
    },
    {
      title: '3. Tujuan pemrosesan',
      content: <>
        <p>Kami menggunakan data untuk membuat dan mengamankan akun, mengirim OTP login atau layanan yang diminta, memproses pesanan dan pembayaran, menerbitkan lisensi/kredensial, menyediakan unduhan dan API, memberi dukungan, mencegah penyalahgunaan, serta memenuhi kewajiban hukum dan menyelesaikan sengketa.</p>
        <p>Pemrosesan dilakukan sejauh diperlukan untuk menyediakan layanan atau menjalankan pesanan, berdasarkan persetujuan bila diwajibkan, kepentingan yang sah seperti keamanan layanan, dan/atau kewajiban hukum yang berlaku.</p>
      </>,
    },
    {
      title: '4. Penyimpanan dan pihak yang membantu',
      content: <>
        <p>Kami tidak menjual data pribadi. Data hanya dibagikan sejauh diperlukan kepada penyedia yang membantu operasional, seperti penyedia database/hosting/storage (termasuk Supabase dan Cloudflare R2), layanan WhatsApp untuk pengiriman pesan yang diminta, dan penyedia pembayaran yang tampil atau digunakan pada transaksi Anda (misalnya Pakasir, QRIS/GoPay, atau LxPay).</p>
        <p>Penyedia tersebut memproses data sesuai perannya dan ketentuan privasinya sendiri. Infrastruktur mereka dapat berada di lokasi berbeda; transfer lintas negara, bila terjadi, mengikuti perlindungan yang diwajibkan peraturan.</p>
      </>,
    },
    {
      title: '5. Retensi dan keamanan',
      content: <>
        <p>Data disimpan selama diperlukan untuk akun, pesanan, lisensi, dukungan, keamanan, penyelesaian sengketa, dan kewajiban pencatatan yang berlaku. Masa simpan berbeda menurut jenis data dan layanan; kami tidak menjanjikan satu jangka waktu penghapusan yang sama untuk seluruh data.</p>
        <p>Kami menerapkan pembatasan akses dan langkah pengamanan yang sesuai untuk layanan. Tidak ada transmisi atau penyimpanan elektronik yang dapat dijamin bebas risiko sepenuhnya.</p>
      </>,
    },
    {
      title: '6. Hak Anda dan kontak',
      content: <>
        <p>Anda dapat meminta akses, koreksi, pembaruan, atau penghapusan data, menarik persetujuan jika pemrosesan didasarkan pada persetujuan, serta mengajukan keberatan atau keluhan sesuai hak yang diberikan peraturan. Hak tersebut dapat dibatasi jika data masih diperlukan untuk transaksi, keamanan, sengketa, atau kewajiban hukum.</p>
        <p>Kirim permintaan ke {emailLink} dengan subjek “Permintaan Privasi”. Kami dapat meminta verifikasi identitas sebelum menindaklanjuti agar data tidak diberikan kepada pihak yang salah.</p>
      </>,
    },
    {
      title: '7. Perubahan kebijakan',
      content: <p>Kami dapat memperbarui kebijakan ini saat layanan atau kewajiban hukum berubah. Versi terbaru akan dipublikasikan di halaman ini beserta tanggal pembaruannya.</p>,
    },
  ];

  return <PolicyPage title="Kebijakan Privasi" intro="Kebijakan ini menjelaskan bagaimana PT LUMINOUS LEON LABS memproses data saat Anda menggunakan LeonXLab." sections={sections} />;
}

export function TermsPage() {
  const sections: PolicySection[] = [
    {
      title: '1. Ruang lingkup dan persetujuan',
      content: <>
        <p>Syarat ini berlaku untuk situs, toko, akun, aplikasi, lisensi, API, dan layanan LeonXLab. Dengan membuat akun, memesan produk, atau menggunakan layanan, Anda menyetujui syarat ini dan ketentuan khusus yang ditampilkan pada produk atau dokumentasi terkait.</p>
        <p>Jika Anda menggunakan layanan untuk organisasi, Anda menyatakan berwenang mewakili organisasi tersebut. Anda harus memenuhi persyaratan hukum untuk membuat perjanjian yang mengikat.</p>
      </>,
    },
    {
      title: '2. Akun dan keamanan',
      content: <ul className="list-disc space-y-2 pl-5">
        <li>Berikan informasi kontak yang benar dan gunakan nomor WhatsApp yang dapat Anda akses untuk OTP dan informasi pesanan.</li>
        <li>Jaga kerahasiaan akun, API key, project key, dan kredensial. Aktivitas melalui kredensial Anda dianggap berasal dari Anda sampai Anda segera memberitahu kami jika terjadi penyalahgunaan.</li>
        <li>Jangan mencoba mengakses akun, data, sistem, atau kredensial milik pihak lain tanpa izin.</li>
      </ul>,
    },
    {
      title: '3. Pesanan, harga, dan pembayaran',
      content: <>
        <p>Detail paket, harga, masa berlaku, dan metode pembayaran ditampilkan pada halaman produk atau checkout sebelum pesanan dibuat. Harga pesanan dihitung oleh server dan jumlah akhir ditampilkan sebelum Anda menyelesaikan pembayaran. Pesanan diproses setelah pembayaran terverifikasi.</p>
        <p>Metode pembayaran dapat menggunakan penyedia pihak ketiga. Status dan penyelesaian transaksi juga tunduk pada proses penyedia tersebut. Kebijakan pembayaran dan pengembalian tersedia di <a className="link" href="/kebijakan-pengembalian">halaman Pembayaran & Pengembalian</a>.</p>
      </>,
    },
    {
      title: '4. Lisensi, API, dan penggunaan yang diperbolehkan',
      content: <>
        <p>Setelah pembayaran atau aktivasi yang disetujui, Anda memperoleh hak penggunaan terbatas, non-eksklusif, dan tidak dapat dialihkan atas produk sesuai paket, dokumentasi, dan batas aktivasi yang ditampilkan. Pembelian tidak memindahkan kepemilikan kode, merek, atau hak kekayaan intelektual LeonXLab.</p>
        <p>Anda dilarang menggunakan layanan untuk melanggar hukum, menipu, mengirim spam, mengganggu layanan, membypass batas keamanan/rate limit, mengirim OTP tanpa otorisasi penerima, atau menyalahgunakan kredensial API. Anda bertanggung jawab atas penggunaan dan keamanan API key yang Anda terima.</p>
        <p>Hak yang tidak dapat dikesampingkan berdasarkan hukum tetap berlaku. Tidak ada ketentuan ini yang melarang penggunaan atau hak yang secara tegas diberikan hukum.</p>
      </>,
    },
    {
      title: '5. Ketersediaan dan perubahan layanan',
      content: <p>Kami berupaya menjaga layanan berjalan, tetapi pemeliharaan, gangguan jaringan, penyedia eksternal, atau keadaan di luar kendali kami dapat memengaruhi ketersediaan. Kami dapat mengubah atau menghentikan fitur dengan pemberitahuan yang wajar jika memungkinkan. Ketentuan khusus pada pesanan aktif tetap diperhatikan sejauh diwajibkan peraturan.</p>,
    },
    {
      title: '6. Penangguhan, tanggung jawab, dan penyelesaian',
      content: <>
        <p>Kami dapat membatasi atau menangguhkan akses jika diperlukan untuk menghentikan dugaan penyalahgunaan, melindungi pengguna/sistem, memenuhi hukum, atau menindaklanjuti pembayaran bermasalah. Jika aman dan memungkinkan, kami akan memberi alasan dan langkah pemulihan.</p>
        <p>Sejauh diizinkan hukum, masing-masing pihak bertanggung jawab atas kerugian langsung yang timbul dari pelanggaran kewajibannya. Tidak ada pembatasan dalam syarat ini yang menghapus tanggung jawab atau hak konsumen yang tidak dapat dikesampingkan oleh hukum.</p>
        <p>Syarat ini ditafsirkan menurut hukum Republik Indonesia. Perselisihan terlebih dahulu diupayakan selesai melalui komunikasi dengan {emailLink}; hak untuk menggunakan mekanisme penyelesaian sengketa yang tersedia menurut hukum tetap berlaku.</p>
      </>,
    },
    {
      title: '7. Kontak dan pembaruan',
      content: <p>Pertanyaan mengenai syarat ini dapat dikirim ke {emailLink}. Syarat yang diperbarui akan dipublikasikan pada halaman ini dengan tanggal terakhir diperbarui.</p>,
    },
  ];

  return <PolicyPage title="Syarat dan Ketentuan" intro="Syarat penggunaan situs, produk digital, lisensi, serta layanan API LeonXLab." sections={sections} />;
}

export function RefundPolicyPage() {
  const sections: PolicySection[] = [
    {
      title: '1. Sebelum membayar',
      content: <p>Periksa nama produk, paket, masa berlaku, harga, dan nomor WhatsApp tujuan pada halaman checkout. Metode pembayaran dan penyedia dapat berbeda menurut transaksi; informasi yang ditampilkan sebelum pembayaran menjadi acuan transaksi tersebut.</p>,
    },
    {
      title: '2. Pembayaran gagal, ganda, atau pesanan belum diterima',
      content: <>
        <p>Jika dana terpotong tetapi pesanan tidak terbentuk/terkirim, terjadi pembayaran ganda, atau jumlah yang tertagih tidak sesuai, hubungi {emailLink} atau <a className="link" href="/orders">halaman pesanan</a>. Sertakan nomor pesanan atau referensi transaksi, waktu, dan bukti yang relevan. Jangan mengirim PIN, kata sandi, atau kode keamanan pembayaran.</p>
        <p>Kami akan memeriksa catatan transaksi dan berupaya memperbaiki pemenuhan pesanan atau mengembalikan pembayaran yang terbukti keliru. Pengembalian dilakukan melalui metode asal bila tersedia; waktu pemrosesan dapat bergantung pada penyedia pembayaran.</p>
      </>,
    },
    {
      title: '3. Produk digital dan layanan prabayar',
      content: <>
        <p>Lisensi, API key, unduhan, atau layanan digital yang sudah diterbitkan/digunakan tidak otomatis dapat dikembalikan hanya karena berubah pikiran. Jika produk tidak terkirim atau mengalami masalah teknis yang dapat dibuktikan, hubungi dukungan agar kami dapat mencoba pemulihan, penggantian, atau solusi lain yang sesuai.</p>
        <p>Saldo atau kredit LxOTP/LxPay dan transaksi API mengikuti catatan penggunaan serta ketentuan layanan terkait. Penggunaan yang sudah berhasil diproses tidak otomatis dapat dibatalkan. Permintaan terkait saldo yang belum digunakan ditinjau berdasarkan kondisi akun, ketentuan layanan, dan hukum yang berlaku.</p>
        <p>Kebijakan ini tidak mengurangi hak pengembalian dana atau pemulihan yang wajib diberikan oleh peraturan perlindungan konsumen.</p>
      </>,
    },
    {
      title: '4. Pengajuan dan verifikasi',
      content: <p>Permintaan dapat memerlukan verifikasi pemilik akun, bukti pembayaran, dan referensi pesanan. Kami dapat menolak permintaan yang tidak dapat diverifikasi atau berkaitan dengan penyalahgunaan, tanpa mengurangi hak yang diberikan hukum. Hubungi {emailLink} untuk memulai pemeriksaan.</p>,
    },
  ];

  return <PolicyPage title="Kebijakan Pembayaran dan Pengembalian" intro="Panduan untuk pembayaran pesanan, masalah pemenuhan produk digital, dan permintaan pengembalian." sections={sections} />;
}

export function CookiePolicyPage() {
  const sections: PolicySection[] = [
    {
      title: '1. Cookie sesi akun',
      content: <p>Saat Anda login, situs menggunakan cookie <code>leonxlab_token</code> untuk mempertahankan sesi. Cookie ditandai HttpOnly dan SameSite=Lax, menggunakan Secure di production, dan masa berlakunya 30 hari. Cookie ini diperlukan untuk autentikasi dan dihapus saat Anda logout.</p>,
    },
    {
      title: '2. Penyimpanan browser',
      content: <>
        <p>Situs juga menggunakan localStorage untuk mengingat nomor WhatsApp dan waktu tunggu kirim ulang OTP. Beberapa fitur menyimpan status sementara atau API key di sessionStorage agar konsol terkait dapat bekerja selama sesi browser.</p>
        <p>Jangan simpan atau masukkan API key pada perangkat bersama. Anda dapat logout dan menghapus data situs melalui pengaturan browser; hal itu dapat menghapus preferensi dan meminta Anda login kembali.</p>
      </>,
    },
    {
      title: '3. Penggunaan dan perubahan',
      content: <>
        <p>Penyimpanan tersebut digunakan untuk fungsi akun dan antarmuka. Saat ini kami tidak menggunakan cookie iklan atau analytics pihak ketiga di situs. Penyedia eksternal yang Anda buka melalui tautan atau layanan pembayaran dapat menggunakan teknologi mereka sendiri sesuai kebijakan masing-masing.</p>
        <p>Kebijakan ini dapat diperbarui jika penggunaan cookie atau penyimpanan browser berubah. Untuk pertanyaan, hubungi {emailLink} atau lihat <a className="link" href="/kebijakan-privasi">Kebijakan Privasi</a>.</p>
      </>,
    },
  ];

  return <PolicyPage title="Cookie dan Penyimpanan Browser" intro="Informasi tentang cookie sesi dan penyimpanan lokal yang digunakan situs LeonXLab." sections={sections} />;
}
