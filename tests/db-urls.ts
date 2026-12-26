export const TEMPLATE_DB = "assassin_test_template";
export const TEST_DB_PREFIX = "assassin_test_run_";

/** Connection to an existing database with permission to create databases. */
export function adminUrl(): string {
  return process.env.TEST_DATABASE_URL ?? "postgres://assassin:assassin@localhost:5432/assassin";
}

export function databaseUrl(name: string): string {
  const url = new URL(adminUrl());
  url.pathname = `/${name}`;
  return url.toString();
}
