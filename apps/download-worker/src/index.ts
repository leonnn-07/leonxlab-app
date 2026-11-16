interface Env {
  PRIVATE_RELEASES: R2Bucket;
  DOWNLOAD_SIGNING_SECRET: string;
  API_BASE_URL: string;
}

type DownloadClaims = {
  ticketId: string;
  objectKey: string;
  fileName: string;
  ip: string;
  exp: number;
};

function decodeBase64Url(value: string) {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(normalized + '='.repeat((4 - normalized.length % 4) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function verifyToken(token: string, secret: string): Promise<DownloadClaims | null> {
  const [payload, signature, extra] = token.split('.');
  if (!payload || !signature || extra) return null;
  try {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
    const valid = await crypto.subtle.verify('HMAC', key, decodeBase64Url(signature), new TextEncoder().encode(payload));
    if (!valid) return null;
    const claims = JSON.parse(new TextDecoder().decode(decodeBase64Url(payload))) as DownloadClaims;
    if (!claims.ticketId || !claims.objectKey || !claims.fileName || typeof claims.ip !== 'string' || !Number.isInteger(claims.exp)) return null;
    return claims;
  } catch {
    return null;
  }
}

function safeFileName(name: string) {
  return name.replace(/[^\w.-]+/g, '_').replace(/^\.+/, '').slice(0, 120) || 'download';
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method !== 'GET') return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET' } });
    if (env.DOWNLOAD_SIGNING_SECRET.length < 32) return new Response('Worker is not configured', { status: 503 });
    const token = new URL(request.url).pathname.split('/').filter(Boolean).pop() || '';
    const claims = await verifyToken(token, env.DOWNLOAD_SIGNING_SECRET);
    if (!claims || claims.exp <= Math.floor(Date.now() / 1000)) return new Response('Download link expired', { status: 410 });
    if (claims.ip && request.headers.get('cf-connecting-ip') !== claims.ip) return new Response('Download link is bound to another IP', { status: 410 });

    const object = await env.PRIVATE_RELEASES.get(claims.objectKey);
    if (!object) return new Response('File not found', { status: 404 });

    const consumed = await fetch(new URL('/api/downloads/worker/consume', env.API_BASE_URL), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Download-Worker-Secret': env.DOWNLOAD_SIGNING_SECRET },
      body: JSON.stringify({ ticketId: claims.ticketId }),
    });
    if (!consumed.ok) {
      const status = consumed.status === 429 ? 429 : consumed.status === 410 ? 410 : 503;
      return new Response(status === 429 ? 'Download limit reached' : 'Download ticket is invalid or unavailable', { status });
    }

    const headers = new Headers({
      'Cache-Control': 'private, no-store, max-age=0',
      'Content-Disposition': `attachment; filename="${safeFileName(claims.fileName)}"`,
      'Content-Type': 'application/octet-stream',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'X-Robots-Tag': 'noindex, nofollow',
    });
    if (object.size) headers.set('Content-Length', String(object.size));
    return new Response(object.body, { headers });
  },
};
