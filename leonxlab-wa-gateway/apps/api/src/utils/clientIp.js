export function clientIp(req) {
    const cloudflareIp = req.get('cf-connecting-ip')?.trim();
    return cloudflareIp || req.ip || '';
}
