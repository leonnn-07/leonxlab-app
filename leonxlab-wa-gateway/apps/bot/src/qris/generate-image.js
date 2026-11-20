/**
 * Generate QRIS image (PNG buffer) from QRIS string
 * Uses 'qrcode' npm package
 */
import QRCode from 'qrcode';

/**
 * @param {string} qrisString
 * @returns {Promise<Buffer>} PNG buffer
 */
export async function generateQRImage(qrisString) {
  return QRCode.toBuffer(qrisString, {
    errorCorrectionLevel: 'M',
    margin: 2,
    width: 512,
    color: {
      dark: '#000000',
      light: '#FFFFFF',
    },
  });
}

/**
 * @param {string} qrisString
 * @returns {Promise<string>} base64 PNG (without data URI prefix)
 */
export async function generateQRBase64(qrisString) {
  const buf = await generateQRImage(qrisString);
  return buf.toString('base64');
}
