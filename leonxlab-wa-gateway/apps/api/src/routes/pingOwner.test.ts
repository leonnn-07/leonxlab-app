import express from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPingOwnerRouter } from './pingOwner.js';

const servers: ReturnType<ReturnType<typeof express>['listen']>[] = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  })));
});

async function request(
  env: NodeJS.ProcessEnv,
  options: { headers?: Record<string, string>; apiKey?: string; fetchImpl?: typeof fetch } = {},
) {
  const app = express();
  app.use('/api/ping-owner', createPingOwnerRouter({
    env,
    botBaseUrl: 'http://bot.test',
    internalSecret: 'internal-secret',
    fetchImpl: options.fetchImpl,
  }));
  const server = app.listen(0);
  servers.push(server);
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Test server did not start');
  return fetch(`http://127.0.0.1:${address.port}/api/ping-owner`, {
    headers: {
      ...(options.apiKey ? { 'x-api-key': options.apiKey } : {}),
      ...(options.headers || {}),
    },
  });
}

describe('GET /api/ping-owner', () => {
  it('authenticates and sends the configured ping to the owner via the internal bot endpoint', async () => {
    const fetchImpl = vi.fn(async () => new Response('{}', { status: 200 }));
    const response = await request(
      { API_KEY: 'cron-secret', OWNER_NUMBER: '081234567890' },
      { apiKey: 'cron-secret', fetchImpl },
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, sent: true });
    expect(fetchImpl).toHaveBeenCalledWith('http://bot.test/bot/send', expect.objectContaining({
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer internal-secret' },
      body: JSON.stringify({ jid: '6281234567890@s.whatsapp.net', text: 'Ping! Gateway aktif & sesi terjaga.' }),
      signal: expect.any(AbortSignal),
    }));
  });

  it('rejects invalid keys without contacting the WhatsApp gateway', async () => {
    const fetchImpl = vi.fn();
    const response = await request(
      { API_KEY: 'cron-secret', OWNER_NUMBER: '6281234567890' },
      { apiKey: 'wrong-key', fetchImpl },
    );

    expect(response.status).toBe(401);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('reports missing configuration and gateway failures explicitly', async () => {
    const missingKey = await request({ OWNER_NUMBER: '6281234567890' });
    expect(missingKey.status).toBe(503);

    const unavailable = await request(
      { API_KEY: 'cron-secret', OWNER_NUMBER: '6281234567890' },
      {
        apiKey: 'cron-secret',
        fetchImpl: vi.fn(async () => new Response('{}', { status: 503 })),
      },
    );
    expect(unavailable.status).toBe(503);
  });
});
