const { resolve } = require("node:path");
const { spawnSync } = require("node:child_process");

const venv = resolve(process.env.AI_SERVICE_VENV || "ai_service/.venv");
const python = process.env.AI_SERVICE_PYTHON
  ? resolve(process.env.AI_SERVICE_PYTHON)
  : resolve(venv, process.platform === "win32" ? "Scripts/python.exe" : "bin/python");

module.exports = { python, venv };

if (require.main === module) {
  const result = spawnSync(python, process.argv.slice(2), { cwd: "ai_service", stdio: "inherit" });
  if (result.error)
    console.error("AI environment unavailable. Run npm run setup:ai.", result.error.message);
  process.exitCode = result.status ?? 1;
}
