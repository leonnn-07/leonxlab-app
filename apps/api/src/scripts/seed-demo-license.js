import { closeDatabase, getDb } from '@database/connection';
import { runMigrations } from '@database/migrations';
import { DEMO_LICENSE, seedDefaultData } from '../seed.js';
async function main() {
    await runMigrations();
    await seedDefaultData();
    const row = await getDb().get('SELECT licenseId, compactCode, environment, status FROM licenses WHERE licenseId = ?', [DEMO_LICENSE.licenseId]);
    console.log(row ? JSON.stringify(row, null, 2) : 'Demo license not seeded (is LICENSE_DEV_PRIVATE_KEY set?)');
    await closeDatabase();
}
void main();
