import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTokenGuard } from './tokenAuth.js';

describe('gateway token authentication', () => {
  let server;
  let base;

  beforeAll(async () => {
    const app = express();
    app.get('/internal', createTokenGuard('a'.repeat(32)), (_req, res) => res.json({ ok: true }));
    app.get('/admin', createTokenGuard('b'.repeat(32)), (_req, res) => res.json({ ok: true }));
    server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    base = `http://127.0.0.1:${server.address().port}`;
  });

  afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it('accepts only the internal gateway bearer token', async () => {
    expect((await fetch(`${base}/internal`)).status).toBe(403);
    expect((await fetch(`${base}/internal`, { headers: { Authorization: `Bearer ${'a'.repeat(32)}` } })).status).toBe(200);
  });

  it('keeps the admin token distinct from the internal gateway token', async () => {
    expect((await fetch(`${base}/admin`, { headers: { Authorization: `Bearer ${'a'.repeat(32)}` } })).status).toBe(403);
    expect((await fetch(`${base}/admin`, { headers: { Authorization: `Bearer ${'b'.repeat(32)}` } })).status).toBe(200);
  });
});
