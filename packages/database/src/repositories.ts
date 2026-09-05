import { getDatabase } from './connection.js';
import { randomUUID } from 'node:crypto';

export type Row = Record<string, unknown>;

export function getRepository<T>(table: string) {
  const db = getDatabase();

  return {
    list: (where = '', params: unknown[] = []) => {
      const sql = `SELECT * FROM ${table}${where ? ` WHERE ${where}` : ''}`;
      return db.prepare(sql).all(...params) as T[];
    },
    get: (where: string, params: unknown[] = []) => {
      const sql = `SELECT * FROM ${table} WHERE ${where} LIMIT 1`;
      return db.prepare(sql).get(...params) as T | undefined;
    },
    create: (row: Record<string, unknown>) => {
      const id = row.id ?? randomUUID();
      const entries = Object.entries({ ...row, id });
      const columns = entries.map(([key]) => key).join(', ');
      const placeholders = entries.map(() => '?').join(', ');
      const values = entries.map(([, value]) => value);
      db.prepare(`INSERT INTO ${table} (${columns}) VALUES (${placeholders})`).run(...values);
      return { id, ...row } as T & { id: string };
    },
    upsert: (row: Record<string, unknown>, conflictKey: string) => {
      const entries = Object.entries(row);
      const columns = entries.map(([key]) => key).join(', ');
      const placeholders = entries.map(() => '?').join(', ');
      const updates = entries.filter(([key]) => key !== conflictKey).map(([key]) => `${key} = excluded.${key}`).join(', ');
      const values = entries.map(([, value]) => value);
      db.prepare(`INSERT INTO ${table} (${columns}) VALUES (${placeholders}) ON CONFLICT(${conflictKey}) DO UPDATE SET ${updates}`).run(...values);
    },
    update: (id: string, patch: Record<string, unknown>) => {
      const entries = Object.entries(patch);
      const setClause = entries.map(([key]) => `${key} = ?`).join(', ');
      const values = [...entries.map(([, value]) => value), id];
      db.prepare(`UPDATE ${table} SET ${setClause} WHERE id = ?`).run(...values);
    },
    remove: (id: string) => {
      db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id);
    },
  };
}
