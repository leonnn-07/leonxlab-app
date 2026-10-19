"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.adminRoutes = void 0;
const express_1 = require("express");
const connection_1 = require("@database/connection");
exports.adminRoutes = (0, express_1.Router)();
exports.adminRoutes.get('/overview', (_req, res) => {
    const db = (0, connection_1.getDatabase)();
    const totals = {
        customers: db.prepare('SELECT COUNT(*) AS count FROM customers').get(),
        orders: db.prepare('SELECT COUNT(*) AS count FROM orders').get(),
        products: db.prepare('SELECT COUNT(*) AS count FROM products').get(),
        activeLicenses: db.prepare('SELECT COUNT(*) AS count FROM licenses WHERE status = ?').get('active'),
        revokedLicenses: db.prepare('SELECT COUNT(*) AS count FROM licenses WHERE status = ?').get('revoked'),
        totalRevenue: db.prepare('SELECT COALESCE(SUM(total), 0) AS total FROM orders WHERE status = ?').get('PAID'),
    };
    res.json({
        totalCustomers: totals.customers.count,
        totalOrders: totals.orders.count,
        totalProducts: totals.products.count,
        activeLicenses: totals.activeLicenses.count,
        revokedLicenses: totals.revokedLicenses.count,
        revenue: totals.totalRevenue.total,
    });
});
