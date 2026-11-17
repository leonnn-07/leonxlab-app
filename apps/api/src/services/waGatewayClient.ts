import { config } from '../config.js';

type GatewayRequestOptions = {
  method?: string;
  body?: unknown;
  admin?: boolean;
  headers?: Record<string, string>;
  timeoutMs?: number;
  retries?: number;
};

export class WaGatewayError extends Error {
  constructor(message: string, readonly status: number | null = null) {
    super(message);
    this.name = 'WaGatewayError';
  }
}

export async function requestWaGateway<T = Record<string, unknown>>(path: string, options: GatewayRequestOptions = {}): Promise<T> {
  const method = options.method || 'GET';
  const token = options.admin ? config.waGatewayAdminToken : config.waGatewayToken;
  if (!token) throw new WaGatewayError('WhatsApp sedang tidak tersedia: konfigurasi gateway belum lengkap.', 503);

  const retries = options.retries ?? (method === 'GET' ? 1 : 0);
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const response = await fetch(`${config.waGatewayUrl}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...options.headers,
        },
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        signal: AbortSignal.timeout(options.timeoutMs ?? 5000),
      });
      if (response.ok) {
        try {
          return await response.json() as T;
        } catch {
          throw new WaGatewayError('WhatsApp gateway returned an invalid response.', response.status);
        }
      }
      await response.arrayBuffer();
      const error = new WaGatewayError(
        response.status === 503 ? 'WhatsApp sedang tidak tersedia.' : `WhatsApp gateway error (HTTP ${response.status}).`,
        response.status,
      );
      if (attempt < retries && response.status >= 500) {
        await new Promise((resolve) => setTimeout(resolve, 200 * (attempt + 1)));
        lastError = error;
        continue;
      }
      throw error;
    } catch (error) {
      if (error instanceof WaGatewayError && (error.status === null || error.status < 500)) throw error;
      lastError = error;
      if (attempt < retries) {
        await new Promise((resolve) => setTimeout(resolve, 200 * (attempt + 1)));
        continue;
      }
    }
  }
  const status = lastError instanceof WaGatewayError ? lastError.status : null;
  throw new WaGatewayError('WhatsApp sedang tidak tersedia. Coba lagi beberapa saat.', status);
}
