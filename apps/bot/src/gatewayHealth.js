import { Router } from 'express';

export function createGatewayHealthRouter(getState) {
  const router = Router();
  router.get('/healthz', (_req, res) => {
    const state = getState();
    return res.json({ ok: true, connectionState: state.connectionState });
  });
  router.get('/readyz', (_req, res) => {
    const state = getState();
    return res.status(state.ready ? 200 : 503).json({
      ok: Boolean(state.ready),
      connectionState: state.connectionState,
      ...(state.ready ? {} : { message: 'gateway standby' }),
    });
  });
  return router;
}
