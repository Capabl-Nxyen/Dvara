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

export function isTransientPgError(err: unknown): boolean {
  const code = getPgErrorCode(err);
  if (
    code === "40P01" ||
    code === "40001" ||
    code === "57P01" ||
    code === "57P02" ||
    code === "57P03" ||
    code === "08000" ||
    code === "08003" ||
    code === "08006" ||
    code === "ECONNRESET" ||
    code === "ETIMEDOUT"
  ) {
    return true;
  }
  const msg = err instanceof Error ? err.message : "";
  return (
    msg.includes("Connection terminated") ||
    msg.includes("Client has encountered a connection error")
  );
}

export function isRetryableReadQuery(sql: string): boolean {
  return /^\s*(SELECT|WITH)\b/i.test(sql) && !/\b(INSERT|UPDATE|DELETE|TRUNCATE|DROP|ALTER)\b/i.test(sql);
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[]
): Promise<QueryResult<T>> {
  try {
    return await getPool().query<T>(text, params);
  } catch (err) {
    if (isRetryableReadQuery(text) && isTransientPgError(err)) {
      return await getPool().query<T>(text, params);
    }
    throw err;
  }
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
