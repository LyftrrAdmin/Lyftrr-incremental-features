import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { closePool, getPool } from "./db";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 4000;

const ALLOWED_ORIGINS = (process.env.FRONTEND_URL || "http://localhost:3000")
  .split(",")
  .map((o) => o.trim());

app.use(
  cors({
    origin: (origin, callback) => {
      // allow server-to-server requests (no Origin header)
      if (!origin) return callback(null, true);
      if (ALLOWED_ORIGINS.includes(origin)) return callback(null, true);
      callback(new Error(`CORS: origin ${origin} not allowed`));
    },
  })
);
app.use(express.json());

app.get("/api/health", (_req, res) => {
  res.json({
    status: "ok",
    service: "lyftrr-api",
    timestamp: new Date().toISOString(),
  });
});

app.get("/api/db-status", async (_req, res) => {
  const p = getPool();
  if (!p) {
    res.json({
      connected: false,
      reason: "missing_database_url",
      message: "Set DATABASE_URL to connect (see apps/backend/.env.example).",
    });
    return;
  }

  try {
    const versionRow = await p.query<{ version: string; db: string }>(
      "SELECT version() AS version, current_database() AS db"
    );
    const extRow = await p.query<{ extversion: string | null }>(
      "SELECT extversion FROM pg_extension WHERE extname = 'vector' LIMIT 1"
    );
    const extVersion = extRow.rows[0]?.extversion ?? null;
    const hnswSupported =
      extVersion !== null &&
      extVersion.split(".").length >= 2 &&
      (() => {
        const [maj, min] = extVersion.split(".").map((x) => parseInt(x, 10));
        if (Number.isNaN(maj)) return false;
        if (maj > 0) return true;
        return !Number.isNaN(min) && min >= 5;
      })();

    res.json({
      connected: true,
      currentDatabase: versionRow.rows[0]?.db ?? null,
      postgresVersion: versionRow.rows[0]?.version ?? null,
      pgvector: {
        installed: extVersion !== null,
        extVersion,
        hnswIndexSupported: hnswSupported,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(503).json({
      connected: false,
      reason: "query_failed",
      message,
      timestamp: new Date().toISOString(),
    });
  }
});

const server = app.listen(PORT, () => {
  console.log(`[lyftrr-api] running on port ${PORT}`);
});

function shutdown(signal: string) {
  console.log(`[lyftrr-api] ${signal}, closing…`);
  server.close(() => {
    void closePool().then(() => process.exit(0));
  });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
