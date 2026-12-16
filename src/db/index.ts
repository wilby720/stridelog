import path from "node:path";
import fs from "node:fs";
import { neon } from "@neondatabase/serverless";
import {
  drizzle as drizzleNeon,
  type NeonHttpDatabase,
} from "drizzle-orm/neon-http";
import { PGlite } from "@electric-sql/pglite";
import {
  drizzle as drizzlePglite,
  type PgliteDatabase,
} from "drizzle-orm/pglite";
import type { BatchItem } from "drizzle-orm/batch";
import * as schema from "./schema";
import { SCHEMA_DDL } from "./ddl";
import { migrateLegacyCompanionsColumn } from "./migrations";

/**
 * Omit `.transaction` from the shared database type so callers cannot accidentally
 * invoke interactive transactions that work on local PGlite but throw on Neon HTTP.
 * Use `runAtomicBatch()` for atomic multi-statement writes across both drivers.
 */
export type AppDatabase = Omit<PgliteDatabase<typeof schema>, "transaction">;

type NeonDb = NeonHttpDatabase<typeof schema>;
type PgliteDb = PgliteDatabase<typeof schema>;
export type AtomicBatchItem = BatchItem<"pg">;

type GlobalDbCache = {
  __exerciseDb?: AppDatabase;
  __exerciseNeonDb?: NeonDb;
  __exercisePgliteDb?: PgliteDb;
  __exercisePglite?: PGlite;
  __exerciseSchemaReady?: Promise<void>;
};

const globalCache = globalThis as unknown as GlobalDbCache;

function createDatabase(): {
  db: AppDatabase;
  neonDb?: NeonDb;
  pgliteDb?: PgliteDb;
  pglite?: PGlite;
} {
  const databaseUrl = process.env.DATABASE_URL?.trim();

  if (databaseUrl && !databaseUrl.startsWith("pglite://")) {
    const sql = neon(databaseUrl);
    const neonDb = drizzleNeon(sql, { schema });
    return { db: neonDb as unknown as AppDatabase, neonDb };
  }

  const dataDir =
    databaseUrl && databaseUrl.startsWith("pglite://")
      ? path.resolve(process.cwd(), databaseUrl.replace("pglite://", ""))
      : path.resolve(process.cwd(), ".data/pglite");

  fs.mkdirSync(path.dirname(dataDir), { recursive: true });
  const client = new PGlite(dataDir);
  const pgliteDb = drizzlePglite(client, { schema });
  return { db: pgliteDb, pgliteDb, pglite: client };
}

export function getDb(): AppDatabase {
  if (!globalCache.__exerciseDb) {
    const created = createDatabase();
    globalCache.__exerciseDb = created.db;
    globalCache.__exerciseNeonDb = created.neonDb;
    globalCache.__exercisePgliteDb = created.pgliteDb;
    globalCache.__exercisePglite = created.pglite;
  }
  return globalCache.__exerciseDb;
}

/**
 * Executes an ordered list of Drizzle write/read builders inside a single PostgreSQL
 * transaction on both drivers:
 * - Neon HTTP: single HTTP round-trip via `db.batch([...])` (wrapped in BEGIN/COMMIT)
 * - Local PGlite: native `db.transaction(...)`
 */
export async function runAtomicBatch(
  buildOps: (tx: AppDatabase) => AtomicBatchItem[]
): Promise<void> {
  getDb();

  if (globalCache.__exerciseNeonDb) {
    const neonDb = globalCache.__exerciseNeonDb;
    const ops = buildOps(neonDb as unknown as AppDatabase);
    if (ops.length === 0) return;
    const [first, ...rest] = ops;
    await neonDb.batch([first, ...rest]);
    return;
  }

  const pgliteDb = globalCache.__exercisePgliteDb;
  if (!pgliteDb) {
    throw new Error("Database is not initialized");
  }

  await pgliteDb.transaction(async (tx) => {
    const ops = buildOps(tx as unknown as AppDatabase);
    for (const op of ops) {
      await op;
    }
  });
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
      .then(() => undefined)
      .catch((err) => {
        globalCache.__exerciseSchemaReady = undefined;
        throw err;
      });
  }
  await globalCache.__exerciseSchemaReady;
}

export async function closeLocalDb(): Promise<void> {
  if (globalCache.__exercisePglite) {
    await globalCache.__exercisePglite.close();
    globalCache.__exercisePglite = undefined;
    globalCache.__exercisePgliteDb = undefined;
    globalCache.__exerciseNeonDb = undefined;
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
