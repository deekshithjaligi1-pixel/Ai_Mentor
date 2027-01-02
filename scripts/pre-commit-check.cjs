#!/usr/bin/env node
/**
 * Local pre-commit workflow runner.
 * Runs the same checks as GitHub CI before a commit so PRs don't fail on CI.
 *
 * Usage:
 *   node scripts/pre-commit-check.cjs
 *   node scripts/pre-commit-check.cjs --skip-build
 */

const { spawnSync } = require("child_process");
const path = require("path");

const rootDir = path.resolve(__dirname, "..");
const skipBuild = process.argv.includes("--skip-build");
const isWin = process.platform === "win32";
const npmCmd = isWin ? "npm.cmd" : "npm";

const checks = [
  { name: "Check formatting (Prettier)", cmd: npmCmd, args: ["run", "format:check"] },
  { name: "Lint backend", cmd: npmCmd, args: ["run", "lint:backend"] },
  { name: "Lint backendAdmin", cmd: npmCmd, args: ["run", "lint:backend-admin"] },
  { name: "Lint frontend", cmd: npmCmd, args: ["run", "lint:frontend"] },
  { name: "Lint frontendAdmin", cmd: npmCmd, args: ["run", "lint:admin"] },
];

if (!skipBuild) {
  checks.push({ name: "Build frontend & frontendAdmin", cmd: npmCmd, args: ["run", "build"] });
}

checks.push({
  name: "Check ai_service (pytest)",
  cmd: process.execPath,
  args: [path.join("scripts", "python.cjs"), "-m", "pytest"],
});

console.log("Running pre-commit CI checks...\n");

for (const check of checks) {
  console.log(`==> ${check.name}`);
  const result = spawnSync(check.cmd, check.args, {
    cwd: rootDir,
    stdio: "inherit",
    shell: isWin && check.name !== "Check ai_service (pytest)",
  });

  if (result.status !== 0) {
    console.error(`\n[FAILED] ${check.name} (exit code ${result.status ?? 1})`);
    console.error("Fix the issue above before committing.\n");
    process.exit(result.status || 1);
  }
  console.log(`[PASS] ${check.name}\n`);
}

console.log("All pre-commit CI checks passed!");
