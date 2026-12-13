import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { config } from '../config.ts';
import { SCHEMA } from './schema.ts';

fs.mkdirSync(config.dataDir, { recursive: true });

export const db = new DatabaseSync(config.dbPath);
db.exec('PRAGMA journal_mode = WAL;');
db.exec(SCHEMA);

export const uid = (): string => randomUUID();
export type Row = Record<string, any>;
export const all = (sql: string, ...params: any[]): Row[] => db.prepare(sql).all(...params) as Row[];
export const one = (sql: string, ...params: any[]): Row | undefined => db.prepare(sql).get(...params) as Row | undefined;
export const run = (sql: string, ...params: any[]): void => { db.prepare(sql).run(...params); };
