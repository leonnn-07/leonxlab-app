"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const connection_1 = require("@database/connection");
const migrations_1 = require("@database/migrations");
const seed_js_1 = require("../seed.js");
async function main() {
    await (0, migrations_1.runMigrations)();
    await (0, seed_js_1.seedDefaultData)();
    const row = await (0, connection_1.getDb)().get('SELECT licenseId, compactCode, environment, status FROM licenses WHERE licenseId = ?', [seed_js_1.DEMO_LICENSE.licenseId]);
    console.log(row ? JSON.stringify(row, null, 2) : 'Demo license not seeded (is LICENSE_DEV_PRIVATE_KEY set?)');
    await (0, connection_1.closeDatabase)();
}
void main();
