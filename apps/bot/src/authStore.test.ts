import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
// @ts-expect-error plain JS module without type declarations
import { TICKETS_KEY, chooseAuthStore, createFileKv, createSupabaseKv, useKvAuthState, useSupabaseAuthState } from './authStore.js';

type SessionRow = { id: string; session_id: string; data: unknown; updated_at: string };
type LegacyRow = { key: string; value: string };

function fakeSupabase(initialLegacyRows: LegacyRow[] = []) {
  const rows = new Map<string, SessionRow>();
  const legacyRows = new Map(initialLegacyRows.map((row) => [row.key, row]));
  const calls: string[] = [];

  function from(table: string) {
    let operation = 'select';
    let payload: SessionRow[] = [];
    let limitValue: number | null = null;
    const filters: Array<{ kind: string; column: string; value: unknown }> = [];
    const builder: any = {
      select() { operation = 'select'; return builder; },
      eq(column: string, value: unknown) { filters.push({ kind: 'eq', column, value }); return builder; },
      in(column: string, value: unknown[]) { filters.push({ kind: 'in', column, value }); return builder; },
      neq(column: string, value: unknown) { filters.push({ kind: 'neq', column, value }); return builder; },
      like(column: string, value: string) { filters.push({ kind: 'like', column, value }); return builder; },
      limit(value: number) { limitValue = value; return builder; },
      upsert(value: SessionRow[]) { operation = 'upsert'; payload = value; return builder; },
      delete() { operation = 'delete'; return builder; },
      then(resolve: (result: any) => unknown, reject: (error: unknown) => unknown) {
        return Promise.resolve(run()).then(resolve, reject);
      },
    };

    function run() {
      calls.push(`${operation}:${table}`);
      if (table === 'wa_auth') {
        if (initialLegacyRows.length === 0) {
          return { data: null, error: { code: 'PGRST205', message: 'table not found' } };
        }
        if (operation === 'delete') {
          for (const [key, row] of legacyRows) {
            const matches = filters.every((filter) => {
              if (filter.kind === 'like') return row[filter.column as keyof LegacyRow].startsWith(String(filter.value).replace(/%$/, ''));
              if (filter.kind === 'eq') return row[filter.column as keyof LegacyRow] === filter.value;
              return true;
            });
            if (matches) legacyRows.delete(key);
          }
          return { data: null, error: null };
        }
        const found = [...legacyRows.values()].filter((row) => filters.every((filter) => {
          if (filter.kind === 'like') return row[filter.column as keyof LegacyRow].startsWith(String(filter.value).replace(/%$/, ''));
          if (filter.kind === 'eq') return row[filter.column as keyof LegacyRow] === filter.value;
          if (filter.kind === 'in') return (filter.value as unknown[]).includes(row[filter.column as keyof LegacyRow]);
          if (filter.kind === 'neq') return row[filter.column as keyof LegacyRow] !== filter.value;
          return true;
        }));
        return { data: found, error: null };
      }

      if (operation === 'upsert') {
        for (const row of payload) rows.set(row.id, row);
        return { data: null, error: null };
      }
      if (operation === 'delete') {
        for (const [id, row] of rows) {
          const matches = filters.every((filter) => {
            if (filter.kind === 'eq') return row[filter.column as keyof SessionRow] === filter.value;
            if (filter.kind === 'in') return (filter.value as unknown[]).includes(row[filter.column as keyof SessionRow]);
            if (filter.kind === 'neq') return row[filter.column as keyof SessionRow] !== filter.value;
            if (filter.kind === 'like') return String(row[filter.column as keyof SessionRow]).startsWith(String(filter.value).replace(/%$/, ''));
            return true;
          });
          if (matches) rows.delete(id);
        }
        return { data: null, error: null };
      }

      const found = [...rows.values()].filter((row) => filters.every((filter) => {
        if (filter.kind === 'eq') return row[filter.column as keyof SessionRow] === filter.value;
        if (filter.kind === 'in') return (filter.value as unknown[]).includes(row[filter.column as keyof SessionRow]);
        if (filter.kind === 'neq') return row[filter.column as keyof SessionRow] !== filter.value;
        return true;
      })).slice(0, limitValue ?? undefined);
      return { data: found, error: null };
    }

    return builder;
  }

  return { from, rows, legacyRows, calls };
}

