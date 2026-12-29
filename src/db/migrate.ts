import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Pool } from "pg";

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error("ERROR: DATABASE_URL is not set. Copy .env.example to .env.local or pass DATABASE_URL=...");
    process.exit(1);
  }

  const pool = new Pool({
    connectionString,
    ssl: connectionString.includes("localhost") || connectionString.includes("127.0.0.1")
      ? undefined
      : { rejectUnauthorized: false },
  });

  try {
    const schemaPath = resolve(process.cwd(), "src/db/schema.sql");
    const seedPath = resolve(process.cwd(), "src/db/seed.sql");

    console.log("Applying schema.sql (btree_gist + EXCLUDE USING gist)...");
    await pool.query(readFileSync(schemaPath, "utf8"));

    console.log("Applying seed.sql (synthetic IITH demo resources & bookings)...");
    await pool.query(readFileSync(seedPath, "utf8"));

    const res = await pool.query<{ resources: string; bookings: string }>(
      "SELECT (SELECT count(*) FROM resources) AS resources, (SELECT count(*) FROM bookings) AS bookings"
    );
    console.log(
      `Done! Ready with ${res.rows[0]?.resources ?? 0} resources and ${res.rows[0]?.bookings ?? 0} sample bookings.`
    );
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error("Database setup failed:", err);
  process.exit(1);
});
