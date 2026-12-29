import process from "node:process";
import fs from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import { build } from "esbuild";
import pg from "pg";

const { Pool } = pg;

const databaseUrl = process.env.DATABASE_URL;
const email = (process.env.DISHA_USER_EMAIL ?? "").trim().toLowerCase();
const password = process.env.DISHA_USER_PASSWORD ?? "";
const roles = (process.env.DISHA_USER_ROLES ?? "analyst")
  .split(",")
  .map((role) => role.trim())
  .filter((role) => role === "analyst" || role === "admin");

if (!databaseUrl) throw new Error("DATABASE_URL is required");
if (!email || !email.includes("@")) throw new Error("DISHA_USER_EMAIL must be a valid email address");
if (password.length < 12) throw new Error("DISHA_USER_PASSWORD must be at least 12 characters");
if (roles.length === 0) throw new Error("DISHA_USER_ROLES must include analyst or admin");
if (process.env.NODE_ENV === "production" && !process.env.DISHA_AUTH_PEPPER) {
  throw new Error("DISHA_AUTH_PEPPER is required in production");
}

const { encoded, algorithm } = await buildPasswordHash(password);

const pool = new Pool({ connectionString: databaseUrl });
try {
  await pool.query(
    `insert into users (id, email, roles, password_hash, password_algorithm, password_changed_at, disabled_at)
     values ($1, $2, $3, $4, $5, now(), null)
     on conflict (email) do update
       set roles = excluded.roles,
           password_hash = excluded.password_hash,
           password_algorithm = excluded.password_algorithm,
           password_changed_at = now(),
           failed_attempts = 0,
           locked_until = null,
           disabled_at = null`,
    [email, email, roles, encoded, algorithm],
  );
  process.stdout.write(JSON.stringify({ status: "updated", email, roles, algorithm }) + "\n");
} finally {
  await pool.end();
}

async function buildPasswordHash(password) {
  const outfile = path.resolve("scripts/.provision-user-password.cjs");
  await build({
    stdin: {
      contents: `
        import { hashPassword } from "../lib/server/password";
        export async function provision() {
          return hashPassword(process.env.DISHA_USER_PASSWORD ?? "");
        }
      `,
      resolveDir: path.resolve("scripts"),
      sourcefile: "provision-user-password.ts",
      loader: "ts",
    },
    bundle: true,
    platform: "node",
    format: "cjs",
    outfile,
    external: ["argon2"],
    logLevel: "silent",
  });
  try {
    const require = createRequire(import.meta.url);
    return await require(outfile).provision();
  } finally {
    await fs.rm(outfile, { force: true });
  }
}
