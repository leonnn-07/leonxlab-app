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
const config_js_2 = require("./routes/config.js");
const paymentPollingService_js_1 = require("./services/paymentPollingService.js");
const node_path_1 = __importDefault(require("node:path"));
const app = (0, express_1.default)();
app.use((0, helmet_1.default)({
    contentSecurityPolicy: false,
}));
app.use((0, cors_1.default)({
    origin: true,
    credentials: true,
}));
app.use(express_1.default.json({ limit: '2mb' }));
const paymentProofsDir = node_path_1.default.resolve(process.cwd(), 'data', 'payment-proofs');
app.use('/uploads/payment-proofs', express_1.default.static(paymentProofsDir));
app.use('/uploads', express_1.default.static(paymentProofsDir));
app.use((0, cookie_parser_1.default)());
app.use((0, express_rate_limit_1.default)({ windowMs: 60 * 1000, max: 200 }));
(0, migrations_1.runMigrations)();
try {
    (0, seed_js_1.seedDefaultData)();
}
catch (error) {
    console.error('[seed] Failed to seed default products:', error);
}
(0, paymentPollingService_js_1.startPaymentPolling)();
app.get('/health', (_, res) => res.json({ ok: true }));
app.use('/api/auth', auth_js_1.authRoutes);
app.use('/api/products', products_js_1.productRoutes);
app.use('/api/licenses', licenses_js_1.licenseRoutes);
app.use('/api/orders', orders_js_1.orderRoutes);
app.use('/api/admin', admin_js_1.adminRoutes);
app.use('/api/customers', customers_js_1.customerRoutes);
app.use('/api/downloads', downloads_js_1.downloadRoutes);
app.use('/api/config', config_js_2.configRoutes);
app.use((error, _req, res, _next) => {
    console.error('[api] unhandled request error:', error);
    return res.status(500).json({ ok: false, error: 'Internal server error' });
});
app.listen(config_js_1.config.port, () => {
    console.log(`LeonXLab API running on http://localhost:${config_js_1.config.port}`);
});
