"use client";

import { useEffect, useState } from "react";

interface HealthResponse {
  status: string;
  service: string;
  timestamp: string;
}

interface DbStatusOk {
  connected: true;
  currentDatabase: string | null;
  postgresVersion: string | null;
  pgvector: {
    installed: boolean;
    extVersion: string | null;
    hnswIndexSupported: boolean;
  };
  timestamp: string;
}

interface DbStatusErr {
  connected: false;
  reason?: string;
  message?: string;
}

type DbStatusResponse = DbStatusOk | DbStatusErr;

export default function Home() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dbStatus, setDbStatus] = useState<DbStatusResponse | null>(null);
  const [dbError, setDbError] = useState<string | null>(null);

  useEffect(() => {
    // Node backend serves /api/health and /api/db-status. FastAPI (dev-api) does not — use dev-backend.
    const raw =
      process.env.NEXT_PUBLIC_BACKEND_URL?.trim() ||
      process.env.NEXT_PUBLIC_API_URL?.trim();
    // Empty / unset: same-origin (e.g. Caddy on :80 proxying /api → backend)
    const base = raw || "";
    const apiBase = base.replace(/\/$/, "");
    const healthUrl = apiBase ? `${apiBase}/api/health` : "/api/health";
    const dbUrl = apiBase ? `${apiBase}/api/db-status` : "/api/db-status";

    fetch(healthUrl)
      .then((res) => res.json())
      .then((data) => setHealth(data))
      .catch(() => setError("Could not reach backend"));

    fetch(dbUrl)
      .then(async (res) => {
        const data = (await res.json()) as DbStatusResponse;
        setDbStatus(data);
        if (!res.ok && "message" in data && data.message) {
          setDbError(data.message);
        } else {
          setDbError(null);
        }
      })
      .catch(() => setDbError("Could not load database status"));
  }, []);

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-8 p-8">
      <h1 className="text-4xl font-bold tracking-tight">
        LYFTRR<span className="align-super text-xs text-zinc-400">&trade;</span>
      </h1>
      <p className="text-lg text-zinc-500">We Lift. You Rise.</p>

      <div className="mt-4 w-full max-w-md rounded-xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-zinc-400">
          Backend Health Check
        </h2>

        {health && (
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-zinc-500">Status</span>
              <span className="font-medium text-green-500">{health.status}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-500">Service</span>
              <span className="font-medium">{health.service}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-500">Timestamp</span>
              <span className="font-mono text-xs">{health.timestamp}</span>
            </div>
          </div>
        )}

        {error && <p className="text-sm text-red-500">{error}</p>}

        {!health && !error && (
          <p className="text-sm text-zinc-400">Connecting to backend...</p>
        )}
      </div>

      <div className="w-full max-w-md rounded-xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-zinc-400">
          PostgreSQL &amp; pgvector
        </h2>

        {dbStatus?.connected && (
          <div className="space-y-3 text-sm">
            <div className="flex justify-between gap-4">
              <span className="shrink-0 text-zinc-500">Connection</span>
              <span className="font-medium text-green-500">Connected</span>
            </div>
            {dbStatus.currentDatabase && (
              <div className="flex justify-between gap-4">
                <span className="shrink-0 text-zinc-500">Database</span>
                <span className="font-mono font-medium">{dbStatus.currentDatabase}</span>
              </div>
            )}
            {dbStatus.postgresVersion && (
              <div>
                <div className="text-xs font-medium uppercase text-zinc-400">
                  Server
                </div>
                <p className="mt-1 font-mono text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
                  {dbStatus.postgresVersion}
                </p>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-zinc-500">pgvector installed</span>
              <span
                className={
                  dbStatus.pgvector.installed
                    ? "font-medium text-green-500"
                    : "font-medium text-amber-500"
                }
              >
                {dbStatus.pgvector.installed ? "Yes" : "No — run bootstrap SQL"}
              </span>
            </div>
            {dbStatus.pgvector.extVersion && (
              <div className="flex justify-between">
                <span className="text-zinc-500">vector ext. version</span>
                <span className="font-mono font-medium">
                  {dbStatus.pgvector.extVersion}
                </span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-zinc-500">HNSW indexes</span>
              <span
                className={
                  dbStatus.pgvector.hnswIndexSupported
                    ? "font-medium text-green-500"
                    : "text-zinc-500"
                }
              >
                {!dbStatus.pgvector.installed
                  ? "Install extension first"
                  : dbStatus.pgvector.hnswIndexSupported
                    ? "Supported (pgvector ≥ 0.5)"
                    : "Upgrade pgvector for HNSW"}
              </span>
            </div>
            <p className="text-xs text-zinc-400">
              Primary DB for app state and embeddings; use{" "}
              <code className="rounded bg-zinc-100 px-1 dark:bg-zinc-800">
                CREATE INDEX … USING hnsw
              </code>{" "}
              after pgvector is installed (≥ 0.5 for HNSW).
            </p>
          </div>
        )}

        {dbStatus && !dbStatus.connected && (
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-zinc-500">Connection</span>
              <span className="font-medium text-amber-600">Not connected</span>
            </div>
            {"reason" in dbStatus && dbStatus.reason === "missing_database_url" && (
              <p className="text-zinc-600 dark:text-zinc-400">
                Set{" "}
                <code className="rounded bg-zinc-100 px-1 dark:bg-zinc-800">
                  DATABASE_URL
                </code>{" "}
                on the backend (see{" "}
                <code className="rounded bg-zinc-100 px-1 dark:bg-zinc-800">
                  apps/backend/.env.example
                </code>
                ).
              </p>
            )}
            {dbError && <p className="text-red-500">{dbError}</p>}
          </div>
        )}

        {!dbStatus && !dbError && (
          <p className="text-sm text-zinc-400">Loading database status…</p>
        )}
      </div>
    </div>
  );
}