const tempDirs: string[] = [];
afterAll(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

describe('Supabase WhatsApp auth store', () => {
  it('persists credentials and Signal keys across restarts, including Buffers', async () => {
    const supabase = fakeSupabase();
    const first = await useSupabaseAuthState(supabase, 'owner');
    expect(first.state.creds.registered).toBe(false);
    first.state.creds.me = { id: '628123:1@s.whatsapp.net', name: 'LeonXLab' };
    await first.saveCreds();
    await first.state.keys.set({
      'pre-key': { 1: { public: Buffer.from([1, 2, 3]), private: Buffer.from([4, 5, 6]) } },
      session: { '628123.0': Buffer.from('session-bytes') },
    });

    const second = await useSupabaseAuthState(supabase, 'owner');
    expect(second.state.creds.me).toEqual({ id: '628123:1@s.whatsapp.net', name: 'LeonXLab' });
    expect(Buffer.from(second.state.creds.noiseKey.private)).toEqual(Buffer.from(first.state.creds.noiseKey.private));
    const preKeys = await second.state.keys.get('pre-key', ['1', 'missing']);
    expect(Buffer.from(preKeys['1'].public)).toEqual(Buffer.from([1, 2, 3]));
    expect(preKeys.missing).toBeNull();
    const sessions = await second.state.keys.get('session', ['628123.0']);
    expect(Buffer.from(sessions['628123.0']).toString()).toBe('session-bytes');
    await second.state.keys.set({ 'pre-key': { 1: null } });
    expect((await second.state.keys.get('pre-key', ['1']))['1']).toBeNull();
  });

  it('copies existing wa_auth rows once and isolates sessions while keeping tickets on clear', async () => {
    const supabase = fakeSupabase([
      { key: 'owner:creds', value: '{"registered":true}' },
      { key: 'staging:creds', value: '{"registered":true}' },
    ]);
    const owner = createSupabaseKv(supabase, 'owner');
    await owner.init();
    expect((await useKvAuthState(owner)).state.creds.registered).toBe(true);
    await owner.init();
    expect(supabase.calls.filter((call) => call === 'select:wa_auth')).toHaveLength(1);

    await owner.setMany([[TICKETS_KEY, JSON.stringify({ tickets: { AB12: { jid: 'x@s.whatsapp.net' } } })]]);
    await createSupabaseKv(supabase, 'staging').setMany([['creds', '{"registered":false}']]);
    await owner.clearAuth();

    expect([...supabase.rows.values()].map((row) => row.id).sort()).toEqual(['owner:tickets', 'staging:creds']);
    expect(supabase.calls).toContain('delete:wa_auth');
    expect(supabase.legacyRows.has('owner:creds')).toBe(false);
    expect(supabase.legacyRows.has('staging:creds')).toBe(true);

    const restarted = createSupabaseKv(supabase, 'owner');
    await restarted.init();
    expect((await restarted.getMany(['creds'])).has('creds')).toBe(false);
    expect(supabase.calls.filter((call) => call === 'upsert:whatsapp_sessions')).toHaveLength(3);
  });
});

describe('auth store selection', () => {
  const url = 'https://project.supabase.co';
  const serviceRoleKey = 'service-role-key';

  it('requires Supabase in production and selects it when configured', () => {
    expect(chooseAuthStore({ NODE_ENV: 'production', SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: serviceRoleKey }))
      .toMatchObject({ kind: 'supabase', url });
    expect(() => chooseAuthStore({ NODE_ENV: 'production' })).toThrow(/SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY/);
  });

  it('uses files for local development unless Supabase is explicitly requested', () => {
    expect(chooseAuthStore({ SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: serviceRoleKey }).kind).toBe('file');
    expect(chooseAuthStore({ WA_AUTH_STORE: 'supabase', SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: serviceRoleKey }))
      .toMatchObject({ kind: 'supabase' });
    expect(chooseAuthStore({}).kind).toBe('file');
  });

  it('still supports isolated file-backed local development', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-auth-'));
    tempDirs.push(dir);
    const kv = createFileKv(dir);
    await kv.init();
    const auth = await useKvAuthState(kv);
    auth.state.creds.me = { id: '628123:1@s.whatsapp.net', name: 'LeonXLab' };
    await auth.saveCreds();
    expect((await useKvAuthState(kv)).state.creds.me.name).toBe('LeonXLab');
  });
});
