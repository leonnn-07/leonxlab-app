import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const rootDir = path.dirname(fileURLToPath(import.meta.url));
export default defineConfig({
    resolve: {
        alias: {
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
