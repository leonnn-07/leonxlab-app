import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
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
];
/** Halaman tanya-jawab untuk pengguna LxOTP — bukan referensi endpoint, tapi panduan memakainya. */
export function OtpGuidePage() {
    const { csWhatsapp } = useSiteConfig();
    return (_jsxs(DocsShell, { current: "/docs/otp/panduan", eyebrow: "Panduan pengguna \u00B7 LxOTP", title: "Panduan LxOTP", intro: "Jawaban atas pertanyaan yang paling sering muncul saat pertama kali memakai LxOTP: cara mendaftar, mengisi saldo, mengirim OTP, memeriksa kode dari pengguna, dan apa yang terjadi ketika ada yang gagal. Jika Anda mencari daftar endpoint dan contoh kode, buka dokumentasi API-nya.", actions: _jsxs(_Fragment, { children: [_jsx("a", { href: "/console/otp", className: "btn-primary", children: "Buka dashboard" }), _jsx("a", { href: "/docs/otp", className: "btn-outline", children: "Dokumentasi API" })] }), sections: SECTIONS, children: [_jsxs(Section, { id: "apa", title: "Apa itu LxOTP, dan apakah saya perlu server WhatsApp sendiri?", children: [_jsxs("p", { children: ["Gunakan base URL baru ", _jsx("code", { children: "https://lma1s-wa.leonxlab.com/api/otp/v1" }), ". URL lama di leonxlab.app tetap berfungsi sementara. Tanggal penonaktifan URL lama: __________."] }), _jsx("p", { children: "LxOTP mengirim kode OTP lewat WhatsApp untuk aplikasi Anda. Anda tidak perlu menyiapkan nomor, memindai QR, atau menjalankan server WhatsApp sendiri \u2014 cukup memanggil satu endpoint dari server aplikasi Anda, dan kode sampai ke pengguna dalam hitungan detik." }), _jsx("p", { children: "Cara kerjanya prabayar: Anda membeli saldo lebih dulu, lalu setiap OTP yang terkirim memotong saldo sebesar harga layanan yang berlaku. Tidak ada tagihan bulanan dan tidak ada biaya minimum." }), _jsx(Table, { head: ['Yang Anda dapat', 'Keterangan'], rows: [
                            ['Satu API key', _jsxs(_Fragment, { children: ["Dipakai server Anda untuk memanggil ", _jsx("code", { children: "/api/otp/v1" }), "."] })],
                            ['Saldo prabayar', 'Berlaku untuk semua layanan; sisa saldo bisa dilihat kapan saja.'],
                            ['Harga per volume', 'Harga satuan turun otomatis mengikuti jumlah dalam satu permintaan.'],
                            ['Riwayat lengkap', 'Setiap order dan setiap pergerakan saldo tercatat dan bisa dibaca lewat API.'],
                            ['Webhook', 'Aplikasi Anda diberi tahu saat OTP terkirim atau top-up dibayar.'],
                        ] }), _jsx("p", { className: "text-[13px] text-[color:var(--ink-2)]", children: "Kode OTP tidak pernah disimpan dalam bentuk aslinya. Yang tersimpan hanya hash SHA-256-nya, sehingga kode tidak bisa dibaca ulang dari database \u2014 termasuk oleh kami." })] }), _jsxs(Section, { id: "daftar", title: "Bagaimana cara mendaftar dan mendapatkan API key?", children: [_jsxs("ol", { className: "list-decimal space-y-2 pl-5", children: [_jsxs("li", { children: ["Masuk dulu di ", _jsx("a", { href: "/account", className: "link", children: "halaman akun" }), " memakai nomor WhatsApp. Anda akan menerima kode 6 digit lewat WhatsApp; masukkan kode itu untuk masuk. Kalau nomor tersebut belum punya akun, akun pelanggan dibuat otomatis pada langkah ini."] }), _jsxs("li", { children: ["Buka ", _jsx("a", { href: "/console/otp", className: "link", children: "dashboard LxOTP" }), ", lalu isi ", _jsx("b", { children: "Nama akun / usaha" }), ",", _jsx("b", { children: " Nomor WhatsApp" }), ", dan email (opsional). Tekan ", _jsx("b", { children: "Daftar akun OTP" }), "."] }), _jsxs("li", { children: [_jsx("b", { children: "API key" }), " (", _jsx("code", { children: "otpk_live_\u2026" }), ") muncul sekali di kotak hijau. Salin dan simpan sekarang \u2014 setelah kotak itu ditutup, yang ditampilkan hanya 4 karakter terakhir."] }), _jsxs("li", { children: ["Akun baru langsung mendapat bonus saldo ", _jsx("b", { children: "Rp1.000" }), ", cukup untuk menguji 2 OTP WhatsApp."] })] }), _jsx(Table, { head: ['Pertanyaan', 'Jawaban'], rows: [
                            ['Apakah satu nomor bisa punya dua akun?', 'Tidak. Satu nomor WhatsApp = satu akun OTP. Mendaftar ulang dengan nomor yang sama tidak membuat akun baru, dan API key lama tidak ditampilkan lagi.'],
                            ['Apakah harus punya email?', 'Tidak wajib. Email hanya dipakai untuk korespondensi.'],
                            ['Apakah akun OTP sama dengan akun toko?', 'Terkait, tapi berbeda. Login LxOTP memakai akun LeonXLab Anda; akun OTP adalah profil penagihan yang menampung saldo dan API key.'],
                            ['Bisakah saya punya beberapa akun?', 'Bisa, dengan nomor WhatsApp berbeda — misalnya satu untuk produksi dan satu untuk pengujian.'],
                        ] })] }), _jsxs(Section, { id: "saldo", title: "Bagaimana cara mengisi saldo, dan kenapa nominal yang saya bayar berbeda?", children: [_jsxs("p", { children: ["Buka tab ", _jsx("b", { children: "Top-up" }), " di dashboard, isi nominal (minimal ", _jsx("b", { children: "Rp10.000" }), ", maksimal ", _jsx("b", { children: "Rp20.000.000" }), "), lalu tekan tombol top-up. Sistem membuat kode QRIS yang bisa Anda pindai dari m-banking atau e-wallet."] }), _jsxs("p", { children: ["Nominal yang harus dibayar = jumlah top-up + ", _jsx("b", { children: "kode unik" }), " (1\u2013999). Kode unik inilah yang membedakan pembayaran Anda dari pembayaran orang lain pada satu akun QRIS yang sama. ", _jsx("b", { children: "Yang masuk ke saldo tetap sejumlah top-up" }), ", bukan total yang dibayar \u2014 kode unik bukan biaya layanan."] }), _jsx(Table, { head: ['Contoh', 'Nilai'], rows: [
                            ['Anda minta top-up', 'Rp50.000'],
                            ['Kode unik yang diberikan', '417'],
                            ['Yang Anda bayar lewat QRIS', _jsx("b", { children: "Rp50.417" })],
                            ['Saldo yang bertambah', _jsx("b", { children: "Rp50.000" })],
                        ] }), _jsx(Table, { head: ['Pertanyaan', 'Jawaban'], rows: [
                            ['Berapa lama QRIS berlaku?', '60 menit sejak top-up dibuat. Setelah kedaluwarsa, batalkan dan buat top-up baru supaya kode uniknya segar.'],
                            ['Kapan saldo masuk?', 'Setelah pembayaran diterima dan dikonfirmasi admin. Konfirmasi masih dilakukan manual, jadi beri waktu beberapa menit setelah Anda membayar.'],
                            ['Sudah bayar tapi saldo belum bertambah', _jsxs(_Fragment, { children: ["Simpan referensi ", _jsx("code", { children: "otpt_\u2026" }), " dari halaman Top-up, lalu hubungi kami dengan referensi itu. Jangan membuat top-up kedua untuk pembayaran yang sama."] })],
                            ['Bisakah top-up dibatalkan?', 'Bisa selama statusnya masih PENDING — tekan Batal di daftar top-up. Setelah dibayar dan dikonfirmasi, top-up tidak bisa dibatalkan.'],
                            ['Apakah bisa bayar lewat transfer bank?', 'Saat ini pembayaran top-up memakai QRIS. Kalau Anda butuh jalur lain untuk volume besar, hubungi kami.'],
                        ] })] }), _jsxs(Section, { id: "harga", title: "Berapa harga satu OTP?", children: [_jsx("p", { children: "Ada tiga layanan, semuanya terkirim lewat WhatsApp. Satu permintaan = satu kode ke satu nomor, dan biaya yang dipotong adalah harga layanan yang berlaku untuk akun Anda." }), _jsx(Table, { head: ['Layanan', 'Kode', 'Harga per OTP', 'Cocok untuk'], rows: [
                            ['WhatsApp OTP', _jsx("code", { children: "wa-otp" }), 'Rp350', 'Kode masuk dan verifikasi transaksi.'],
                            ['OTP Verifikasi Web', _jsx("code", { children: "web-otp" }), 'Rp300', 'Verifikasi login pada aplikasi web.'],
                            ['Notifikasi WhatsApp', _jsx("code", { children: "wa-notif" }), 'Rp275', 'Pesan transaksional: bukti bayar, pengingat, status pesanan.'],
                        ] }), _jsxs("p", { className: "text-[13px] text-[color:var(--ink-2)]", children: ["Harga di atas adalah harga daftar. Akun dengan volume besar bisa mendapat ", _jsx("b", { children: "diskon akun" }), " hingga 60%, dan diskon tidak pernah menurunkan harga sampai di bawah harga modal. Harga yang benar-benar ditagih untuk akun Anda selalu terlihat di dashboard dan di ", _jsx("code", { children: "GET /api/otp/services" }), "."] }), _jsxs("p", { children: ["Ingin tahu biaya sebelum mengirim? Pakai ", _jsx("code", { children: "POST /quote" }), " \u2014 tidak memotong saldo:"] }), _jsx(Code, { title: "Request", children: `POST https://lma1s-wa.leonxlab.com/api/otp/v1/quote
Authorization: Bearer otpk_live_xxxxxxxxxxxxxxxxxxxx
Content-Type: application/json

{ "serviceCode": "wa-otp", "qty": 1 }` }), _jsx(Code, { title: "200 OK", children: `{ "ok": true, "quote": { "serviceCode": "wa-otp", "name": "WhatsApp OTP", "qty": 1, "unitPrice": 350, "total": 350, "currency": "IDR" } }` }), _jsxs("p", { className: "text-[13px] text-[color:var(--ink-2)]", children: ["Biaya satuan ditagih per pesan. Kirim satu permintaan untuk setiap kode yang ingin Anda kirim, dan biarkan", _jsx("code", { children: "qty" }), " = 1 \u2014 nilai lebih besar mengalikan biaya tanpa menambah pesan yang terkirim."] })] }), _jsxs(Section, { id: "kirim", title: "Bagaimana cara mengirim OTP \u2014 lewat dashboard atau lewat API?", children: [_jsx("p", { children: "Dua-duanya tersedia dan memotong saldo yang sama." }), _jsxs("p", { children: [_jsx("b", { children: "Lewat dashboard" }), " \u2014 untuk mencoba atau mengirim manual. Buka tab ", _jsx("b", { children: "Kirim OTP" }), ", pilih layanan, isi nomor tujuan (boleh ", _jsx("code", { children: "08\u2026" }), ", ", _jsx("code", { children: "8\u2026" }), ", atau ", _jsx("code", { children: "62\u2026" }), "), tentukan jumlah, lalu kirim. Setelah terkirim, dashboard menampilkan biaya dan sisa saldo."] }), _jsxs("p", { children: [_jsx("b", { children: "Lewat API" }), " \u2014 untuk aplikasi Anda. Panggil dari server, jangan dari browser atau aplikasi mobile, karena API key tidak boleh ikut terkirim ke pengguna:"] }), _jsx(Endpoint, { method: "POST", path: "/send-otp", auth: "secret" }), _jsx(Code, { title: "Request", children: `{
  "serviceCode": "wa-otp",
  "phone": "62812****1234",
  "qty": 1,
  "metadata": { "orderId": "INV-2026-0042" }
}` }), _jsx(Code, { title: "201 Created", children: `{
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
}` }), _jsx(Table, { head: ['Pertanyaan', 'Jawaban'], rows: [
                            ['Apakah kode OTP ikut di respons?', 'Tidak, dan memang tidak akan pernah. Kode hanya dikirim ke nomor tujuan. Respons API berisi referensi order, bukan kodenya.'],
                            ['Apa fungsi metadata?', _jsxs(_Fragment, { children: ["Objek bebas yang dikembalikan apa adanya saat Anda membaca order. Berguna untuk menautkan order OTP ke transaksi di sistem Anda, misalnya ", _jsx("code", { children: "orderId" }), " atau ", _jsx("code", { children: "userId" }), "."] })],
                            ['Apakah satu panggilan bisa mengirim ke banyak nomor?', _jsxs(_Fragment, { children: ["Tidak. Satu panggilan mengirim satu kode ke satu nomor. Untuk banyak nomor, panggil endpoint sekali untuk setiap nomor \u2014 biarkan ", _jsx("code", { children: "qty" }), " = 1."] })],
                            ['Nomor saya ditolak, kenapa?', 'Nomor harus nomor Indonesia yang valid. Tulis 08…, 8…, atau 62… tanpa spasi, tanda hubung, atau tanda kurung.'],
                            ['Bisa kirim ulang?', _jsxs(_Fragment, { children: [_jsx("code", { children: "POST /resend-otp" }), " memakai referensi order lama. Ini membuat order baru dan memotong saldo lagi \u2014 sama seperti mengirim OTP baru."] })],
                        ] })] }), _jsxs(Section, { id: "verifikasi", title: "Bagaimana cara memeriksa kode yang diketik pengguna?", children: [_jsx("p", { children: "Saat pengguna mengetik kode yang mereka terima, kirim kode itu ke endpoint verifikasi bersama referensi order:" }), _jsx(Endpoint, { method: "POST", path: "/orders/{reference}/verify", auth: "secret" }), _jsx(Code, { title: "Request", children: `{ "otp": "483920" }` }), _jsx(Code, { title: "200 OK \u2014 cocok", children: `{ "ok": true, "verified": true, "alreadyVerified": false,
  "order": { "status": "VERIFIED", "verifiedAt": "2026-10-20T08:16:11.004Z" } }` }), _jsx(Code, { title: "400 Bad Request \u2014 tidak cocok", children: `{ "ok": false, "verified": false, "alreadyVerified": false,
  "order": { "attempts": 1, "status": "SENT" } }` }), _jsx(Table, { head: ['Aturan', 'Keterangan'], rows: [
                            ['Sekali pakai', 'Order yang sudah VERIFIED membalas alreadyVerified: true — bukan kesalahan. Kode yang sama tidak bisa berhasil dua kali.'],
                            ['Batas percobaan', 'Setelah 5 kode salah, order dikunci menjadi FAILED. Kirim OTP baru bila pengguna terus salah.'],
                            ['Masa berlaku', '5 menit sejak dikirim. Setelah itu order menjadi EXPIRED dan verifikasi dibalas 410 otp_expired.'],
                            ['Keamanan', 'Perbandingan hash memakai timingSafeEqual, sehingga waktu respons tidak membocorkan seberapa dekat tebakan pengguna.'],
                        ] }), _jsx("p", { className: "text-[13px] text-[color:var(--ink-2)]", children: "Verifikasi bersifat opsional. Kalau aplikasi Anda punya alur sendiri, Anda tetap bisa memakai LxOTP hanya untuk mengirim dan membiarkan kode diperiksa di sisi Anda \u2014 tetapi memakai endpoint ini lebih aman karena batas percobaan dan masa berlaku ditegakkan di server kami." })] }), _jsxs(Section, { id: "gagal", title: "Apa yang terjadi kalau OTP gagal terkirim?", children: [_jsxs("p", { children: ["Saldo dipotong saat order dibuat, bukan saat pesan terkirim. Karena itu, kalau pengiriman ke WhatsApp gagal, potongan tersebut ", _jsx("b", { children: "dikembalikan penuh" }), " dan order ditutup sebagai ", _jsx("code", { children: "FAILED" }), ". Anda tidak pernah membayar untuk pesan yang tidak sampai."] }), _jsx(Table, { head: ['Kejadian', 'Yang Anda terima'], rows: [
                            ['Gateway WhatsApp sedang offline', _jsxs(_Fragment, { children: ["Permintaan dibalas ", _jsx("code", { children: "502 delivery_failed" }), "; saldo kembali utuh dan tercatat sebagai ", _jsx("code", { children: "OTP_REFUND" }), " di mutasi saldo."] })],
                            ['Saldo tidak mencukupi', _jsxs(_Fragment, { children: ["Permintaan ditolak ", _jsx("code", { children: "402 insufficient_balance" }), " sebelum apa pun dipotong."] })],
                            ['Nomor tujuan tidak valid', _jsxs(_Fragment, { children: ["Permintaan ditolak ", _jsx("code", { children: "400 invalid_phone" }), "; tidak ada potongan."] })],
                            ['Pengguna tidak memasukkan kode', 'Order ditandai EXPIRED saat verifikasi dicoba setelah lewat 5 menit. OTP sudah terkirim, jadi tetap ditagih — ini pemakaian normal, bukan kegagalan.'],
                        ] }), _jsx("p", { children: "Kalau pengiriman gagal, cukup ulangi permintaannya beberapa saat kemudian. Tidak ada langkah tambahan yang perlu Anda lakukan; pengembalian dana berjalan otomatis." })] }), _jsxs(Section, { id: "status", title: "Apa arti setiap status order?", children: [_jsx(Table, { head: ['Status', 'Artinya', 'Perlu tindakan?'], rows: [
                            [_jsx("code", { children: "PENDING" }), 'Order dibuat dan saldo dipotong; pengiriman sedang berjalan.', 'Tidak — biasanya berubah dalam hitungan detik.'],
                            [_jsx("code", { children: "SENT" }), 'Pesan sudah dikirim ke WhatsApp. Menunggu pengguna memasukkan kode.', 'Tidak.'],
                            [_jsx("code", { children: "VERIFIED" }), 'Kode dimasukkan dengan benar. Status final.', 'Tidak.'],
                            [_jsx("code", { children: "EXPIRED" }), 'Lewat 5 menit tanpa verifikasi. Status final.', 'Kirim OTP baru bila perlu.'],
                            [_jsx("code", { children: "FAILED" }), 'Pengiriman gagal (saldo sudah dikembalikan) atau percobaan verifikasi habis.', 'Kirim OTP baru.'],
                        ] }), _jsxs("p", { children: ["Riwayat 25 order terakhir tampil di tab ", _jsx("b", { children: "Order" }), "; lewat API gunakan ", _jsx("code", { children: "GET /orders?limit=50&offset=0" }), "."] })] }), _jsxs(Section, { id: "apikey", title: "Di mana API key saya, dan apa yang harus dilakukan kalau bocor?", children: [_jsx("p", { children: "API key hanya ditampilkan sekali, yaitu saat akun dibuat atau saat Anda memutarnya. Setelah itu dashboard hanya menampilkan 4 karakter terakhir sebagai penanda." }), _jsx(Table, { head: ['Pertanyaan', 'Jawaban'], rows: [
                            ['Saya lupa API key', _jsxs(_Fragment, { children: ["Buka dashboard lalu tekan ", _jsx("b", { children: "Putar API key" }), ". Key baru langsung ditampilkan. Key lama otomatis berhenti berlaku saat itu juga."] })],
                            ['Apakah key bisa dilihat lagi?', 'Tidak. Karena itu simpan di tempat aman, misalnya password manager atau environment variable server Anda.'],
                            ['Di mana key boleh dipakai?', 'Hanya di server Anda. Jangan menaruhnya di kode JavaScript frontend, aplikasi mobile, atau repositori publik.'],
                            ['Bagaimana kalau key bocor?', 'Segera putar key dari dashboard. Setelah diputar, key lama tidak bisa dipakai lagi oleh siapa pun.'],
                            ['Apakah ada key terpisah untuk uji coba?', 'Tidak. Untuk pengujian, buat akun kedua dengan nomor WhatsApp berbeda; saldonya terpisah dari akun produksi.'],
                        ] }), _jsx("p", { className: "text-[13px] text-[color:var(--ink-2)]", children: "Webhook memakai rahasia sendiri yang terpisah dari API key. Lihat bagian berikutnya." })] }), _jsxs(Section, { id: "webhook", title: "Bisakah aplikasi saya diberi tahu otomatis saat OTP terkirim atau top-up dibayar?", children: [_jsxs("p", { children: ["Bisa. Isi ", _jsx("b", { children: "URL webhook" }), " di tab ", _jsx("b", { children: "Pengaturan" }), ", lalu kami akan mengirim POST JSON ke URL tersebut setiap kali sebuah order OTP terkirim dan setiap kali top-up dibayar. Aplikasi Anda tidak perlu menanyakan status berulang kali."] }), _jsx(Table, { head: ['Event', 'Kapan dikirim'], rows: [
                            [_jsx("code", { children: "otp.sent" }), 'OTP berhasil dikirim ke WhatsApp.'],
                            [_jsx("code", { children: "topup.paid" }), 'Top-up dikonfirmasi dan saldo bertambah.'],
                        ] }), _jsxs("p", { children: ["Setiap permintaan membawa tanda tangan pada header ", _jsx("code", { children: "X-Otp-Signature" }), ":"] }), _jsx(Code, { children: `X-Otp-Signature: sha256_hex(webhookSecret + "." + rawBody)` }), _jsx(Table, { head: ['Pertanyaan', 'Jawaban'], rows: [
                            ['Apakah webhook diulang kalau server saya mati?', 'Ya. Setiap event dikirim sampai 3 kali — balasan non-2xx atau koneksi gagal diulang setelah 1,5 detik, lalu setelah 3 detik. Kalau ketiganya gagal, kami berhenti mencoba; status tetap bisa dibaca lewat API.'],
                            ['Bisakah event yang sama datang dua kali?', 'Bisa. Gunakan reference sebagai kunci idempoten di sisi Anda.'],
                            ['Bagaimana memverifikasi tanda tangan?', 'Hitung ulang dari body mentah, bukan dari JSON yang sudah di-parse, lalu bandingkan dengan aman. Contoh kodenya ada di dokumentasi API bagian Webhook.'],
                            ['Saya belum punya webhook secret', _jsxs(_Fragment, { children: ["Rahasia ini dibuat oleh admin. Hubungi kami untuk mengaktifkannya. Selama belum ada, webhook tetap dikirim tetapi tanpa header ", _jsx("code", { children: "X-Otp-Signature" }), " \u2014 jangan memprosesnya sebagai tepercaya."] })],
                        ] })] }), _jsxs(Section, { id: "batas", title: "Apa saja batas dan aturannya?", children: [_jsx(Table, { head: ['Aturan', 'Nilai'], rows: [
                            ['Top-up minimum', 'Rp10.000'],
                            ['Top-up maksimum', 'Rp20.000.000 per transaksi'],
                            ['Masa berlaku QRIS top-up', '60 menit'],
                            ['Nomor tujuan per permintaan', '1 nomor'],
                            ['Masa berlaku kode OTP', '5 menit'],
                            ['Percobaan verifikasi', '5 kali, lalu order dikunci'],
                            ['Laju permintaan API', '120 permintaan per menit per alamat IP'],
                            ['Diskon akun maksimum', '60%, tidak pernah di bawah harga modal'],
                        ] }), _jsxs("p", { className: "text-[13px] text-[color:var(--ink-2)]", children: ["Nominal selalu dalam rupiah bulat dan waktu dalam ISO-8601 UTC. Kode error lengkap ada di", _jsx("a", { href: "/docs/otp#error", className: "link", children: " dokumentasi API" }), "."] })] }), _jsxs(Section, { id: "masalah", title: "Masalah umum dan solusinya", children: [_jsx(Table, { head: ['Gejala', 'Penyebab', 'Solusi'], rows: [
                            [_jsx("code", { children: "401 unauthorized" }), 'API key salah, sudah diputar, atau tidak terkirim.', 'Salin ulang key dari dashboard; pastikan header berbentuk Authorization: Bearer otpk_live_…'],
                            [_jsx("code", { children: "402 insufficient_balance" }), 'Saldo tidak cukup untuk order tersebut.', 'Lakukan top-up lebih dulu.'],
                            [_jsx("code", { children: "502 delivery_failed" }), 'Gateway WhatsApp sedang tidak bisa dihubungi.', 'Saldo sudah dikembalikan. Coba lagi beberapa saat lagi.'],
                            [_jsx("code", { children: "410 otp_expired" }), 'Pengguna terlambat memasukkan kode.', 'Kirim OTP baru.'],
                            [_jsx("code", { children: "409 order_not_verifiable" }), 'Order sudah EXPIRED atau FAILED.', 'Kirim OTP baru.'],
                            [_jsx("code", { children: "400 invalid_phone" }), 'Format nomor tidak dikenali.', 'Pakai 08…, 8…, atau 62… tanpa spasi dan tanda baca.'],
                            ['Saldo belum bertambah setelah membayar', 'Konfirmasi pembayaran masih manual.', 'Tunggu beberapa menit, lalu hubungi kami dengan referensi otpt_… — jangan membuat top-up kedua.'],
                            ['Dashboard menampilkan formulir pendaftaran terus', 'Akun OTP belum terdaftar, atau sesi login Anda sudah berakhir.', 'Masuk lewat halaman akun, lalu isi formulir pendaftaran sekali — setelah itu dashboard terbuka.'],
                            ['Kode tidak diterima pengguna', 'Nomor salah, atau pengguna memblokir pengirim.', 'Periksa nomor tujuan, lalu coba resend-otp.'],
                        ] }), _jsxs("p", { children: ["Masih ada yang belum terjawab? Hubungi kami di", ' ', _jsxs("a", { className: "link", target: "_blank", rel: "noreferrer", href: `https://wa.me/${csWhatsapp}`, children: ["WhatsApp ", localPhone(csWhatsapp)] }), ' ', "dan sertakan referensi order (", _jsx("code", { children: "otpo_\u2026" }), ") atau top-up (", _jsx("code", { children: "otpt_\u2026" }), ") yang bermasalah."] })] })] }));
}
