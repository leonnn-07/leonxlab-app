import { timingSafeEqual } from 'node:crypto';

export function tokenMatches(supplied, expected) {
  if (!supplied || !expected) return false;
  const suppliedBytes = Buffer.from(String(supplied));
  const expectedBytes = Buffer.from(String(expected));
  return suppliedBytes.length === expectedBytes.length && timingSafeEqual(suppliedBytes, expectedBytes);
}

export function createTokenGuard(expected, { allowInternalHeader = false } = {}) {
  return (req, res, next) => {
    const authorization = req.get('authorization') || '';
    const bearer = /^Bearer\s+/i.test(authorization) ? authorization.replace(/^Bearer\s+/i, '') : '';
    const supplied = bearer || (allowInternalHeader ? req.get('x-internal-secret') || '' : '');
    if (!tokenMatches(supplied, expected)) return res.status(403).json({ ok: false, message: 'Forbidden' });
    return next();
  };
}
