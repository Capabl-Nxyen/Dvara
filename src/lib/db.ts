import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from "pg";

declare global {
  // eslint-disable-next-line no-var
  var __slotlockPool: Pool | undefined;
}

export function getPool(): Pool {
  if (!globalThis.__slotlockPool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error(
        "DATABASE_URL is not configured. Provision a PostgreSQL database (Neon/Supabase/Docker) and set DATABASE_URL in .env.local."
      );
    }

    const isLocal =
      connectionString.includes("localhost") || connectionString.includes("127.0.0.1");

    globalThis.__slotlockPool = new Pool({
      connectionString,
      max: 16,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 30_000,
      ssl: isLocal ? undefined : { rejectUnauthorized: false },
    });
  }
  return globalThis.__slotlockPool;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[]
): Promise<QueryResult<T>> {
  return getPool().query<T>(text, params);
}

export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export function getPgErrorCode(err: unknown): string | undefined {
  if (typeof err === "object" && err !== null && "code" in err) {
    const code = (err as { code?: unknown }).code;
    if (typeof code === "string") return code;
  }
  return undefined;
}

export function getPgErrorDetail(err: unknown): string | undefined {
  if (typeof err === "object" && err !== null && "detail" in err) {
    const detail = (err as { detail?: unknown }).detail;
    if (typeof detail === "string") return detail;
  }
  return undefined;
}

export function isPgExclusionViolation(err: unknown): boolean {
  return getPgErrorCode(err) === "23P01";
}

export function isPgUniqueViolation(err: unknown): boolean {
  return getPgErrorCode(err) === "23505";
}
