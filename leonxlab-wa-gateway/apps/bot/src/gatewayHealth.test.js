import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createGatewayHealthRouter } from './gatewayHealth.js';

describe('gateway health endpoints', () => {
  let server;
  let base;
  let state = { ready: false, connectionState: 'waiting-for-lease' };

  beforeAll(async () => {
    const app = express();
    app.use(createGatewayHealthRouter(() => state));
    server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    base = `http://127.0.0.1:${server.address().port}`;
  });

  afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it('keeps liveness healthy while waiting for the session lease', async () => {
    const response = await fetch(`${base}/healthz`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, connectionState: 'waiting-for-lease' });
  });

  it('reports standby until WhatsApp is open', async () => {
    const response = await fetch(`${base}/readyz`);
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ ok: false, message: 'gateway standby' });
  });

  it('becomes ready only after the socket is open', async () => {
    state = { ready: true, connectionState: 'open' };
    const response = await fetch(`${base}/readyz`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, connectionState: 'open' });
  });
});
