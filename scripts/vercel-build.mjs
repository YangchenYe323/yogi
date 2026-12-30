#!/usr/bin/env node
/**
 * Vercel production build.
 *
 * Vercel has no pre-deploy hook. Production deployments can apply pending
 * Drizzle migrations before Next.js builds by setting RUN_DB_MIGRATIONS=true
 * in the Vercel Production environment. Preview builds skip this step.
 */
import { spawnSync } from "node:child_process";

function run(command, args) {
  const result = spawnSync(command, args, { stdio: "inherit", env: process.env });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

if (process.env.RUN_DB_MIGRATIONS === "true") {
  console.log("\nApplying Drizzle migrations before the production build.\n");
  run("pnpm", ["db:migrate"]);
} else {
  console.log("\nRUN_DB_MIGRATIONS is not true; skipping database migrations.\n");
}

run("pnpm", ["build"]);
