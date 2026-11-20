import { defineConfig } from 'vitest/config';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const rootDir = path.dirname(fileURLToPath(import.meta.url));
const preferApiTypeScriptSources = {
    name: 'prefer-api-typescript-sources',
    enforce: 'pre',
    resolveId(source, importer) {
        if (!importer || !source.startsWith('.') || !source.endsWith('.js'))
            return null;
        const importerPath = importer.split('?')[0];
        const normalizedImporter = importerPath.replace(/\\/g, '/');
        if (!normalizedImporter.includes('/apps/api/src/') && !normalizedImporter.includes('/packages/database/src/'))
            return null;
        const javascriptSource = path.resolve(path.dirname(importerPath), source);
        if (importer.includes('?runtime') && fs.existsSync(javascriptSource))
            return null;
        const candidate = path.resolve(path.dirname(importerPath), `${source.slice(0, -3)}.ts`);
        return fs.existsSync(candidate) ? candidate : null;
    },
};
export default defineConfig({
    plugins: [preferApiTypeScriptSources],
    resolve: {
        alias: {
            '@database/migrations': path.resolve(rootDir, 'packages/database/src/migrations.ts'),
            '@database/connection': path.resolve(rootDir, 'packages/database/src/connection.ts'),
            '@shared': path.resolve(rootDir, 'packages/shared/src'),
            '@database': path.resolve(rootDir, 'packages/database/src'),
            '@api': path.resolve(rootDir, 'apps/api/src'),
        },
    },
    test: {
        environment: 'node',
        globals: true,
        include: ['apps/**/*.test.ts', 'packages/**/*.test.ts'],
        exclude: ['**/node_modules/**', '**/dist/**', 'apps/license-manager/**'],
        testTimeout: 30_000,
    },
});
