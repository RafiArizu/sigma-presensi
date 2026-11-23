import 'dotenv/config';
import { defineConfig } from 'drizzle-kit';

const host = process.env.PGHOST ?? '127.0.0.1';
const port = Number(process.env.PGPORT ?? 5432);
const user = process.env.PGUSER ?? 'postgres';
const password = process.env.PGPASSWORD;
const database = process.env.PGDATABASE ?? 'sigma_presensi';
const databaseUrl = process.env.DATABASE_URL
  ?? `postgresql://${encodeURIComponent(user)}${password ? `:${encodeURIComponent(password)}` : ''}@${host}:${port}/${database}`;

export default defineConfig({
  dialect: 'postgresql',
  schema: './db/schema/index.ts',
  out: './database/drizzle',
  dbCredentials: {
    url: databaseUrl,
  },
  schemaFilter: ['sigma_presensi'],
});
