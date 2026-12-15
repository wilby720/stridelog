import fs from "node:fs";
import path from "node:path";
import { neon } from "@neondatabase/serverless";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-http";
import { sql as drizzleSql } from "drizzle-orm";
import { PGlite } from "@electric-sql/pglite";
import { SCHEMA_DDL } from "../src/db/ddl";
import { migrateLegacyCompanionsColumn } from "../src/db/migrations";

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const idx = trimmed.indexOf("=");
    if (idx === -1) continue;
    const key = trimmed.slice(0, idx).trim();
    let val = trimmed.slice(idx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

async function main() {
  loadEnvLocal();
  const databaseUrl = process.env.DATABASE_URL?.trim();

  if (databaseUrl && !databaseUrl.startsWith("pglite://")) {
    console.log("Applying schema to remote PostgreSQL (Neon)...");
    const client = neon(databaseUrl);
    const db = drizzleNeon(client);
    const statements = SCHEMA_DDL.split(";")
      .map((s) => s.trim())
      .filter(Boolean);
    for (const stmt of statements) {
      await db.execute(drizzleSql.raw(stmt));
    }
    console.log(`Applied ${statements.length} DDL statements to remote PostgreSQL.`);
    const migration = await migrateLegacyCompanionsColumn({
      query: (stmt) => db.execute(drizzleSql.raw(stmt)),
    });
    if (migration.migrated) {
      console.log(
        `Migrated legacy workouts.companions -> people (${migration.peopleCount} people, ${migration.linksCount} links) and dropped legacy column.`
      );
    }
  } else {
    const dataDir =
      databaseUrl && databaseUrl.startsWith("pglite://")
        ? path.resolve(process.cwd(), databaseUrl.replace("pglite://", ""))
        : path.resolve(process.cwd(), ".data/pglite");
    fs.mkdirSync(path.dirname(dataDir), { recursive: true });
    console.log(`Applying schema to local embedded PostgreSQL at ${dataDir}...`);
    const pglite = new PGlite(dataDir);
    await pglite.exec(SCHEMA_DDL);
    const migration = await migrateLegacyCompanionsColumn({
      query: (stmt) => pglite.query(stmt),
    });
    if (migration.migrated) {
      console.log(
        `Migrated legacy workouts.companions -> people (${migration.peopleCount} people, ${migration.linksCount} links) and dropped legacy column.`
      );
    }
    await pglite.close();
    console.log("Local PostgreSQL schema ready.");
  }
}

main().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
