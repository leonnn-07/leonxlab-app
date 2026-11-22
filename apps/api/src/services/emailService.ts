import nodemailer, { type Transporter } from 'nodemailer';
import PDFDocument from 'pdfkit';
import { config } from '../config.js';

/**
 * Transactional email via Resend SMTP (nodemailer). Addresses:
 *  - OTP codes:        OTP LeonXLab <otp@id.leonxlab.com>
 *  - Invoices/notifs:  Notification LeonXLab <notification@id.leonxlab.com>
 * Everything is best-effort: callers receive {ok:false} on failure and must not break the
 * user flow (email is the backup channel for OTP and a convenience for invoices).
 */

type SendResult = { ok: boolean; messageId?: string; error?: string };

let transporter: Transporter | null = null;

function getTransporter(): Transporter | null {
  if (!config.smtpHost || !config.smtpUser || !config.smtpPass) return null;
  transporter ??= nodemailer.createTransport({
    host: config.smtpHost,
    port: config.smtpPort,
    secure: config.smtpSecure,
    auth: { user: config.smtpUser, pass: config.smtpPass },
  });
  return transporter;
}

export function emailConfigured() {
  return Boolean(config.smtpHost && config.smtpUser && config.smtpPass);
}

async function send(options: { from: string; to: string; subject: string; html: string; text?: string; attachments?: { filename: string; content: Buffer }[] }): Promise<SendResult> {
  const mailer = getTransporter();
  if (!mailer) return { ok: false, error: 'email_not_configured' };
  try {
    const info = await mailer.sendMail({
      from: options.from,
      to: options.to,
      subject: options.subject,
      html: options.html,
      text: options.text,
      attachments: options.attachments,
    });
    return { ok: true, messageId: info.messageId };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error('[email] send failed:', message);
    return { ok: false, error: message };
  }
}

const BRAND = '#005fb8';
const INK = '#1b1b1b';
const MUTED = '#5d5d5d';

function shell(title: string, bodyHtml: string, footerNote: string) {
  return `
  <div style="font-family:'Segoe UI',Arial,sans-serif;max-width:480px;margin:0 auto;padding:28px 24px;background:#ffffff;">
    <div style="display:flex;align-items:center;gap:10px;margin-bottom:20px;">
      <span style="font-size:17px;font-weight:700;color:${INK};">LeonXLab</span>
      <span style="font-size:11px;color:${MUTED};letter-spacing:0.06em;">PT LUMINOUS LEON LABS</span>
    </div>
    <div style="border:1px solid #e5e5e5;border-radius:8px;padding:24px;">
      <h2 style="margin:0 0 8px;font-size:18px;color:${INK};">${title}</h2>
      ${bodyHtml}
    </div>
    <p style="color:#8a8a8a;font-size:12px;margin-top:16px;line-height:1.5;">${footerNote}</p>
  </div>`;
}

/** The 6-digit sign-in code, sent when WhatsApp is unavailable or the user prefers email. */
export async function sendOtpEmail(to: string, otp: string) {
  const html = shell(
    'Kode verifikasi akun Anda',
    `
    <p style="color:${MUTED};font-size:14px;margin:4px 0;">Gunakan kode OTP berikut untuk melanjutkan:</p>
    <p style="font-size:32px;font-weight:700;letter-spacing:8px;text-align:center;color:${INK};margin:24px 0;">${otp}</p>
    <p style="color:${MUTED};font-size:13px;">Kode berlaku selama 5 menit. Jika Anda tidak meminta kode ini, abaikan email ini.</p>`,
    'Email ini dikirim otomatis. Jangan balas. Butuh bantuan? support@leonxlab.app — www.leonxlab.app',
  );
  return send({
    from: 'OTP LeonXLab <otp@id.leonxlab.com>',
    to,
    subject: '[LeonXLab] Kode verifikasi akun Anda',
    html,
    text: `Kode OTP LeonXLab Anda: ${otp} (berlaku 5 menit).`,
  });
}

type InvoiceInput = {
  to: string;
  customerName: string;
  orderId: string;
  productName: string;
  planLabel: string;
  amount: number;
  fee: number;
  total: number;
  payUrl: string;
  expiresAt?: string | null;
};

const rupiah = (value: number) => `Rp${Number(value || 0).toLocaleString('id-ID')}`;

