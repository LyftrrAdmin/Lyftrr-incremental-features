"use client";

import { useEffect, useState } from "react";

interface HealthResponse {
  status: string;
  service: string;
  timestamp: string;
}

export default function Home() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
    fetch(`${apiUrl}/api/health`)
      .then((res) => res.json())
      .then((data) => setHealth(data))
      .catch(() => setError("Could not reach backend"));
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
    </div>
  );
}
