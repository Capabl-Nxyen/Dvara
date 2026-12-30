import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Pool } from "pg";

function loadEnvLocalIfUnset() {
  if (process.env.DATABASE_URL) return;
  const envPath = resolve(process.cwd(), ".env.local");
  if (!existsSync(envPath)) return;
  const lines = readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const rawVal = trimmed.slice(eq + 1).trim();
    const val = rawVal.replace(/^["']|["']$/g, "");
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

async function main() {
  loadEnvLocalIfUnset();
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error(
      "ERROR: DATABASE_URL is not set. Copy .env.example to .env.local or pass DATABASE_URL=..."
    );
    process.exit(1);
  }

  const isLocal =
    connectionString.includes("localhost") || connectionString.includes("127.0.0.1");
  const pool = new Pool({
    connectionString,
    ssl: isLocal ? undefined : { rejectUnauthorized: false },
  });

  try {
    const schemaPath = resolve(process.cwd(), "src/db/schema.sql");
    const seedPath = resolve(process.cwd(), "src/db/seed.sql");

    console.log("Applying schema.sql (btree_gist + EXCLUDE USING gist)...");
    await pool.query(readFileSync(schemaPath, "utf8"));

    console.log("Applying seed.sql (synthetic @example.org demo resources & bookings)...");
    await pool.query(readFileSync(seedPath, "utf8"));

    const res = await pool.query<{ resources: string; bookings: string; users: string }>(
      "SELECT (SELECT count(*) FROM resources) AS resources, (SELECT count(*) FROM bookings) AS bookings, (SELECT count(*) FROM users) AS users"
    );
    console.log(
      `Done! Ready with ${res.rows[0]?.resources ?? 0} resources, ${res.rows[0]?.users ?? 0} users, and ${res.rows[0]?.bookings ?? 0} sample bookings.`
    );
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error("Database setup failed:", err);
  process.exit(1);
});
