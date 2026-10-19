"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.downloadRoutes = void 0;
const express_1 = require("express");
const connection_1 = require("@database/connection");
exports.downloadRoutes = (0, express_1.Router)();
exports.downloadRoutes.get('/', (_req, res) => {
    const db = (0, connection_1.getDatabase)();
    const products = db.prepare('SELECT id, name, version, platform FROM products ORDER BY createdAt DESC').all();
    return res.json(products);
});
