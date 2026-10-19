import { Router } from 'express';
import { getDb } from '@database/connection';
import { asyncRoute } from '../middleware/auth.js';

export const downloadRoutes = Router();

downloadRoutes.get('/', asyncRoute(async (_req, res) => {
  return res.json(await getDb().all("SELECT id, name, version, platform FROM products WHERE status = 'published' ORDER BY createdAt DESC"));
}));
