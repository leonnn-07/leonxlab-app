import { Router } from 'express';
import { config } from '../config.js';

export const configRoutes = Router();

configRoutes.get('/', (_req, res) => {
  return res.json({
    botNumber: config.botNumber,
    ownerNumber: config.ownerNumber,
  });
});
