import path from "node:path";
import fs from "node:fs";
import { neon } from "@neondatabase/serverless";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-http";
import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePglite, type PgliteDatabase } from "drizzle-orm/pglite";
import * as schema from "./schema";
import { SCHEMA_DDL } from "./ddl";
import { migrateLegacyCompanionsColumn } from "./migrations";

export type AppDatabase = PgliteDatabase<typeof schema>;

type GlobalDbCache = {
  __exerciseDb?: AppDatabase;
  __exercisePglite?: PGlite;
  __exerciseSchemaReady?: Promise<void>;
};

const globalCache = globalThis as unknown as GlobalDbCache;

function createDatabase(): { db: AppDatabase; pglite?: PGlite } {
  const databaseUrl = process.env.DATABASE_URL?.trim();

  if (databaseUrl && !databaseUrl.startsWith("pglite://")) {
    const sql = neon(databaseUrl);
    return { db: drizzleNeon(sql, { schema }) as unknown as AppDatabase };
  }

  const dataDir =
    databaseUrl && databaseUrl.startsWith("pglite://")
      ? path.resolve(process.cwd(), databaseUrl.replace("pglite://", ""))
      : path.resolve(process.cwd(), ".data/pglite");

  fs.mkdirSync(path.dirname(dataDir), { recursive: true });
  const client = new PGlite(dataDir);
  return { db: drizzlePglite(client, { schema }), pglite: client };
}

export function getDb(): AppDatabase {
  if (!globalCache.__exerciseDb) {
    const created = createDatabase();
    globalCache.__exerciseDb = created.db;
    globalCache.__exercisePglite = created.pglite;
  }
  return globalCache.__exerciseDb;
}

export async function ensureLocalSchema(): Promise<void> {
  getDb();
  const pglite = globalCache.__exercisePglite;
  if (!pglite) return;
  if (!globalCache.__exerciseSchemaReady) {
    globalCache.__exerciseSchemaReady = pglite
      .exec(SCHEMA_DDL)
      .then(() =>
        migrateLegacyCompanionsColumn({
          query: (stmt) => pglite.query(stmt),
        })
      )
      .then(() => undefined);
  }
  await globalCache.__exerciseSchemaReady;
}

export async function closeLocalDb(): Promise<void> {
  if (globalCache.__exercisePglite) {
    await globalCache.__exercisePglite.close();
    globalCache.__exercisePglite = undefined;
    globalCache.__exerciseDb = undefined;
    globalCache.__exerciseSchemaReady = undefined;
  }
}

export const db = new Proxy({} as AppDatabase, {
  get(_target, prop) {
    const instance = getDb();
    return Reflect.get(instance, prop, instance);
  },
});
