import { Client } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { TEMPLATE_DB, TEST_DB_PREFIX, adminUrl, databaseUrl } from "./db-urls";

/** Builds a migrated template database once per test run. */
export default async function setup() {
  const admin = new Client({ connectionString: adminUrl() });
  try {
    await admin.connect();
  } catch (error) {
    throw new Error(
      `Integration tests need Postgres at ${adminUrl()}. Start it with "docker compose up -d" ` +
        `or set TEST_DATABASE_URL.`,
      { cause: error },
    );
  }

  try {
    // Remove databases left behind by interrupted runs.
    const { rows } = await admin.query<{ datname: string }>(
      "select datname from pg_database where datname like $1 or datname = $2",
      [`${TEST_DB_PREFIX}%`, TEMPLATE_DB],
    );
    for (const { datname } of rows) {
      await admin.query(`drop database if exists "${datname}" with (force)`);
    }
    await admin.query(`create database "${TEMPLATE_DB}"`);
  } finally {
    await admin.end();
  }

  const template = new Client({ connectionString: databaseUrl(TEMPLATE_DB) });
  await template.connect();
  try {
    await migrate(drizzle(template), { migrationsFolder: "drizzle" });
  } finally {
    await template.end();
  }

  return async () => {
    const cleanup = new Client({ connectionString: adminUrl() });
    await cleanup.connect();
    await cleanup.query(`drop database if exists "${TEMPLATE_DB}" with (force)`);
    await cleanup.end();
  };
}
