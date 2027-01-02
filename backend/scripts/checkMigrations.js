import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const currentDir = path.dirname(fileURLToPath(import.meta.url));
const defaultMigrationsDir = path.resolve(currentDir, "../migrations");

const TIMESTAMP_PREFIX_RE = /^(\d{14})-[a-zA-Z0-9._-]+\.cjs$/;

/**
 * Validates migration files in a directory without connecting to a database.
 * Hard-fails on invalid extensions, malformed filenames, load errors, or missing
 * `up`/`down` exports. Surfaces duplicate timestamp prefixes as warnings so
 * already-merged historical migrations are reported without breaking CI.
 */
export function validateMigrations(migrationsDir = defaultMigrationsDir) {
  const entries = fs
    .readdirSync(migrationsDir, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));

  const errors = [];
  const warnings = [];
  const timestamps = new Map();

  if (entries.length === 0) {
    errors.push(`No migration files found in ${migrationsDir}.`);
    return { ok: false, count: 0, errors, warnings };
  }

  for (const name of entries) {
    if (!name.endsWith(".cjs")) {
      errors.push(
        `Migration "${name}" must use the .cjs extension to match the Umzug runner glob.`,
      );
      continue;
    }

    const match = TIMESTAMP_PREFIX_RE.exec(name);
    if (!match) {
      errors.push(
        `Migration "${name}" must follow the <YYYYMMDDHHmmss>-<description>.cjs naming convention.`,
      );
    } else {
      const prefix = match[1];
      const existing = timestamps.get(prefix) ?? [];
      existing.push(name);
      timestamps.set(prefix, existing);
    }

    const fullPath = path.join(migrationsDir, name);
    let mod;
    try {
      mod = require(fullPath);
    } catch (error) {
      errors.push(`Migration "${name}" failed to load: ${error.message}`);
      continue;
    }

    if (typeof mod?.up !== "function") {
      errors.push(`Migration "${name}" must export an up() function.`);
    }
    if (typeof mod?.down !== "function") {
      errors.push(`Migration "${name}" must export a down() function.`);
    }
  }

  for (const [prefix, names] of timestamps.entries()) {
    if (names.length > 1) {
      warnings.push(`Duplicate timestamp prefix "${prefix}": ${names.join(", ")}.`);
    }
  }

  return {
    ok: errors.length === 0,
    count: entries.length,
    errors,
    warnings,
  };
}

const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectRun) {
  const result = validateMigrations();

  for (const warning of result.warnings) {
    console.warn(`[WARN] ${warning}`);
  }

  if (!result.ok) {
    for (const error of result.errors) {
      console.error(`[ERROR] ${error}`);
    }
    process.exitCode = 1;
  } else {
    console.log(`[OK] Validated ${result.count} migration file(s).`);
  }
}
