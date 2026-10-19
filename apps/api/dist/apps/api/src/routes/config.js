"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.configRoutes = void 0;
const express_1 = require("express");
const config_js_1 = require("../config.js");
exports.configRoutes = (0, express_1.Router)();
exports.configRoutes.get('/', (_req, res) => {
    return res.json({
        botNumber: config_js_1.config.botNumber,
        ownerNumber: config_js_1.config.ownerNumber,
    });
});
