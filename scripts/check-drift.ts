/**
 * Pre-deploy drift check.
 *
 * Compares the functions currently live on the Convex deployment against the
 * ones in this repo, and reports what a deploy would ADD and REMOVE.
 *
 * This exists because the repo had silently fallen behind production: a complete
 * `convex/rates.ts` (fetchRates, getAllRates, getRate, updateRates) was live
 * while the repo had none of it, and `customers.list` returned a different shape
 * in production than in source. Deploying blind would have removed working
 * functions. A diff before every deploy makes that impossible to do by accident.
 *
 *   bun run scripts/check-drift.ts
 *
 * Exits 1 if a deploy would remove anything, so it can gate CI.
 */
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const REPO_ROOT = new URL("..", import.meta.url).pathname;
const CONVEX_DIR = join(REPO_ROOT, "convex");

// Modules that define no callable functions.
const SKIP_FILES = new Set(["schema.ts", "auth.config.ts", "types.d.ts"]);
// Directories that are not function modules.
const SKIP_DIRS = new Set(["_generated", "lib"]);

function localFunctions(): Set<string> {
  const found = new Set<string>();

  const walk = (dir: string, prefix: string) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) {
        if (SKIP_DIRS.has(entry)) continue;
        walk(full, `${prefix}${entry}/`);
        continue;
      }
      if (!entry.endsWith(".ts") || SKIP_FILES.has(entry)) continue;

      const src = readFileSync(full, "utf8");
      const moduleName = `${prefix}${entry.replace(/\.ts$/, "")}`;
      for (const match of src.matchAll(/^export const (\w+)\s*=\s*(\w+)\(/gm)) {
        const [, name, kind] = match;
        // Only Convex function constructors are callable; plain consts are not.
        if (
          ![
            "query",
            "mutation",
            "action",
            "internalQuery",
            "internalMutation",
            "internalAction",
          ].includes(kind)
        ) {
          continue;
        }
        found.add(`${moduleName}.js:${name}`);
      }
    }
  };

  walk(CONVEX_DIR, "");
  return found;
}

function deployedFunctions(): Set<string> {
  const result = spawnSync("bunx", ["convex", "function-spec"], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    timeout: 90_000,
  });
  if (result.status !== 0) {
    console.error("Could not read the deployment's function spec.");
    console.error(result.stderr?.slice(0, 500));
    process.exit(2);
  }
  const ids = new Set<string>();
  for (const m of result.stdout.matchAll(/"identifier":\s*"([^"]+)"/g)) {
    ids.add(m[1]);
  }
  return ids;
}

const local = localFunctions();
const deployed = deployedFunctions();

const willRemove = [...deployed].filter((f) => !local.has(f)).sort();
const willAdd = [...local].filter((f) => !deployed.has(f)).sort();

console.log(`local: ${local.size} functions, deployed: ${deployed.size}\n`);

if (willAdd.length) {
  console.log(`ADD (${willAdd.length}):`);
  for (const f of willAdd) console.log(`  + ${f}`);
  console.log();
}

if (willRemove.length) {
  console.log(`REMOVE (${willRemove.length}) — confirm each is intentional:`);
  for (const f of willRemove) console.log(`  - ${f}`);
  console.log(
    "\nA removal is only safe if nothing calls it. Check the repo and any external consumers."
  );
} else {
  console.log("No removals. Deploy is additive.");
}

process.exit(willRemove.length > 0 ? 1 : 0);
