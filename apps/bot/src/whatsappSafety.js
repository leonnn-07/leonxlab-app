export function normalizeWA(raw) {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('62')) return digits;
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  return `62${digits}`;
}

export function getAllowedSendTargets(ownerNumber, extraNumbers = '') {
  const allow = new Set();
  const owner = normalizeWA(ownerNumber);
  if (owner) allow.add(owner);

  for (const item of String(extraNumbers || '').split(',')) {
    const normalized = normalizeWA(item);
    if (normalized) allow.add(normalized);
  }

  return allow;
}

export function isAllowedSendTarget(number, ownerNumber, extraNumbers = '') {
  const target = normalizeWA(number);
  if (!target) return false;
  return getAllowedSendTargets(ownerNumber, extraNumbers).has(target);
}
