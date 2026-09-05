/**
 * QRIS Static → Dynamic converter
 * Implements EMVCo TLV spec + CRC16-CCITT
 * Compatible with Bank Indonesia QRIS standard
 */

// ── CRC16-CCITT (XMODEM) ─────────────────────────────────────────────────────
function crc16(data) {
  let crc = 0xFFFF;
  for (let i = 0; i < data.length; i++) {
    crc ^= data.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) : (crc << 1);
    }
    crc &= 0xFFFF;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

// ── TLV Parser ────────────────────────────────────────────────────────────────
function parseTLV(str) {
  const result = [];
  let i = 0;
  while (i < str.length - 4) {
    const tag = str.slice(i, i + 2);
    const len = parseInt(str.slice(i + 2, i + 4), 10);
    const val = str.slice(i + 4, i + 4 + len);
    result.push({ tag, len, val });
    i += 4 + len;
  }
  return result;
}

// ── Rebuild TLV to string ─────────────────────────────────────────────────────
function buildTLV(tag, value) {
  const len = String(value.length).padStart(2, '0');
  return `${tag}${len}${value}`;
}

// ── Convert static QRIS → dynamic with nominal + unique suffix ────────────────
/**
 * @param {string} staticQris  - Raw QRIS string dari stiker/gambar
 * @param {number} amount      - Nominal asli (misal 199000)
 * @param {string} uniqueSuffix - 3 digit unik untuk anti-bentrok (misal "042")
 * @returns {{ qrisString: string, finalAmount: number }}
 */
export function convertQRIS(staticQris, amount, uniqueSuffix = '000') {
  // Strip CRC (last 8 chars: "6304XXXX")
  const withoutCRC = staticQris.slice(0, -8);
  const elements = parseTLV(withoutCRC);

  let rebuilt = '';
  for (const el of elements) {
    if (el.tag === '01') {
      // Change static (11) → dynamic (12)
      rebuilt += buildTLV('01', '12');
    } else {
      rebuilt += buildTLV(el.tag, el.val);
    }
  }

  // Final amount = nominal + 3 digit suffix (misal 199000 + 042 = 199042)
  const finalAmount = Number(`${amount}`.replace(/\D/g, '')) * 1000
    ? amount  // guard
    : amount;

  // Compose: ambil 3 digit suffix, gabung ke amount
  // Format: 199000 → "199" + uniqueSuffix → total "199042"
  // Cara yang benar: amount dalam rupiah, tambah 3 digit di belakang
  // 199000 Rp → kita kirim 199.xxx dimana xxx = uniqueSuffix
  // Tapi QRIS amount field tidak pakai titik, jadi: "199" + suffix → "199042"
  // Ini bukan 199000 + 42, ini string concat: harga 199 ribu jadi 199042
  const baseStr = String(amount).replace(/000$/, ''); // "199"
  const amountStr = baseStr + uniqueSuffix; // "199042"

  rebuilt += buildTLV('54', amountStr);

  // Append CRC placeholder then calculate
  const preHash = rebuilt + '6304';
  const checksum = crc16(preHash);
  const finalQris = preHash + checksum;

  return {
    qrisString: finalQris,
    finalAmount: parseInt(amountStr, 10),
    displayAmount: formatRupiah(parseInt(amountStr, 10)),
  };
}

// ── Parse QRIS info (merchant name, city, method) ─────────────────────────────
export function parseQRIS(qrisString) {
  const withoutCRC = qrisString.slice(0, -8);
  const elements = parseTLV(withoutCRC);
  const get = (tag) => elements.find(e => e.tag === tag)?.val || '';

  return {
    method:       get('01') === '11' ? 'static' : 'dynamic',
    merchantName: get('59'),
    merchantCity: get('60'),
    currency:     get('53'),
    amount:       get('54') || null,
    country:      get('58'),
    isValid:      qrisString.length > 20,
  };
}

// ── Validate CRC ──────────────────────────────────────────────────────────────
export function validateQRIS(qrisString) {
  if (!qrisString || qrisString.length < 10) return false;
  const body     = qrisString.slice(0, -4);
  const expected = crc16(body);
  const actual   = qrisString.slice(-4).toUpperCase();
  return expected === actual;
}

// ── Format rupiah helper ──────────────────────────────────────────────────────
export function formatRupiah(n) {
  return 'Rp ' + Number(n).toLocaleString('id-ID');
}

// ── Generate unique 3-digit suffix from orderId ───────────────────────────────
// Ambil 3 angka dari orderId agar deterministik per order
export function orderSuffix(orderId = '') {
  const digits = orderId.replace(/\D/g, '').slice(-3).padStart(3, '0');
  return digits || String(Math.floor(Math.random() * 900) + 100);
}
