/**
 * DonasiX3 Input App — Firebase REST/SSE + end-to-end encryption (WebCrypto).
 * Must stay compatible with donasix3/src/electron/services/realtimeCrypto.ts and realtime.ts.
 */

export type FirebaseConfig = { apiKey: string; databaseURL: string };
export type Envelope = { v: 1; iv: string; ct: string };
export type RemoteDonation = Envelope & { ts: number; so?: number; del?: boolean; by?: string };
export type DonationPlain = { n: string; a: number; r: string; ri: string | null; t: string };

const enc = new TextEncoder();
const dec = new TextDecoder();

const b64 = (bytes: ArrayBuffer | Uint8Array) => {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = '';
  for (let i = 0; i < view.length; i += 1) binary += String.fromCharCode(view[i]);
  return btoa(binary);
};
const unb64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

export async function unwrapDataKey(wrapped: { v: number; kdf: string; iter: number; salt: string; iv: string; ct: string }, pin: string, appId: string) {
  if (!wrapped || wrapped.v !== 1 || wrapped.kdf !== 'pbkdf2-sha256') throw new Error('Format kunci tidak dikenal');
  const base = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveKey']);
  const kek = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: unb64(wrapped.salt), iterations: Math.min(wrapped.iter, 2_000_000), hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['decrypt'],
  );
  let raw: ArrayBuffer;
  try {
    raw = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(wrapped.iv), additionalData: enc.encode(`dx3:key:${appId}`) }, kek, unb64(wrapped.ct));
  } catch {
    throw new Error('PIN tidak cocok dengan kunci event');
  }
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export const aadFor = (appId: string, collection: string, id: string) => `dx3:${appId}:${collection}:${id}`;

export async function encryptRecord(key: CryptoKey, aad: string, value: unknown): Promise<Envelope> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(aad) }, key, enc.encode(JSON.stringify(value)));
  return { v: 1, iv: b64(iv), ct: b64(ct) };
}

export async function decryptRecord<T>(key: CryptoKey, aad: string, envelope: Envelope): Promise<T> {
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(envelope.iv), additionalData: enc.encode(aad) }, key, unb64(envelope.ct));
  return JSON.parse(dec.decode(plain)) as T;
}

export function newId(prefix = 'd') {
  const random = Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}${Date.now().toString(36)}${random}`;
}

export function normalizeKey(value: string) {
  return value.normalize('NFKC').trim().replace(/\s+/g, ' ').toUpperCase();
}

export function parseAmount(raw: string): number | null {
  let text = raw.trim().toLowerCase().replace(/^rp\.?/, '').replace(/\s+/g, '');
  if (!text) return null;
  let multiplier = 1;
  const suffix = text.match(/(rb|ribu|k|jt|juta)$/);
  if (suffix) {
    multiplier = suffix[1].startsWith('j') ? 1e6 : 1e3;
    text = text.slice(0, -suffix[1].length);
  }
  if (!/^[0-9.,]+$/.test(text)) return null;
  const parts = text.split(/[.,]/);
  const tail = parts[parts.length - 1];
  const value = parts.length === 2 && (tail.length !== 3 || multiplier > 1) ? Number(`${parts[0]}.${tail}`) : Number(parts.join(''));
  const amount = Math.round(value * multiplier);
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

/** Firebase Auth session that refreshes its ID token before it expires. */
export class FirebaseSession {
  private idToken = '';
  private refreshToken = '';
  private expiresAt = 0;

  constructor(readonly config: FirebaseConfig) {}

  async signIn(customToken: string) {
    const response = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${encodeURIComponent(this.config.apiKey)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: customToken, returnSecureToken: true }),
    });
    const body = await response.json();
    if (!response.ok) throw new Error(body?.error?.message || 'Login realtime gagal');
    this.idToken = body.idToken;
    this.refreshToken = body.refreshToken;
    this.expiresAt = Date.now() + Number(body.expiresIn || 3600) * 1000;
  }

  async token() {
    if (Date.now() > this.expiresAt - 5 * 60_000) {
      const response = await fetch(`https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(this.config.apiKey)}`, {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: this.refreshToken }).toString(),
      });
      const body = await response.json();
      if (!response.ok) throw new Error('Sesi realtime berakhir, masuk ulang dengan PIN');
      this.idToken = body.id_token;
      this.refreshToken = body.refresh_token;
      this.expiresAt = Date.now() + Number(body.expires_in || 3600) * 1000;
    }
    return this.idToken;
  }

  async url(path: string) {
    return `${this.config.databaseURL.replace(/\/$/, '')}/${path}.json?auth=${encodeURIComponent(await this.token())}`;
  }

  async request<T>(method: 'GET' | 'PUT' | 'PATCH', path: string, body?: unknown): Promise<T> {
    const response = await fetch(await this.url(path), { method, headers: body === undefined ? undefined : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await response.text();
    if (!response.ok) throw new Error(response.status === 401 ? 'Akses ditolak (PIN diganti?). Masuk ulang.' : `Gagal menyimpan (HTTP ${response.status})`);
    return (text ? JSON.parse(text) : null) as T;
  }

  /** Streams a location; reconnects with a fresh token when Firebase revokes the stream. */
  stream(path: string, onEvent: (event: 'put' | 'patch', path: string, data: unknown) => void, onState: (ok: boolean) => void) {
    let source: EventSource | null = null;
    let closed = false;
    let retry = 1000;
    const open = async () => {
      if (closed) return;
      try {
        source = new EventSource(await this.url(path));
      } catch {
        window.setTimeout(open, retry);
        return;
      }
      const handle = (type: 'put' | 'patch') => (event: MessageEvent) => {
        retry = 1000;
        onState(true);
        const payload = JSON.parse(event.data);
        onEvent(type, payload.path, payload.data);
      };
      source.addEventListener('put', handle('put') as EventListener);
      source.addEventListener('patch', handle('patch') as EventListener);
      source.addEventListener('auth_revoked', () => { source?.close(); void open(); });
      source.addEventListener('cancel', () => { source?.close(); onState(false); });
      source.onerror = () => {
        onState(false);
        source?.close();
        if (!closed) window.setTimeout(() => void open(), retry);
        retry = Math.min(15_000, retry * 2);
      };
    };
    void open();
    return () => { closed = true; source?.close(); };
  }
}
