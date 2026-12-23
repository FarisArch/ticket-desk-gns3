#!/usr/bin/env node
// Build a Wrangler config for the Ticket Desk Cloudflare Worker from the
// vinext-generated dist/server/wrangler.json plus a deployment config.
// Usage: node scripts/build-worker-config.mjs [deploy/cloudflare/production.json]
// Worker secrets stay in Cloudflare and must never be added to this repo.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const root = process.cwd();
const configPath = resolve(root, process.argv[2] ?? "deploy/cloudflare/production.json");
const basePath = resolve(root, "dist/server/wrangler.json");
const base = JSON.parse(readFileSync(basePath, "utf8"));
const target = JSON.parse(readFileSync(configPath, "utf8"));

for (const key of ["name", "d1_database_name", "d1_database_id", "vars"]) {
  if (!(key in target)) throw new Error(`Missing ${key} in ${configPath}`);
}

const outPath = resolve(root, target.output ?? "dist/server/wrangler.production.json");
const out = {
  ...base,
  name: target.name,
  topLevelName: target.name,
  workers_dev: false,
  preview_urls: false,
  d1_databases: [{
    binding: "DB",
    database_name: target.d1_database_name,
    database_id: target.d1_database_id,
  }],
  vars: target.vars,
  observability: { enabled: true },
};

// Routes are attached separately through the Cloudflare API. Deploying the
// same Worker name keeps the existing route attached to the new deployment.
delete out.routes;

writeFileSync(outPath, JSON.stringify(out, null, 2) + "\n");
console.log(`Wrote ${outPath} for Worker ${target.name}`);
