import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import httpProxy from 'http-proxy';

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const publicPort = Number(process.env.PORT || 5000);
const apiPort = Number(process.env.INTERNAL_API_PORT || 3002);
const gatewayUrl = (process.env.WA_GATEWAY_URL || 'https://lma1s-wa.leonxlab.com').replace(/\/+$/, '');
const webRoot = path.join(rootDir, 'apps', 'web', 'dist');
const proxy = httpProxy.createProxyServer({ changeOrigin: true, xfwd: true });
const internalApiSecret = process.env.WA_GATEWAY_TOKEN || process.env.INTERNAL_API_SECRET || randomBytes(32).toString('hex');
const children = [];
let shuttingDown = false;
let shutdownPromise = null;

function startChild(name, command, args, env) {
  const child = spawn(command, args, { cwd: rootDir, env: { ...process.env, ...env }, stdio: 'inherit' });
  children.push({ name, child });
  child.on('exit', (code, signal) => {
    console.error(`[heroku] ${name} child exited: ${command} code=${code} signal=${signal}`);
    if (!shuttingDown) {
      setTimeout(() => startChild(name, command, args, env), 2000).unref();
    }
  });
  return child;
}

startChild('api', process.execPath, [path.join(rootDir, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'apps/api/src/index.ts'], {
  PORT: String(apiPort),
  INTERNAL_API_SECRET: internalApiSecret,
  WA_GATEWAY_URL: gatewayUrl,
  WA_GATEWAY_TOKEN: process.env.WA_GATEWAY_TOKEN || '',
  WA_GATEWAY_ADMIN_TOKEN: process.env.WA_GATEWAY_ADMIN_TOKEN || '',
  BOT_API_BASE_URL: gatewayUrl,
  BOT_API_BASE: gatewayUrl,
  APP_URL: process.env.APP_URL || (process.env.NODE_ENV === 'production' ? 'https://leonxlab.app' : `http://localhost:${publicPort}`),
});

const app = express();
app.get('/health', async (_req, res) => {
  const apiReady = await new Promise((resolve) => {
    const request = http.get(`http://127.0.0.1:${apiPort}/health`, (response) => {
      response.resume();
      resolve(response.statusCode === 200);
    });
    request.on('error', () => resolve(false));
    request.setTimeout(1000, () => { request.destroy(); resolve(false); });
  });
  return res.status(apiReady ? 200 : 503).json({ ok: apiReady, service: 'leonxlab-app', apiReady });
});
app.use((req, res, next) => {
  if (/^\/api\/otp(?:\/|$)/.test(req.path)) {
    res.setHeader('Deprecation', 'true');
    res.setHeader('Link', '<https://lma1s-wa.leonxlab.com/api/otp/v1>; rel="successor-version"');
    proxy.web(req, res, { target: gatewayUrl }, (error) => {
      if (!res.headersSent) res.status(502).json({ ok: false, error: 'gateway_unavailable', message: 'Layanan OTP sedang tidak tersedia.' });
      console.error('[heroku] LxOTP gateway proxy error:', error.message);
    });
    return;
  }
  if (req.path === '/bot/status') {
    proxy.web(req, res, { target: `http://127.0.0.1:${apiPort}` }, (error) => {
      if (!res.headersSent) res.status(503).json({ ok: false, ready: false, message: 'WhatsApp sedang tidak tersedia.' });
      console.error('[heroku] WhatsApp status proxy error:', error.message);
    });
    return;
  }
  if (req.url.startsWith('/bot/')) return res.status(404).json({ error: 'Not found' });
  if (req.url.startsWith('/api/') || req.url.startsWith('/uploads/')) {
    proxy.web(req, res, { target: `http://127.0.0.1:${apiPort}` }, (error) => {
      if (!res.headersSent) res.status(502).json({ error: 'Internal service unavailable' });
      console.error('[heroku] proxy error:', error.message);
    });
    return;
  }
  next();
});
app.use(express.static(webRoot));
app.get('*', (_req, res) => res.sendFile(path.join(webRoot, 'index.html')));

const server = app.listen(publicPort, '0.0.0.0', () => {
  console.log(`[heroku] LeonXLab single app listening on ${publicPort}`);
});

function shutdown(signal) {
  if (shutdownPromise) return shutdownPromise;
  shuttingDown = true;
  console.log(`[heroku] ${signal}, shutting down services`);
  const deadline = setTimeout(() => {
    console.error('[heroku] graceful shutdown exceeded 20 seconds');
    process.exit(1);
  }, 20_000);
  shutdownPromise = (async () => {
    const childExits = children.map(({ child }) => new Promise((resolve) => {
      if (child.exitCode !== null || child.signalCode !== null) return resolve();
      child.once('close', resolve);
      child.kill('SIGTERM');
    }));
    const serverClosed = new Promise((resolve) => server.close(resolve));
    await Promise.all([serverClosed, ...childExits]);
    clearTimeout(deadline);
    process.exit(0);
  })();
  return shutdownPromise;
}
process.on('SIGTERM', () => { void shutdown('SIGTERM'); });
process.on('SIGINT', () => { void shutdown('SIGINT'); });
