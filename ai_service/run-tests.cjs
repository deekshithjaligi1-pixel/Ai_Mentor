const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const serviceDir = __dirname;
const repositoryDir = path.resolve(serviceDir, "..");
const venvDir = path.resolve(repositoryDir, process.env.AI_SERVICE_VENV || "ai_service/.venv");
const venvPython = path.join(
  venvDir,
  process.platform === "win32" ? "Scripts" : "bin",
  process.platform === "win32" ? "python.exe" : "python",
);

let interpreter;
if (process.env.AI_SERVICE_PYTHON) {
  interpreter = process.env.AI_SERVICE_PYTHON;
} else if (fs.existsSync(venvPython)) {
  interpreter = venvPython;
} else {
  interpreter = process.platform === "win32" ? "python" : "python3";
}

function run(args) {
  return spawnSync(interpreter, args, {
    cwd: serviceDir,
    stdio: "inherit",
    shell: false,
  });
}

function exitFor(result) {
  if (result.error) {
    if (result.error.code === "ENOENT") {
      console.error(
        `Python interpreter not found: ${interpreter}. Install Python 3.11 or set AI_SERVICE_PYTHON to its executable path.`,
      );
    } else {
      console.error(`Could not start Python interpreter ${interpreter}: ${result.error.message}`);
    }
    process.exit(1);
  }

  if (result.signal) {
    const signalNumber = require("node:os").constants.signals[result.signal] || 1;
    process.exit(128 + signalNumber);
  }

  return result.status ?? 1;
}

const versionResult = run(["--version"]);
const versionExit = exitFor(versionResult);
if (versionExit !== 0) process.exit(versionExit);
console.log(`Using Python interpreter: ${interpreter}`);

const pytestCheck = run(["-c", "import pytest"]);
if (pytestCheck.error || pytestCheck.status !== 0) {
  if (pytestCheck.error) exitFor(pytestCheck);
  const installInterpreter = interpreter.includes(" ") ? `"${interpreter}"` : interpreter;
  console.error(
    `pytest is not installed for ${interpreter}. Install it with: ${installInterpreter} -m pip install -r backend/requirements-dev.txt`,
  );
  process.exit(pytestCheck.status ?? 1);
}

const pytestResult = run(["-m", "pytest", ...process.argv.slice(2)]);
process.exit(exitFor(pytestResult));
