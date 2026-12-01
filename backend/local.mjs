import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { api } from './worker.js';

export function localDatabase(path = ':memory:') {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA busy_timeout = 5000');
  if (!db.prepare("SELECT name FROM sqlite_master WHERE name = 'limiar_rooms'").get()) {
    db.exec(readFileSync(new URL('../drizzle/0000_private_rooms.sql', import.meta.url), 'utf8'));
  }
  return {
    prepare(sql) {
      const statement = db.prepare(sql);
      return { bind(...args) {
        return {
          first: () => statement.get(...args),
          all: () => ({results:statement.all(...args)}),
          run: () => ({meta:{changes:statement.run(...args).changes}})
        };
      }};
    },
    close() { db.close(); }
  };
}

let database;
export async function localApi(request) {
  database ??= localDatabase(process.env.LIMIAR_DB || join(tmpdir(), 'limiar-private-rooms.sqlite'));
  return api(request, { DB: database, TURN_URLS: process.env.TURN_URLS, TURN_SECRET: process.env.TURN_SECRET });
}
