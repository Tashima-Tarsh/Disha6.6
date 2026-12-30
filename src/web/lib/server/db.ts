import { Pool } from "pg";
import { getEnv } from "./env";

let pool: Pool | null | undefined;

export function resetDbPoolForTests(): void {
  pool = undefined;
}

export function getDbPool(): Pool | null {
  if (pool !== undefined) return pool;
  const { DATABASE_URL, DISHA_DATABASE_SSL, DISHA_DATABASE_CA_CERT } = getEnv();
  pool = DATABASE_URL ? new Pool({
    connectionString: DATABASE_URL,
    options: "-c search_path=public,extensions",
    // Managed PostgreSQL commonly requires TLS. Verify the server by default;
    // a private CA can be supplied through secret configuration when needed.
    ssl: DISHA_DATABASE_SSL === "true"
      ? { rejectUnauthorized: true, ...(DISHA_DATABASE_CA_CERT ? { ca: DISHA_DATABASE_CA_CERT } : {}) }
      : undefined,
  }) : null;
  return pool;
}
