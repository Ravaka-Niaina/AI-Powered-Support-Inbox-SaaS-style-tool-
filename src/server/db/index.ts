import "server-only";

import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import * as schema from "./schema";

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL must be configured before using the database.");
}

const globalForDatabase = globalThis as typeof globalThis & {
  postgresPool?: Pool;
};
const pool =
  globalForDatabase.postgresPool ?? new Pool({ connectionString: databaseUrl });

if (process.env.NODE_ENV !== "production") {
  globalForDatabase.postgresPool = pool;
}

export const db = drizzle(pool, { schema });
