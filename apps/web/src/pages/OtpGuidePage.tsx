import { Code, DocsShell, Endpoint, Section, Table } from '../components/docs';
import { localPhone, useSiteConfig } from '../components/site';

const SECTIONS = [
  ['apa', 'Apa itu LxOTP?'],
  ['daftar', 'Cara mendaftar'],
  ['saldo', 'Mengisi saldo'],
  ['harga', 'Harga per OTP'],
  ['kirim', 'Mengirim OTP'],
  ['verifikasi', 'Memeriksa kode'],
  ['gagal', 'Kalau pengiriman gagal'],
  ['status', 'Arti status order'],
  ['apikey', 'API key & keamanan'],
  ['webhook', 'Notifikasi otomatis'],
  ['batas', 'Batas & aturan'],
  ['masalah', 'Masalah umum'],
] as const;

/** Halaman tanya-jawab untuk pengguna LxOTP — bukan referensi endpoint, tapi panduan memakainya. */
export function OtpGuidePage() {
  const { csWhatsapp } = useSiteConfig();
  return (
    <DocsShell
      current="/docs/otp/panduan"
      eyebrow="Panduan pengguna · LxOTP"
      title="Panduan LxOTP"
      intro="Jawaban atas pertanyaan yang paling sering muncul saat pertama kali memakai LxOTP: cara mendaftar, mengisi saldo, mengirim OTP, memeriksa kode dari pengguna, dan apa yang terjadi ketika ada yang gagal. Jika Anda mencari daftar endpoint dan contoh kode, buka dokumentasi API-nya."
      actions={<>
        <a href="/console/otp" className="btn-primary">Buka dashboard</a>
        <a href="/docs/otp" className="btn-outline">Dokumentasi API</a>
      </>}
      sections={SECTIONS}
    >
      <Section id="apa" title="Apa itu LxOTP, dan apakah saya perlu server WhatsApp sendiri?">
        <p>Gunakan base URL baru <code>https://lma1s-wa.leonxlab.com/api/otp/v1</code>. URL lama di leonxlab.app tetap berfungsi sementara. Tanggal penonaktifan URL lama: __________.</p>
        <p>
          LxOTP mengirim kode OTP lewat WhatsApp untuk aplikasi Anda. Anda tidak perlu menyiapkan nomor,
          memindai QR, atau menjalankan server WhatsApp sendiri — cukup memanggil satu endpoint dari server
          aplikasi Anda, dan kode sampai ke pengguna dalam hitungan detik.
        </p>
        <p>Cara kerjanya prabayar: Anda membeli saldo lebih dulu, lalu setiap OTP yang terkirim memotong saldo sebesar harga layanan yang berlaku. Tidak ada tagihan bulanan dan tidak ada biaya minimum.</p>
        <Table head={['Yang Anda dapat', 'Keterangan']} rows={[
          ['Satu API key', <>Dipakai server Anda untuk memanggil <code>/api/otp/v1</code>.</>],
          ['Saldo prabayar', 'Berlaku untuk semua layanan; sisa saldo bisa dilihat kapan saja.'],
          ['Harga per volume', 'Harga satuan turun otomatis mengikuti jumlah dalam satu permintaan.'],
          ['Riwayat lengkap', 'Setiap order dan setiap pergerakan saldo tercatat dan bisa dibaca lewat API.'],
          ['Webhook', 'Aplikasi Anda diberi tahu saat OTP terkirim atau top-up dibayar.'],
        ]} />
        <p className="text-[13px] text-[color:var(--ink-2)]">
          Kode OTP tidak pernah disimpan dalam bentuk aslinya. Yang tersimpan hanya hash SHA-256-nya, sehingga
          kode tidak bisa dibaca ulang dari database — termasuk oleh kami.
        </p>
      </Section>

      <Section id="daftar" title="Bagaimana cara mendaftar dan mendapatkan API key?">
        <ol className="list-decimal space-y-2 pl-5">
          <li>
            Masuk dulu di <a href="/account" className="link">halaman akun</a> memakai nomor WhatsApp. Anda akan
            menerima kode 6 digit lewat WhatsApp; masukkan kode itu untuk masuk. Kalau nomor tersebut belum
            punya akun, akun pelanggan dibuat otomatis pada langkah ini.
          </li>
          <li>
            Buka <a href="/console/otp" className="link">dashboard LxOTP</a>, lalu isi <b>Nama akun / usaha</b>,
            <b> Nomor WhatsApp</b>, dan email (opsional). Tekan <b>Daftar akun OTP</b>.
          </li>
          <li>
            <b>API key</b> (<code>otpk_live_…</code>) muncul sekali di kotak hijau. Salin dan simpan sekarang —
            setelah kotak itu ditutup, yang ditampilkan hanya 4 karakter terakhir.
          </li>
          <li>Akun baru langsung mendapat bonus saldo <b>Rp1.000</b>, cukup untuk menguji 2 OTP WhatsApp.</li>
        </ol>
        <Table head={['Pertanyaan', 'Jawaban']} rows={[
          ['Apakah satu nomor bisa punya dua akun?', 'Tidak. Satu nomor WhatsApp = satu akun OTP. Mendaftar ulang dengan nomor yang sama tidak membuat akun baru, dan API key lama tidak ditampilkan lagi.'],
          ['Apakah harus punya email?', 'Tidak wajib. Email hanya dipakai untuk korespondensi.'],
          ['Apakah akun OTP sama dengan akun toko?', 'Terkait, tapi berbeda. Login LxOTP memakai akun LeonXLab Anda; akun OTP adalah profil penagihan yang menampung saldo dan API key.'],
          ['Bisakah saya punya beberapa akun?', 'Bisa, dengan nomor WhatsApp berbeda — misalnya satu untuk produksi dan satu untuk pengujian.'],
        ]} />
      </Section>

      <Section id="saldo" title="Bagaimana cara mengisi saldo, dan kenapa nominal yang saya bayar berbeda?">
        <p>
          Buka tab <b>Top-up</b> di dashboard, isi nominal (minimal <b>Rp10.000</b>, maksimal <b>Rp20.000.000</b>),
          lalu tekan tombol top-up. Sistem membuat kode QRIS yang bisa Anda pindai dari m-banking atau e-wallet.
        </p>
        <p>
          Nominal yang harus dibayar = jumlah top-up + <b>kode unik</b> (1–999). Kode unik inilah yang membedakan
          pembayaran Anda dari pembayaran orang lain pada satu akun QRIS yang sama. <b>Yang masuk ke saldo tetap
          sejumlah top-up</b>, bukan total yang dibayar — kode unik bukan biaya layanan.
        </p>
        <Table head={['Contoh', 'Nilai']} rows={[
          ['Anda minta top-up', 'Rp50.000'],
          ['Kode unik yang diberikan', '417'],
          ['Yang Anda bayar lewat QRIS', <b>Rp50.417</b>],
          ['Saldo yang bertambah', <b>Rp50.000</b>],
        ]} />
        <Table head={['Pertanyaan', 'Jawaban']} rows={[
          ['Berapa lama QRIS berlaku?', '60 menit sejak top-up dibuat. Setelah kedaluwarsa, batalkan dan buat top-up baru supaya kode uniknya segar.'],
          ['Kapan saldo masuk?', 'Setelah pembayaran diterima dan dikonfirmasi admin. Konfirmasi masih dilakukan manual, jadi beri waktu beberapa menit setelah Anda membayar.'],
          ['Sudah bayar tapi saldo belum bertambah', <>Simpan referensi <code>otpt_…</code> dari halaman Top-up, lalu hubungi kami dengan referensi itu. Jangan membuat top-up kedua untuk pembayaran yang sama.</>],
          ['Bisakah top-up dibatalkan?', 'Bisa selama statusnya masih PENDING — tekan Batal di daftar top-up. Setelah dibayar dan dikonfirmasi, top-up tidak bisa dibatalkan.'],
          ['Apakah bisa bayar lewat transfer bank?', 'Saat ini pembayaran top-up memakai QRIS. Kalau Anda butuh jalur lain untuk volume besar, hubungi kami.'],
        ]} />
      </Section>

      <Section id="harga" title="Berapa harga satu OTP?">
        <p>
          Ada tiga layanan, semuanya terkirim lewat WhatsApp. Satu permintaan = satu kode ke satu nomor, dan biaya
          yang dipotong adalah harga layanan yang berlaku untuk akun Anda.
        </p>
        <Table head={['Layanan', 'Kode', 'Harga per OTP', 'Cocok untuk']} rows={[
          ['WhatsApp OTP', <code>wa-otp</code>, 'Rp350', 'Kode masuk dan verifikasi transaksi.'],
          ['OTP Verifikasi Web', <code>web-otp</code>, 'Rp300', 'Verifikasi login pada aplikasi web.'],
          ['Notifikasi WhatsApp', <code>wa-notif</code>, 'Rp275', 'Pesan transaksional: bukti bayar, pengingat, status pesanan.'],
        ]} />
        <p className="text-[13px] text-[color:var(--ink-2)]">
          Harga di atas adalah harga daftar. Akun dengan volume besar bisa mendapat <b>diskon akun</b> hingga 60%,
          dan diskon tidak pernah menurunkan harga sampai di bawah harga modal. Harga yang benar-benar ditagih untuk
          akun Anda selalu terlihat di dashboard dan di <code>GET /api/otp/services</code>.
        </p>
        <p>Ingin tahu biaya sebelum mengirim? Pakai <code>POST /quote</code> — tidak memotong saldo:</p>
        <Code title="Request">{`POST https://lma1s-wa.leonxlab.com/api/otp/v1/quote
Authorization: Bearer otpk_live_xxxxxxxxxxxxxxxxxxxx
Content-Type: application/json

{ "serviceCode": "wa-otp", "qty": 1 }`}</Code>
        <Code title="200 OK">{`{ "ok": true, "quote": { "serviceCode": "wa-otp", "name": "WhatsApp OTP", "qty": 1, "unitPrice": 350, "total": 350, "currency": "IDR" } }`}</Code>
        <p className="text-[13px] text-[color:var(--ink-2)]">
          Biaya satuan ditagih per pesan. Kirim satu permintaan untuk setiap kode yang ingin Anda kirim, dan biarkan
          <code>qty</code> = 1 — nilai lebih besar mengalikan biaya tanpa menambah pesan yang terkirim.
        </p>
      </Section>

      <Section id="kirim" title="Bagaimana cara mengirim OTP — lewat dashboard atau lewat API?">
        <p>Dua-duanya tersedia dan memotong saldo yang sama.</p>
        <p><b>Lewat dashboard</b> — untuk mencoba atau mengirim manual. Buka tab <b>Kirim OTP</b>, pilih layanan, isi nomor tujuan (boleh <code>08…</code>, <code>8…</code>, atau <code>62…</code>), tentukan jumlah, lalu kirim. Setelah terkirim, dashboard menampilkan biaya dan sisa saldo.</p>
        <p><b>Lewat API</b> — untuk aplikasi Anda. Panggil dari server, jangan dari browser atau aplikasi mobile, karena API key tidak boleh ikut terkirim ke pengguna:</p>
        <Endpoint method="POST" path="/send-otp" auth="secret" />
        <Code title="Request">{`{
  "serviceCode": "wa-otp",
  "phone": "62812****1234",
  "qty": 1,
  "metadata": { "orderId": "INV-2026-0042" }
}`}</Code>
        <Code title="201 Created">{`{
  "ok": true,
  "order": {
    "reference": "otpo_m3k9x2a1f4c8",
    "phone": "62812****1234",
    "status": "SENT",
    "expiresAt": "2026-10-20T08:20:00.000Z"
  },
  "charged": { "unitPrice": 350, "total": 350, "currency": "IDR" },
  "balance": 49650,
  "verifyUrl": "https://lma1s-wa.leonxlab.com/api/otp/v1/orders/otpo_m3k9x2a1f4c8/verify"
}`}</Code>
        <Table head={['Pertanyaan', 'Jawaban']} rows={[
          ['Apakah kode OTP ikut di respons?', 'Tidak, dan memang tidak akan pernah. Kode hanya dikirim ke nomor tujuan. Respons API berisi referensi order, bukan kodenya.'],
          ['Apa fungsi metadata?', <>Objek bebas yang dikembalikan apa adanya saat Anda membaca order. Berguna untuk menautkan order OTP ke transaksi di sistem Anda, misalnya <code>orderId</code> atau <code>userId</code>.</>],
          ['Apakah satu panggilan bisa mengirim ke banyak nomor?', <>Tidak. Satu panggilan mengirim satu kode ke satu nomor. Untuk banyak nomor, panggil endpoint sekali untuk setiap nomor — biarkan <code>qty</code> = 1.</>],
          ['Nomor saya ditolak, kenapa?', 'Nomor harus nomor Indonesia yang valid. Tulis 08…, 8…, atau 62… tanpa spasi, tanda hubung, atau tanda kurung.'],
          ['Bisa kirim ulang?', <><code>POST /resend-otp</code> memakai referensi order lama. Ini membuat order baru dan memotong saldo lagi — sama seperti mengirim OTP baru.</>],
        ]} />
      </Section>

      <Section id="verifikasi" title="Bagaimana cara memeriksa kode yang diketik pengguna?">
        <p>Saat pengguna mengetik kode yang mereka terima, kirim kode itu ke endpoint verifikasi bersama referensi order:</p>
        <Endpoint method="POST" path="/orders/{reference}/verify" auth="secret" />
        <Code title="Request">{`{ "otp": "483920" }`}</Code>
        <Code title="200 OK — cocok">{`{ "ok": true, "verified": true, "alreadyVerified": false,
  "order": { "status": "VERIFIED", "verifiedAt": "2026-10-20T08:16:11.004Z" } }`}</Code>
        <Code title="400 Bad Request — tidak cocok">{`{ "ok": false, "verified": false, "alreadyVerified": false,
  "order": { "attempts": 1, "status": "SENT" } }`}</Code>
        <Table head={['Aturan', 'Keterangan']} rows={[
          ['Sekali pakai', 'Order yang sudah VERIFIED membalas alreadyVerified: true — bukan kesalahan. Kode yang sama tidak bisa berhasil dua kali.'],
          ['Batas percobaan', 'Setelah 5 kode salah, order dikunci menjadi FAILED. Kirim OTP baru bila pengguna terus salah.'],
          ['Masa berlaku', '5 menit sejak dikirim. Setelah itu order menjadi EXPIRED dan verifikasi dibalas 410 otp_expired.'],
          ['Keamanan', 'Perbandingan hash memakai timingSafeEqual, sehingga waktu respons tidak membocorkan seberapa dekat tebakan pengguna.'],
        ]} />
        <p className="text-[13px] text-[color:var(--ink-2)]">
          Verifikasi bersifat opsional. Kalau aplikasi Anda punya alur sendiri, Anda tetap bisa memakai LxOTP
          hanya untuk mengirim dan membiarkan kode diperiksa di sisi Anda — tetapi memakai endpoint ini lebih aman
          karena batas percobaan dan masa berlaku ditegakkan di server kami.
        </p>
      </Section>

      <Section id="gagal" title="Apa yang terjadi kalau OTP gagal terkirim?">
        <p>
          Saldo dipotong saat order dibuat, bukan saat pesan terkirim. Karena itu, kalau pengiriman ke WhatsApp
          gagal, potongan tersebut <b>dikembalikan penuh</b> dan order ditutup sebagai <code>FAILED</code>. Anda
          tidak pernah membayar untuk pesan yang tidak sampai.
        </p>
        <Table head={['Kejadian', 'Yang Anda terima']} rows={[
          ['Gateway WhatsApp sedang offline', <>Permintaan dibalas <code>502 delivery_failed</code>; saldo kembali utuh dan tercatat sebagai <code>OTP_REFUND</code> di mutasi saldo.</>],
          ['Saldo tidak mencukupi', <>Permintaan ditolak <code>402 insufficient_balance</code> sebelum apa pun dipotong.</>],
          ['Nomor tujuan tidak valid', <>Permintaan ditolak <code>400 invalid_phone</code>; tidak ada potongan.</>],
          ['Pengguna tidak memasukkan kode', 'Order ditandai EXPIRED saat verifikasi dicoba setelah lewat 5 menit. OTP sudah terkirim, jadi tetap ditagih — ini pemakaian normal, bukan kegagalan.'],
        ]} />
        <p>Kalau pengiriman gagal, cukup ulangi permintaannya beberapa saat kemudian. Tidak ada langkah tambahan yang perlu Anda lakukan; pengembalian dana berjalan otomatis.</p>
      </Section>

      <Section id="status" title="Apa arti setiap status order?">
        <Table head={['Status', 'Artinya', 'Perlu tindakan?']} rows={[
          [<code>PENDING</code>, 'Order dibuat dan saldo dipotong; pengiriman sedang berjalan.', 'Tidak — biasanya berubah dalam hitungan detik.'],
          [<code>SENT</code>, 'Pesan sudah dikirim ke WhatsApp. Menunggu pengguna memasukkan kode.', 'Tidak.'],
          [<code>VERIFIED</code>, 'Kode dimasukkan dengan benar. Status final.', 'Tidak.'],
          [<code>EXPIRED</code>, 'Lewat 5 menit tanpa verifikasi. Status final.', 'Kirim OTP baru bila perlu.'],
          [<code>FAILED</code>, 'Pengiriman gagal (saldo sudah dikembalikan) atau percobaan verifikasi habis.', 'Kirim OTP baru.'],
        ]} />
        <p>Riwayat 25 order terakhir tampil di tab <b>Order</b>; lewat API gunakan <code>GET /orders?limit=50&amp;offset=0</code>.</p>
      </Section>

      <Section id="apikey" title="Di mana API key saya, dan apa yang harus dilakukan kalau bocor?">
        <p>
          API key hanya ditampilkan sekali, yaitu saat akun dibuat atau saat Anda memutarnya. Setelah itu dashboard
          hanya menampilkan 4 karakter terakhir sebagai penanda.
        </p>
        <Table head={['Pertanyaan', 'Jawaban']} rows={[
          ['Saya lupa API key', <>Buka dashboard lalu tekan <b>Putar API key</b>. Key baru langsung ditampilkan. Key lama otomatis berhenti berlaku saat itu juga.</>],
          ['Apakah key bisa dilihat lagi?', 'Tidak. Karena itu simpan di tempat aman, misalnya password manager atau environment variable server Anda.'],
          ['Di mana key boleh dipakai?', 'Hanya di server Anda. Jangan menaruhnya di kode JavaScript frontend, aplikasi mobile, atau repositori publik.'],
          ['Bagaimana kalau key bocor?', 'Segera putar key dari dashboard. Setelah diputar, key lama tidak bisa dipakai lagi oleh siapa pun.'],
          ['Apakah ada key terpisah untuk uji coba?', 'Tidak. Untuk pengujian, buat akun kedua dengan nomor WhatsApp berbeda; saldonya terpisah dari akun produksi.'],
        ]} />
        <p className="text-[13px] text-[color:var(--ink-2)]">
          Webhook memakai rahasia sendiri yang terpisah dari API key. Lihat bagian berikutnya.
        </p>
      </Section>

      <Section id="webhook" title="Bisakah aplikasi saya diberi tahu otomatis saat OTP terkirim atau top-up dibayar?">
        <p>
          Bisa. Isi <b>URL webhook</b> di tab <b>Pengaturan</b>, lalu kami akan mengirim POST JSON ke URL tersebut
          setiap kali sebuah order OTP terkirim dan setiap kali top-up dibayar. Aplikasi Anda tidak perlu
          menanyakan status berulang kali.
        </p>
        <Table head={['Event', 'Kapan dikirim']} rows={[
          [<code>otp.sent</code>, 'OTP berhasil dikirim ke WhatsApp.'],
          [<code>topup.paid</code>, 'Top-up dikonfirmasi dan saldo bertambah.'],
        ]} />
        <p>Setiap permintaan membawa tanda tangan pada header <code>X-Otp-Signature</code>:</p>
        <Code>{`X-Otp-Signature: sha256_hex(webhookSecret + "." + rawBody)`}</Code>
        <Table head={['Pertanyaan', 'Jawaban']} rows={[
          ['Apakah webhook diulang kalau server saya mati?', 'Ya. Setiap event dikirim sampai 3 kali — balasan non-2xx atau koneksi gagal diulang setelah 1,5 detik, lalu setelah 3 detik. Kalau ketiganya gagal, kami berhenti mencoba; status tetap bisa dibaca lewat API.'],
          ['Bisakah event yang sama datang dua kali?', 'Bisa. Gunakan reference sebagai kunci idempoten di sisi Anda.'],
          ['Bagaimana memverifikasi tanda tangan?', 'Hitung ulang dari body mentah, bukan dari JSON yang sudah di-parse, lalu bandingkan dengan aman. Contoh kodenya ada di dokumentasi API bagian Webhook.'],
          ['Saya belum punya webhook secret', <>Rahasia ini dibuat oleh admin. Hubungi kami untuk mengaktifkannya. Selama belum ada, webhook tetap dikirim tetapi tanpa header <code>X-Otp-Signature</code> — jangan memprosesnya sebagai tepercaya.</>],
        ]} />
      </Section>

      <Section id="batas" title="Apa saja batas dan aturannya?">
        <Table head={['Aturan', 'Nilai']} rows={[
          ['Top-up minimum', 'Rp10.000'],
          ['Top-up maksimum', 'Rp20.000.000 per transaksi'],
          ['Masa berlaku QRIS top-up', '60 menit'],
          ['Nomor tujuan per permintaan', '1 nomor'],
          ['Masa berlaku kode OTP', '5 menit'],
          ['Percobaan verifikasi', '5 kali, lalu order dikunci'],
          ['Laju permintaan API', '120 permintaan per menit per alamat IP'],
          ['Diskon akun maksimum', '60%, tidak pernah di bawah harga modal'],
        ]} />
        <p className="text-[13px] text-[color:var(--ink-2)]">
          Nominal selalu dalam rupiah bulat dan waktu dalam ISO-8601 UTC. Kode error lengkap ada di
          <a href="/docs/otp#error" className="link"> dokumentasi API</a>.
        </p>
      </Section>

      <Section id="masalah" title="Masalah umum dan solusinya">
        <Table head={['Gejala', 'Penyebab', 'Solusi']} rows={[
          [<code>401 unauthorized</code>, 'API key salah, sudah diputar, atau tidak terkirim.', 'Salin ulang key dari dashboard; pastikan header berbentuk Authorization: Bearer otpk_live_…'],
          [<code>402 insufficient_balance</code>, 'Saldo tidak cukup untuk order tersebut.', 'Lakukan top-up lebih dulu.'],
          [<code>502 delivery_failed</code>, 'Gateway WhatsApp sedang tidak bisa dihubungi.', 'Saldo sudah dikembalikan. Coba lagi beberapa saat lagi.'],
          [<code>410 otp_expired</code>, 'Pengguna terlambat memasukkan kode.', 'Kirim OTP baru.'],
          [<code>409 order_not_verifiable</code>, 'Order sudah EXPIRED atau FAILED.', 'Kirim OTP baru.'],
          [<code>400 invalid_phone</code>, 'Format nomor tidak dikenali.', 'Pakai 08…, 8…, atau 62… tanpa spasi dan tanda baca.'],
          ['Saldo belum bertambah setelah membayar', 'Konfirmasi pembayaran masih manual.', 'Tunggu beberapa menit, lalu hubungi kami dengan referensi otpt_… — jangan membuat top-up kedua.'],
          ['Dashboard menampilkan formulir pendaftaran terus', 'Akun OTP belum terdaftar, atau sesi login Anda sudah berakhir.', 'Masuk lewat halaman akun, lalu isi formulir pendaftaran sekali — setelah itu dashboard terbuka.'],
          ['Kode tidak diterima pengguna', 'Nomor salah, atau pengguna memblokir pengirim.', 'Periksa nomor tujuan, lalu coba resend-otp.'],
        ]} />
        <p>
          Masih ada yang belum terjawab? Hubungi kami di{' '}
          <a className="link" target="_blank" rel="noreferrer" href={`https://wa.me/${csWhatsapp}`}>WhatsApp {localPhone(csWhatsapp)}</a>{' '}
          dan sertakan referensi order (<code>otpo_…</code>) atau top-up (<code>otpt_…</code>) yang bermasalah.
        </p>
      </Section>
    </DocsShell>
  );
}
