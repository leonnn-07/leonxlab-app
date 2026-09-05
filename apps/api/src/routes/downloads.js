import { Router } from 'express';
import { getDatabase } from '@database/connection';
export const downloadRoutes = Router();
downloadRoutes.get('/', (_req, res) => {
    const db = getDatabase();
    const products = db.prepare('SELECT id, name, version, platform FROM products ORDER BY createdAt DESC').all();
    return res.json(products);
});
