"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const helmet_1 = __importDefault(require("helmet"));
const cookie_parser_1 = __importDefault(require("cookie-parser"));
const express_rate_limit_1 = __importDefault(require("express-rate-limit"));
const migrations_1 = require("@database/migrations");
const config_js_1 = require("./config.js");
const seed_js_1 = require("./seed.js");
const auth_js_1 = require("./routes/auth.js");
const products_js_1 = require("./routes/products.js");
const licenses_js_1 = require("./routes/licenses.js");
const orders_js_1 = require("./routes/orders.js");
const admin_js_1 = require("./routes/admin.js");
const customers_js_1 = require("./routes/customers.js");
const downloads_js_1 = require("./routes/downloads.js");
const app = (0, express_1.default)();
app.use((0, helmet_1.default)({
    contentSecurityPolicy: false,
}));
app.use((0, cors_1.default)({
    origin: true,
    credentials: true,
}));
app.use(express_1.default.json({ limit: '2mb' }));
app.use((0, cookie_parser_1.default)());
app.use((0, express_rate_limit_1.default)({ windowMs: 60 * 1000, max: 200 }));
(0, migrations_1.runMigrations)();
(0, seed_js_1.seedDefaultData)();
app.get('/health', (_, res) => res.json({ ok: true }));
app.use('/api/auth', auth_js_1.authRoutes);
app.use('/api/products', products_js_1.productRoutes);
app.use('/api/licenses', licenses_js_1.licenseRoutes);
app.use('/api/orders', orders_js_1.orderRoutes);
app.use('/api/admin', admin_js_1.adminRoutes);
app.use('/api/customers', customers_js_1.customerRoutes);
app.use('/api/downloads', downloads_js_1.downloadRoutes);
app.listen(config_js_1.config.port, () => {
    console.log(`LeonXLab API running on http://localhost:${config_js_1.config.port}`);
});