/** A simple printable invoice PDF (attached to the invoice email for bookkeeping). */
async function invoicePdfBuffer(input: InvoiceInput): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 48 });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.fontSize(16).font('Helvetica-Bold').text('PT LUMINOUS LEON LABS', { continued: false });
    doc.font('Helvetica').fontSize(9).fillColor('#5d5d5d').text('www.leonxlab.app — support@leonxlab.app');
    doc.moveDown(1.5);
    doc.font('Helvetica-Bold').fontSize(20).fillColor('#1b1b1b').text('INVOICE');
    doc.font('Helvetica').fontSize(10).fillColor('#5d5d5d')
      .text(`Referensi: ${input.orderId.slice(0, 8).toUpperCase()}`)
      .text(`Tanggal: ${new Date().toLocaleDateString('id-ID', { dateStyle: 'long' })}`);
    doc.moveDown();
    doc.font('Helvetica-Bold').fontSize(11).fillColor('#1b1b1b').text(`Kepada: ${input.customerName}`);
    doc.font('Helvetica').fontSize(10).fillColor('#5d5d5d').text(input.to);
    doc.moveDown(1.5);

    const row = (label: string, value: string, bold = false) => {
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(10).fillColor('#1b1b1b').text(label, { continued: true });
      doc.text(value, { align: 'right', continued: false });
    };
    doc.moveTo(48, doc.y).lineTo(547, doc.y).lineWidth(0.5).strokeColor('#dddddd').stroke();
    doc.moveDown(0.5);
    row('Produk', input.productName);
    row('Paket', input.planLabel);
    row('Subtotal', rupiah(input.amount));
    if (input.fee > 0) row('Biaya layanan', rupiah(input.fee));
    row('Total', rupiah(input.total), true);
    doc.moveDown(0.5);
    doc.moveTo(48, doc.y).lineTo(547, doc.y).lineWidth(0.5).strokeColor('#dddddd').stroke();
    doc.moveDown();
    if (input.expiresAt) {
      doc.fontSize(10).fillColor('#5d5d5d').text(`Selesaikan pembayaran sebelum ${new Date(input.expiresAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}.`);
      doc.moveDown(0.5);
    }
    doc.font('Helvetica-Bold').fontSize(10).fillColor('#005fb8').text('Bayar online:', { continued: true }).font('Helvetica').text(input.payUrl, { link: input.payUrl });
    doc.moveDown(2);
    doc.font('Helvetica').fontSize(8).fillColor('#8a8a8a').text('Invoice ini dihasilkan otomatis oleh sistem LeonXLab. Butuh bantuan? support@leonxlab.app');
    doc.end();
  });
}

