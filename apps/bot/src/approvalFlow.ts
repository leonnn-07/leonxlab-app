export type ApprovalCommand = {
  approved: boolean;
  orderId: string | null;
};

export function parseApprovalCommand(raw: string): ApprovalCommand {
  const text = String(raw ?? '').trim();
  if (!text) return { approved: false, orderId: null };

  const match = text.match(/\b(acc|approve|setuju|terima)\b(?:\s+([a-z0-9-]+))?/i);
  if (match) {
    return {
      approved: true,
      orderId: match[2] ? String(match[2]) : null,
    };
  }

  const rejectMatch = text.match(/\b(tolak|reject|decline)\b/i);
  if (rejectMatch) {
    return { approved: false, orderId: null };
  }

  return { approved: false, orderId: null };
}

export function buildOwnerNotification(input: {
  orderId: string;
  customerName: string;
  amount: number;
  proofUrl: string;
  productName?: string;
  orderUrl?: string;
}): string {
  const amountText = new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(input.amount || 0);

  return [
    '🧾 Pembelian Baru',
    `Order ID: ${input.orderId}`,
    `Customer: ${input.customerName}`,
    `Produk: ${input.productName || 'DonasiX3'}`,
    `Nominal: ${amountText}`,
    `Bukti pembayaran: ${input.proofUrl}`,
    input.orderUrl ? `Halaman order: ${input.orderUrl}` : '',
    '',
    'Reply: acc atau acc <orderId> untuk konfirmasi.',
  ].filter(Boolean).join('\n');
}
