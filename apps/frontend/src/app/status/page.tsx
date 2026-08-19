'use client';

import { useEffect, useState } from 'react';
import { config } from '@/config';

interface HealthResponse {
  status: string;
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

export default function StatusPage() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [dbStatus, setDbStatus] = useState<DbStatusResponse | null>(null);
  const [dbError, setDbError] = useState<string | null>(null);

  useEffect(() => {
    const base = config.NEXT_PUBLIC_API_URL.replace(/\/$/, '');

    fetch(`${base}/health`)
      .then((res) => res.json() as Promise<HealthResponse>)
      .then(setHealth)
      .catch(() => setHealthError('Could not reach backend'));

    fetch(`${base}/api/db-status`)
      .then(async (res) => {
        const data = (await res.json()) as DbStatusResponse;
        setDbStatus(data);
        if (!res.ok && !data.connected && data.message) {
          setDbError(data.message);
        }
      })
      .catch(() => setDbError('Could not load database status'));
  }, []);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-8 bg-zinc-950 p-8">
      <div className="text-center">
        <h1 className="flex justify-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/lyftrr-wordmark-tm.png" alt="LYFTRR" className="h-9 w-auto object-contain" />
        </h1>
        <p className="mt-1 text-sm text-zinc-500">System Status</p>
      </div>

      {/* Health card */}
      <div className="w-full max-w-md rounded-xl border border-zinc-800 bg-zinc-900 p-6 shadow-sm">
        <h2 className="mb-4 text-xs font-semibold uppercase tracking-wider text-zinc-400">
          Backend Health Check
        </h2>

        {health ? (
          <div className="space-y-2 text-sm">
            <Row label="Status">
              <span className="font-medium text-green-400">{health.status}</span>
            </Row>
            <Row label="Service">
              <span className="font-medium text-zinc-200">lyftrr-api</span>
            </Row>
            <Row label="Timestamp">
              <span className="font-mono text-xs text-zinc-300">{health.timestamp}</span>
            </Row>
          </div>
        ) : healthError ? (
          <p className="text-sm text-red-400">{healthError}</p>
        ) : (
          <p className="text-sm text-zinc-500">Connecting to backend…</p>
        )}
      </div>

      {/* DB status card */}
      <div className="w-full max-w-md rounded-xl border border-zinc-800 bg-zinc-900 p-6 shadow-sm">
        <h2 className="mb-4 text-xs font-semibold uppercase tracking-wider text-zinc-400">
          PostgreSQL &amp; pgvector
        </h2>

        {dbStatus?.connected ? (
          <div className="space-y-3 text-sm">
            <Row label="Connection">
              <span className="font-medium text-green-400">Connected</span>
            </Row>
            {dbStatus.currentDatabase && (
              <Row label="Database">
                <span className="font-mono text-xs text-zinc-300">{dbStatus.currentDatabase}</span>
              </Row>
            )}
            {dbStatus.postgresVersion && (
              <div>
                <p className="mb-1 text-xs font-medium uppercase text-zinc-500">Server</p>
                <p className="font-mono text-xs leading-relaxed text-zinc-300">{dbStatus.postgresVersion}</p>
              </div>
            )}
            <Row label="pgvector installed">
              <span className={dbStatus.pgvector.installed ? 'font-medium text-green-400' : 'font-medium text-amber-400'}>
                {dbStatus.pgvector.installed ? 'Yes' : 'No — run bootstrap SQL'}
              </span>
            </Row>
            {dbStatus.pgvector.extVersion && (
              <Row label="vector ext. version">
                <span className="font-mono font-medium text-zinc-200">{dbStatus.pgvector.extVersion}</span>
              </Row>
            )}
            <Row label="HNSW indexes">
              <span className={dbStatus.pgvector.hnswIndexSupported ? 'font-medium text-green-400' : 'text-zinc-500'}>
                {dbStatus.pgvector.hnswIndexSupported ? 'Supported (pgvector ≥ 0.5)' : 'Upgrade pgvector for HNSW'}
              </span>
            </Row>
          </div>
        ) : dbStatus && !dbStatus.connected ? (
          <div className="space-y-2 text-sm">
            <Row label="Connection">
              <span className="font-medium text-amber-400">Not connected</span>
            </Row>
            {dbStatus.reason === 'missing_database_url' && (
              <p className="text-xs text-zinc-400">
                Set <code className="rounded bg-zinc-800 px-1">DATABASE_URL</code> on the backend.
              </p>
            )}
            {dbError && <p className="text-xs text-red-400">{dbError}</p>}
          </div>
        ) : dbError ? (
          <p className="text-sm text-red-400">{dbError}</p>
        ) : (
          <p className="text-sm text-zinc-500">Loading database status…</p>
        )}
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <span className="shrink-0 text-zinc-500">{label}</span>
      <span className="text-right">{children}</span>
    </div>
  );
}
