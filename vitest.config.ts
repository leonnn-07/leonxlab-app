import { defineConfig } from 'vitest/config';
import type { Plugin } from 'vite';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

const preferApiTypeScriptSources: Plugin = {
  name: 'prefer-api-typescript-sources',
  enforce: 'pre',
  resolveId(source, importer) {
    if (!importer || !source.startsWith('.') || !source.endsWith('.js')) return null;
    if (!importer.replace(/\\/g, '/').includes('/apps/api/src/')) return null;
    const candidate = path.resolve(path.dirname(importer), `${source.slice(0, -3)}.ts`);
    return fs.existsSync(candidate) ? candidate : null;
  },
};

export default defineConfig({
  plugins: [preferApiTypeScriptSources],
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
