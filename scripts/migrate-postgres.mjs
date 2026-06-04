import { createRequire } from "node:module";
import { runPostgresMigrations } from "../src/core/postgres-migrations.mjs";

const connectionString =
  process.env.POSTGRES_URL ||
  process.env.DATABASE_URL ||
  "postgres://agent_company:agent_company@127.0.0.1:54329/agent_company";

let Pool;
try {
  const require = createRequire(import.meta.url);
  ({ Pool } = require("pg"));
} catch (error) {
  console.error("Missing dependency: install 'pg' before running Postgres migrations.");
  console.error(error.message);
  process.exit(1);
}

const pool = new Pool({
  connectionString
});

try {
  await runPostgresMigrations(pool);
  console.log(`Postgres migrations applied successfully: ${connectionString}`);
} catch (error) {
  console.error("Postgres migrations failed.");
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
