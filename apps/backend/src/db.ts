import pg from "pg";

const { Pool } = pg;

let pool: pg.Pool | null = null;

function shouldUseSsl(connectionString: string): boolean {
  try {
    const u = new URL(connectionString);
    const host = u.hostname;
    if (host === "localhost" || host === "127.0.0.1") return false;
    const mode = u.searchParams.get("sslmode");
    if (mode === "disable") return false;
    return true;
  } catch {
    return process.env.DATABASE_SSL === "require";
  }
}

export function getPool(): pg.Pool | null {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) return null;

  if (!pool) {
    const ssl = shouldUseSsl(connectionString)
      ? {
          rejectUnauthorized:
            process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== "false",
        }
      : undefined;

    pool = new Pool({ connectionString, ssl, max: 5, idleTimeoutMillis: 10_000 });
    pool.on("error", (err) => {
      console.error("[db] idle pool client error:", err.message);
    });
  }
  return pool;
}

export async function closePool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}