/** Order invoice: sent when the order is created, with the payment link and the item table. */
export async function sendInvoiceEmail(input: InvoiceInput) {
  const rows = [
    ['Produk', input.productName],
    ['Paket', input.planLabel],
    ['Referensi pesanan', input.orderId.slice(0, 8).toUpperCase()],
  ];
  const tableHtml = `
    <table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:14px;">
      ${rows.map(([k, v]) => `
        <tr>
          <td style="padding:8px 0;color:${MUTED};border-bottom:1px solid #f0f0f0;">${k}</td>
          <td style="padding:8px 0;text-align:right;color:${INK};border-bottom:1px solid #f0f0f0;">${v}</td>
        </tr>`).join('')}
      <tr>
        <td style="padding:8px 0;color:${MUTED};">Subtotal</td>
        <td style="padding:8px 0;text-align:right;color:${INK};">${rupiah(input.amount)}</td>
      </tr>
      ${input.fee > 0 ? `<tr><td style="padding:8px 0;color:${MUTED};">Biaya layanan</td><td style="padding:8px 0;text-align:right;color:${INK};">${rupiah(input.fee)}</td></tr>` : ''}
      <tr>
        <td style="padding:10px 0;font-weight:700;color:${INK};">Total</td>
        <td style="padding:10px 0;text-align:right;font-weight:700;color:${BRAND};">${rupiah(input.total)}</td>
      </tr>
    </table>`;
  const html = shell(
    `Invoice pesanan ${input.orderId.slice(0, 8).toUpperCase()}`,
    `
    <p style="color:${MUTED};font-size:14px;margin:4px 0;">Halo ${input.customerName},</p>
    <p style="color:${MUTED};font-size:14px;margin:4px 0 0;">Terima kasih atas pesanan Anda. Selesaikan pembayaran untuk mengaktifkan produk Anda.</p>
    ${tableHtml}
    ${input.expiresAt ? `<p style="color:${MUTED};font-size:13px;">Selesaikan pembayaran sebelum ${new Date(input.expiresAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}.</p>` : ''}
    <a href="${input.payUrl}" style="display:inline-block;background:${BRAND};color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:11px 22px;border-radius:6px;margin-top:12px;">Lihat & bayar pesanan</a>
    <p style="color:${MUTED};font-size:13px;margin-top:16px;">Atau salin tautan ini ke browser:<br><span style="color:${BRAND};word-break:break-all;">${input.payUrl}</span></p>`,
    'Invoice ini dikirim otomatis setelah pesanan dibuat. Butuh bantuan? support@leonxlab.app — www.leonxlab.app',
  );
  const pdf = await invoicePdfBuffer(input).catch(() => null);
  return send({
    from: 'Notification LeonXLab <notification@id.leonxlab.com>',
    to: input.to,
    subject: `[LeonXLab] Invoice ${input.productName} — ${rupiah(input.total)}`,
    html,
    text: `Invoice ${input.productName}: total ${rupiah(input.total)}. Bayar di ${input.payUrl}`,
    attachments: pdf ? [{ filename: `invoice-${input.orderId.slice(0, 8).toUpperCase()}.pdf`, content: pdf }] : undefined,
  });
}

/** Receipt: sent once the payment is confirmed and the license/entitlement is issued. */
export async function sendPaymentReceiptEmail(input: {
  to: string; customerName: string; orderId: string; productName: string; amount: number; compactCode?: string | null; expiresAt?: string | null;
}) {
  const expiry = input.expiresAt ? new Date(input.expiresAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : null;
  const html = shell(
    'Pembayaran diterima',
    `
    <p style="color:${MUTED};font-size:14px;margin:4px 0;">Halo ${input.customerName},</p>
    <p style="color:${MUTED};font-size:14px;margin:4px 0;">Pembayaran untuk <b style="color:${INK};">${input.productName}</b> sudah kami terima.</p>
    <table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:14px;">
      <tr><td style="padding:8px 0;color:${MUTED};">Referensi</td><td style="padding:8px 0;text-align:right;color:${INK};">${input.orderId.slice(0, 8).toUpperCase()}</td></tr>
      <tr><td style="padding:8px 0;color:${MUTED};">Total dibayar</td><td style="padding:8px 0;text-align:right;color:${INK};">${rupiah(input.amount)}</td></tr>
      ${input.compactCode ? `<tr><td style="padding:8px 0;color:${MUTED};">Kode lisensi</td><td style="padding:8px 0;text-align:right;font-weight:700;color:${BRAND};">${input.compactCode}</td></tr>` : ''}
      ${expiry ? `<tr><td style="padding:8px 0;color:${MUTED};">Berlaku hingga</td><td style="padding:8px 0;text-align:right;color:${INK};">${expiry}</td></tr>` : ''}
    </table>
    <a href="${config.appUrl}/orders/${input.orderId}" style="display:inline-block;background:${BRAND};color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:11px 22px;border-radius:6px;">Buka detail pesanan</a>`,
    'Simpan email ini sebagai bukti pembayaran. Butuh bantuan? support@leonxlab.app — www.leonxlab.app',
  );
  return send({
    from: 'Notification LeonXLab <notification@id.leonxlab.com>',
    to: input.to,
    subject: `[LeonXLab] Pembayaran diterima — ${input.productName}`,
    html,
    text: `Pembayaran ${input.productName} diterima. ${input.compactCode ? `Kode lisensi: ${input.compactCode}.` : ''} Detail: ${config.appUrl}/orders/${input.orderId}`,
  });
}

const actionButton = (href: string, label: string) =>
  `<a href="${href}" style="display:inline-block;background:${BRAND};color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:11px 22px;border-radius:6px;margin-top:12px;">${label}</a>`;

const formatDate = (iso: string) => new Date(iso).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

/** Renewal reminder for subscriptions (License Manager / ReleaseHub), 7 days and 1 day before expiry. */
export async function sendRenewalReminderEmail(input: { to: string; customerName: string; productName: string; identifier: string; expiresAt: string; daysLeft: number }) {
  const heading = input.daysLeft <= 1 ? 'Langganan Anda berakhir besok' : 'Langganan Anda segera berakhir';
  const html = shell(
    heading,
    `
    <p style="color:${MUTED};font-size:14px;margin:4px 0;">Halo ${input.customerName},</p>
    <p style="color:${MUTED};font-size:14px;margin:4px 0 0;">Langganan <b style="color:${INK};">${input.productName}</b> (${input.identifier}) akan berakhir pada <b style="color:${INK};">${formatDate(input.expiresAt)}</b>.</p>
    <p style="color:${MUTED};font-size:14px;margin:8px 0 0;">Perpanjang sekarang agar layanan tidak terputus.</p>
    ${actionButton(`${config.appUrl.replace(/\/$/, '')}/store`, 'Perpanjang di toko')}`,
    'Email pengingat dikirim otomatis. Butuh bantuan? support@leonxlab.app — www.leonxlab.app',
  );
  return send({
    from: 'Notification LeonXLab <notification@id.leonxlab.com>',
    to: input.to,
    subject: `[LeonXLab] ${heading} — ${input.productName}`,
    html,
    text: `${input.productName} (${input.identifier}) berakhir ${formatDate(input.expiresAt)}. Perpanjang: ${config.appUrl}/store`,
  });
}

/** Nudge to finish an unpaid order ~15 minutes before the payment window closes. */
export async function sendInvoiceReminderEmail(input: { to: string; orderId: string; productName: string; total: number; payUrl: string; expiresAt: string | null }) {
  const ref = input.orderId.slice(0, 8).toUpperCase();
  const html = shell(
    'Pesanan Anda menunggu pembayaran',
    `
    <p style="color:${MUTED};font-size:14px;margin:4px 0;">Pesanan <b style="color:${INK};">${input.productName}</b> (${ref}) sebesar <b style="color:${INK};">${rupiah(input.total)}</b> belum dibayar.</p>
    ${input.expiresAt ? `<p style="color:${MUTED};font-size:14px;margin:4px 0 0;">Selesaikan pembayaran sebelum ${new Date(input.expiresAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })} agar pesanan tidak kadaluarsa.</p>` : ''}
    ${actionButton(input.payUrl, 'Bayar sekarang')}`,
    'Butuh bantuan? support@leonxlab.app — www.leonxlab.app',
  );
  return send({
    from: 'Notification LeonXLab <notification@id.leonxlab.com>',
    to: input.to,
    subject: `[LeonXLab] Menunggu pembayaran — ${input.productName} (${rupiah(input.total)})`,
    html,
    text: `Pesanan ${input.productName} (${rupiah(input.total)}) menunggu pembayaran. Bayar di ${input.payUrl}`,
  });
}

/** Confirmation link proving the mailbox actually belongs to the account. */
export async function sendEmailVerificationEmail(input: { to: string; name?: string | null; verifyUrl: string }) {
  const html = shell(
    'Verifikasi alamat email Anda',
    `
    <p style="color:${MUTED};font-size:14px;margin:4px 0;">Halo ${input.name || 'pengguna'},</p>
    <p style="color:${MUTED};font-size:14px;margin:4px 0 0;">Gunakan tautan di bawah untuk memverifikasi <b style="color:${INK};">${input.to}</b> sebagai email akun LeonXLab Anda. Tautan berlaku 24 jam.</p>
    ${actionButton(input.verifyUrl, 'Verifikasi email')}
    <p style="color:${MUTED};font-size:13px;margin-top:16px;">Atau salin tautan ini ke browser:<br><span style="color:${BRAND};word-break:break-all;">${input.verifyUrl}</span></p>`,
    'Jika Anda tidak melakukan ini, abaikan email ini. Butuh bantuan? support@leonxlab.app — www.leonxlab.app',
  );
  return send({
    from: 'Notification LeonXLab <notification@id.leonxlab.com>',
    to: input.to,
    subject: '[LeonXLab] Verifikasi email Anda',
    html,
    text: `Verifikasi email akun LeonXLab Anda: ${input.verifyUrl}`,
  });
}

/** Heads-up that the account was just signed in (sent only when the source IP changed). */
export async function sendNewLoginEmail(input: { to: string; ip?: string | null; userAgent?: string | null; at: string }) {
  const html = shell(
    'Login baru ke akun Anda',
    `
    <p style="color:${MUTED};font-size:14px;margin:4px 0;">Akun dengan email <b style="color:${INK};">${input.to}</b> baru saja masuk.</p>
    <table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:14px;">
      <tr><td style="padding:8px 0;color:${MUTED};">Waktu</td><td style="padding:8px 0;text-align:right;color:${INK};">${new Date(input.at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}</td></tr>
      ${input.ip ? `<tr><td style="padding:8px 0;color:${MUTED};">Alamat IP</td><td style="padding:8px 0;text-align:right;color:${INK};font-family:monospace;">${input.ip}</td></tr>` : ''}
      ${input.userAgent ? `<tr><td style="padding:8px 0;color:${MUTED};">Perangkat</td><td style="padding:8px 0;text-align:right;color:${INK};">${String(input.userAgent).slice(0, 120)}</td></tr>` : ''}
    </table>
    <p style="color:${MUTED};font-size:13px;margin-top:8px;">Bukan Anda? Segera hubungi <a href="mailto:support@leonxlab.app" style="color:${BRAND};">support@leonxlab.app</a>.</p>`,
    'Email keamanan dikirim otomatis. Butuh bantuan? support@leonxlab.app — www.leonxlab.app',
  );
  return send({
    from: 'Notification LeonXLab <notification@id.leonxlab.com>',
    to: input.to,
    subject: '[LeonXLab] Login baru terdeteksi',
    html,
    text: `Login baru ${new Date(input.at).toLocaleString('id-ID')}${input.ip ? ` dari IP ${input.ip}` : ''}.`,
  });
}

/** Confirms the order was cancelled before payment (self-service cancellation). */
export async function sendOrderCancelledEmail(input: { to: string; orderId: string; productName: string }) {
  const ref = input.orderId.slice(0, 8).toUpperCase();
  const html = shell(
    'Pesanan dibatalkan',
    `
    <p style="color:${MUTED};font-size:14px;margin:4px 0;">Pesanan <b style="color:${INK};">${input.productName}</b> (${ref}) telah dibatalkan sebelum pembayaran, atas permintaan Anda.</p>
    <p style="color:${MUTED};font-size:14px;margin:4px 0 0;">Tidak ada dana yang tertagih. Silakan buat pesanan baru kapan pun Anda siap.</p>
    ${actionButton(`${config.appUrl.replace(/\/$/, '')}/store`, 'Buat pesanan baru')}`,
    'Butuh bantuan? support@leonxlab.app — www.leonxlab.app',
  );
  return send({
    from: 'Notification LeonXLab <notification@id.leonxlab.com>',
    to: input.to,
    subject: `[LeonXLab] Pesanan dibatalkan — ${input.productName}`,
    html,
    text: `Pesanan ${ref} dibatalkan sebelum pembayaran.`,
  });
}

/** Daily sales summary for the owner. */
export async function sendDailyDigestEmail(input: { to: string; date: string; stats: { label: string; value: string }[] }) {
  const rows = input.stats.map((stat) => `
    <tr>
      <td style="padding:8px 0;color:${MUTED};border-bottom:1px solid #f0f0f0;">${stat.label}</td>
      <td style="padding:8px 0;text-align:right;color:${INK};border-bottom:1px solid #f0f0f0;">${stat.value}</td>
    </tr>`).join('');
  const html = shell(
    'Ringkasan harian LeonXLab',
    `
    <p style="color:${MUTED};font-size:14px;margin:4px 0;">Laporan penjualan untuk ${formatDate(input.date)}:</p>
    <table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:14px;">${rows}</table>
    ${actionButton(`${config.appUrl.replace(/\/$/, '')}/admin`, 'Buka dashboard admin')}`,
    'Laporan ini dikirim otomatis setiap hari. Butuh bantuan? support@leonxlab.app — www.leonxlab.app',
  );
  return send({
    from: 'Notification LeonXLab <notification@id.leonxlab.com>',
    to: input.to,
    subject: `[LeonXLab] Ringkasan harian — ${input.date}`,
    html,
    text: `Ringkasan harian LeonXLab untuk ${input.date}.`,
  });
}

/** Owner alert: the WhatsApp gateway (primary OTP channel) is unreachable. */
export async function sendWaGatewayAlertEmail(input: { to: string; reason: string }) {
  const html = shell(
    'WhatsApp gateway tidak tersedia',
    `
    <p style="color:${MUTED};font-size:14px;margin:4px 0;">Pengiriman OTP WhatsApp gagal:</p>
    <p style="color:${INK};font-size:13px;background:#f7f9fc;border-radius:6px;padding:12px;word-break:break-word;">${String(input.reason).slice(0, 300)}</p>
    <p style="color:${MUTED};font-size:14px;margin:12px 0 0;">Sementara itu OTP otomatis difallback ke email. Periksa gateway di <span style="color:${BRAND};">${config.waGatewayUrl}</span>.</p>
    ${actionButton(`${config.appUrl.replace(/\/$/, '')}/whatsapp-setup`, 'Buka WhatsApp setup')}`,
    'Alert ini dikirim maksimal sekali per 6 jam selama gateway bermasalah.',
  );
  return send({
    from: 'Notification LeonXLab <notification@id.leonxlab.com>',
    to: input.to,
    subject: '[LeonXLab] ALERT: WhatsApp gateway down',
    html,
    text: `WhatsApp gateway down: ${input.reason}`,
  });
}
