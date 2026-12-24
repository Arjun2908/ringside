import path from "node:path";
import { mkdirSync } from "node:fs";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { env } from "../env";
import * as schema from "./schema";
import { MIGRATIONS } from "./ddl";

export type DB = PostgresJsDatabase<typeof schema>;
export { schema };

type Handle = { db: DB; exec: (sql: string) => Promise<unknown>; scalar: (sql: string) => Promise<unknown>; kind: "postgres" | "embedded" };

const g = globalThis as unknown as { __ringsideDb?: Promise<Handle> };

async function open(): Promise<Handle> {
  const url = env.databaseUrl;
  if (url) {
    const { default: postgres } = await import("postgres");
    const { drizzle } = await import("drizzle-orm/postgres-js");
    // prepare:false keeps us compatible with transaction-mode poolers (Neon, Supabase, PgBouncer).
    const sql = postgres(url, { max: process.env.VERCEL ? 2 : 5, prepare: false, idle_timeout: 20, onnotice: () => {} });
    return {
      db: drizzle(sql, { schema }),
      exec: (q) => sql.unsafe(q),
      scalar: async (q) => Object.values((await sql.unsafe(q))[0] ?? {})[0],
      kind: "postgres",
    };
  }
  // No DATABASE_URL: embedded Postgres (PGlite) on local disk. Good for development and the demo.
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const dir = process.env.RINGSIDE_DATA_DIR ?? (process.env.VERCEL ? "/tmp/ringside-pg" : path.join(process.cwd(), ".data", "pg"));
  const inMemory = dir === "memory";
  if (!inMemory) mkdirSync(dir, { recursive: true });
  const client = inMemory ? new PGlite() : new PGlite(dir);
  await client.waitReady;
  return {
    db: drizzle(client, { schema }) as unknown as DB,
    exec: (q) => client.exec(q),
    scalar: async (q) => Object.values((await client.query(q)).rows[0] ?? {})[0],
    kind: "embedded",
  };
}

async function migrate(h: Handle): Promise<void> {
  let version = 0;
  try {
    version = Number(await h.scalar("SELECT v FROM schema_meta LIMIT 1")) || 0;
  } catch {
    version = 0;
  }
  if (version >= MIGRATIONS.length) return;
  // One transaction behind an advisory lock, so concurrent cold starts cannot race each other.
  const pending = MIGRATIONS.slice(version).join("\n");
  await h.exec(`
    BEGIN;
    SELECT pg_advisory_xact_lock(7274633);
    CREATE TABLE IF NOT EXISTS schema_meta (v integer NOT NULL);
    INSERT INTO schema_meta (v) SELECT 0 WHERE NOT EXISTS (SELECT 1 FROM schema_meta);
    ${pending}
    UPDATE schema_meta SET v = ${MIGRATIONS.length};
    COMMIT;
  `);
}

export function getDb(): Promise<DB> {
  if (!g.__ringsideDb) {
    g.__ringsideDb = (async () => {
      const h = await open();
      await migrate(h);
      return h;
    })();
    g.__ringsideDb.catch(() => {
      g.__ringsideDb = undefined;
    });
  }
  return g.__ringsideDb.then((h) => h.db);
}

export async function dbKind(): Promise<"postgres" | "embedded"> {
  await getDb();
  return (await g.__ringsideDb!).kind;
}
