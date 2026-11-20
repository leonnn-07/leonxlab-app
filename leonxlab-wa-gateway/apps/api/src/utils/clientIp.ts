import type { Request } from 'express';

export function clientIp(req: Request) {
  const cloudflareIp = req.get('cf-connecting-ip')?.trim();
  return cloudflareIp || req.ip || '';
}
