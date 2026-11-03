"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.authService = void 0;
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const zod_1 = require("zod");
const connection_1 = require("@database/connection");
const config_js_1 = require("../config.js");
const LoginSchema = zod_1.z.object({
    email: zod_1.z.string().email(),
    password: zod_1.z.string().min(6),
});
exports.authService = {
    async login(input) {
        const parsed = LoginSchema.safeParse(input);
        if (!parsed.success) {
            return { ok: false, message: 'Invalid credentials' };
        }
        const db = (0, connection_1.getDatabase)();
        const user = db.prepare('SELECT * FROM users WHERE email = ?').get(parsed.data.email);
        if (!user)
            return { ok: false, message: 'Invalid credentials' };
        const valid = await bcryptjs_1.default.compare(parsed.data.password, user.passwordHash);
        if (!valid)
            return { ok: false, message: 'Invalid credentials' };
        const token = jsonwebtoken_1.default.sign({ sub: user.id, role: user.role, email: user.email }, config_js_1.config.jwtSecret, { expiresIn: '8h' });
        return { ok: true, token, user: { id: user.id, email: user.email, name: user.name, role: user.role } };
    },
};
