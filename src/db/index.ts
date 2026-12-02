import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import * as schema from './schema';

const databaseUrl = process.env.DATABASE_URL;

export const isDatabaseConfigured = Boolean(databaseUrl && databaseUrl.trim().length > 0);

const sql = isDatabaseConfigured ? neon(databaseUrl!) : null;

export const db = sql ? drizzle(sql, { schema }) : null;

export function requireDb() {
  if (!db) {
    throw new Error(
      'DATABASE_URL is not configured. Set DATABASE_URL in .env.local or Vercel environment variables.'
    );
  }
  return db;
}
