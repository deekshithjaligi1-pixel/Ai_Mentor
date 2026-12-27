const { existsSync, readFileSync } = require("node:fs");
const { join } = require("node:path");
const { spawnSync } = require("node:child_process");

const root = process.cwd();
const npmCli = process.env.npm_execpath;
if (!npmCli) {
  console.error("[FAILED] npm executable path is unavailable.");
  process.exit(1);
}

const npmProjects = [".", "backend", "frontend", "backendAdmin", "frontendAdmin"];
const aiOnly = process.argv.includes("--ai-only");
const { python: aiPython, venv: aiVenv } = require("./python.cjs");

function run(command, args, cwd, label, env = process.env) {
  console.log(`\n[INSTALL] ${label}`);
  const result = spawnSync(command, args, {
    cwd,
    env,
    stdio: "inherit",
    windowsHide: false,
  });
  if (result.error || result.status !== 0) {
    console.error(`[FAILED] ${label}`);
    if (result.error) console.error(result.error.message);
    process.exit(result.status || 1);
  }
  console.log(`[OK] ${label}`);
}

function findCommand(command) {
  if (existsSync(command)) {
    return true;
  }

  const checker = process.platform === "win32" ? "where.exe" : "which";
  const result = spawnSync(checker, [command], {
    stdio: "ignore",
    windowsHide: true,
  });

  return result.status === 0;
}

function requireTool(command, label) {
  if (!findCommand(command)) {
    console.error(`[FAILED] Missing required tool: ${label} (${command})`);
    process.exit(1);
  }
  console.log(`[OK] Tool available | ${label}`);
}

function validateEnvNames(file) {
  if (!existsSync(file)) {
    console.error(`[FAILED] Missing AI environment file: ${file}`);
    console.error(
      "[NEXT] Copy ai_service/backend/.env.example to ai_service/backend/.env and add GEMINI_API_KEY.",
    );
    process.exit(1);
  }
  const configured = new Set();
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (match && match[2] && !/^your_/i.test(match[2])) configured.add(match[1]);
  }
  if (!configured.has("GEMINI_API_KEY")) {
    console.error("[FAILED] GEMINI_API_KEY is not configured in ai_service/backend/.env");
    process.exit(1);
  }
  console.log("[OK] AI environment configured | GEMINI_API_KEY=<configured>");
  for (const optional of [
    "GROQ_API_KEY",
    "CLOUDINARY_CLOUD_NAME",
    "CLOUDINARY_API_KEY",
    "CLOUDINARY_API_SECRET",
    "AI_SERVICE_KEY",
    "MAX_AVATAR_DOWNLOAD_BYTES",
    "RAG_ENABLED",
    "RAG_EMBEDDING_MODEL",
    "RAG_EMBEDDING_DIMENSIONS",
    "RAG_EMBEDDING_BATCH_SIZE",
    "RAG_TOP_K",
    "RAG_MAX_TOP_K",
    "RAG_SIMILARITY_THRESHOLD",
    "RAG_CHUNK_SIZE",
    "RAG_CHUNK_OVERLAP",
    "RAG_MAX_CONTEXT_SIZE",
    "RAG_MAX_UPLOAD_BYTES",
  ]) {
    if (configured.has(optional))
      console.log(`[OK] Optional AI setting | ${optional}=<configured>`);
  }
}

console.log("AI MENTOR | DEPENDENCY SETUP");
console.log("------------------------------------------------------------");
console.log("Installs Node applications and the isolated Python AI environment.");

requireTool("node", "Node.js");
requireTool("npm", "npm");
const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 24 || (major === 24 && minor < 12)) {
  console.error("[FAILED] Node.js 24.12 or later is required.");
  process.exit(1);
}
const interpreter = existsSync(aiPython)
  ? aiPython
  : findCommand("python3.11")
    ? "python3.11"
    : findCommand("python")
      ? "python"
      : "python3";
requireTool(interpreter, "Python");
run(
  interpreter,
  ["-c", "import sys; assert sys.version_info >= (3, 11), 'Python 3.11+ required'"],
  root,
  "Python version",
);
requireTool("ffprobe", "FFprobe");
requireTool("ffmpeg", "FFmpeg");

if (!aiOnly) {
  for (const relative of npmProjects) {
    const cwd = join(root, relative);
    if (!existsSync(join(cwd, "package.json"))) continue;
    const npmArgs = existsSync(join(cwd, "package-lock.json"))
      ? [npmCli, "ci"]
      : [npmCli, "install"];
    run(process.execPath, npmArgs, cwd, `Node packages | ${relative === "." ? "root" : relative}`);
  }
} else {
  console.log("[INFO] AI-only setup selected; Node dependency installation skipped.");
}

if (!existsSync(aiPython)) {
  if (process.env.AI_SERVICE_PYTHON) throw new Error("AI_SERVICE_PYTHON does not exist");
  run(interpreter, ["-m", "venv", aiVenv], root, `Create AI virtual environment | ${aiVenv}`);
} else {
  console.log(`\n[OK] AI virtual environment reused | ${aiVenv}`);
}

const requirements = join(root, "ai_service", "backend", "requirements.txt");
if (!existsSync(requirements)) {
  console.error(`[FAILED] Missing AI requirements: ${requirements}`);
  process.exit(1);
}
const pythonEnv = { ...process.env };
run(
  aiPython,
  ["-m", "pip", "install", "--upgrade", "pip"],
  root,
  "Upgrade AI environment pip",
  pythonEnv,
);
run(
  aiPython,
  [
    "-m",
    "pip",
    "install",
    "-r",
    requirements,
    "-r",
    join(root, "ai_service", "backend", "requirements-dev.txt"),
  ],
  root,
  "Install AI service packages",
  pythonEnv,
);

validateEnvNames(join(root, "ai_service", "backend", ".env"));
run(
  aiPython,
  [
    "-c",
    "import fastapi, uvicorn, dotenv, google.genai, groq, cloudinary, cachetools, mutagen; import backend.main; print('[OK] AI imports loaded')",
  ],
  join(root, "ai_service"),
  "Validate AI service imports",
  pythonEnv,
);

const redis = require("node:net").connect({
  host: process.env.REDIS_HOST || "127.0.0.1",
  port: Number(process.env.REDIS_PORT || 6379),
});
redis.setTimeout(2000);
redis.once("connect", () => redis.end());
redis.once("error", () =>
  console.warn("[WARN] Redis unavailable. Queued video jobs require Redis."),
);
redis.once("timeout", () => redis.destroy(new Error("Redis timeout")));

console.log("\n[READY] All detected project dependencies and the AI environment are installed.");
console.log("[NEXT] Configure the database, run npm run db:migrate, then npm run dev");
