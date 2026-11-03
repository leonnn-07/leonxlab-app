"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.runKeepAlive = runKeepAlive;
exports.startKeepAlive = startKeepAlive;
exports.getKeepAliveStatus = getKeepAliveStatus;
const connection_1 = require("@database/connection");
const config_js_1 = require("../config.js");
/**
 * Supabase pauses free projects after a period without activity. Once a day (and whenever the
 * public keep-alive endpoint is hit by the GitHub Actions schedule) we touch both the database
 * and the Supabase REST gateway, and record the result.
 */
let timer = null;
let lastRun = null;
async function runKeepAlive(reason) {
    const at = new Date().toISOString();
    let database = false;
    let rest = null;
    let error;
    try {
        const db = (0, connection_1.getDb)();
        await db.get('SELECT 1 AS ok');
        await db.run('INSERT INTO system_heartbeats (id, lastAt, detail) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET lastAt = excluded.lastAt, detail = excluded.detail', ['supabase-keepalive', at, JSON.stringify({ reason })]);
        database = true;
    }
    catch (err) {
        error = err instanceof Error ? err.message : String(err);
    }
    if (config_js_1.config.supabaseUrl) {
        try {
            const key = config_js_1.config.supabaseServiceRoleKey || process.env.VITE_SUPABASE_PUBLISHABLE_KEY || '';
            const response = await fetch(`${config_js_1.config.supabaseUrl}/rest/v1/`, {
                headers: key ? { apikey: key, Authorization: `Bearer ${key}` } : {},
                signal: AbortSignal.timeout(15_000),
            });
            rest = response.status < 500;
        }
        catch (err) {
            rest = false;
            error = error || (err instanceof Error ? err.message : String(err));
        }
    }
    lastRun = { at, database, rest, ...(error ? { error } : {}) };
    console.log(`[keepalive] ${reason}: database=${database} rest=${rest}${error ? ` error=${error}` : ''}`);
    return lastRun;
}
function startKeepAlive() {
    if (timer)
        return;
    timer = setInterval(() => void runKeepAlive('daily-timer'), config_js_1.config.keepAliveIntervalMs);
    timer.unref();
    // First ping shortly after boot so a fresh deploy also counts as activity.
    setTimeout(() => void runKeepAlive('startup'), 30_000).unref();
}
function getKeepAliveStatus() {
    return lastRun;
}
