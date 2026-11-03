import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
const apiPort = Number(process.env.API_PORT || 3002);
const botPort = Number(process.env.BOT_PORT || 4002);
const webPort = Number(process.env.PORT || 5175);
export default defineConfig({
    root: __dirname,
    envDir: path.resolve(__dirname, '../..'),
    plugins: [react()],
    resolve: {
        // Prefer TS sources over the checked-in `.js` twins, which are stale compiled
        // output for the API runtime and would otherwise shadow the real components.
        extensions: ['.mjs', '.ts', '.tsx', '.jsx', '.js', '.mts', '.json'],
        alias: {
            '@': path.resolve(__dirname, './src'),
            '@shared': path.resolve(__dirname, '../../packages/shared/src'),
        },
    },
    server: {
        port: webPort,
        proxy: {
            '/api': {
                target: `http://localhost:${apiPort}`,
                changeOrigin: true,
            },
            '/uploads': {
                target: `http://localhost:${apiPort}`,
                changeOrigin: true,
            },
            '/bot': {
                target: `http://localhost:${botPort}`,
                changeOrigin: true,
            },
        },
    },
    build: {
        outDir: path.resolve(__dirname, 'dist'),
        emptyOutDir: true,
    },
});
