const { spawn } = require("node:child_process");
const { python } = require("./python.cjs");
const { checkHealth } = require("./health.cjs");

const npmCli = process.env.npm_execpath;
if (!npmCli) {
  console.error("[FAILED] npm executable path is unavailable.");
  process.exit(1);
}

const mode = process.argv[2] || "all";
const modeServices = {
  all: ["userApi", "userWeb", "adminApi", "adminWeb", "aiApi"],
  user: ["userApi", "userWeb"],
  admin: ["adminApi", "adminWeb"],
  backend: ["userApi"],
  frontend: ["userWeb"],
  "backend-admin": ["adminApi"],
  "frontend-admin": ["adminWeb"],
  ai: ["aiApi"],
};
if (!modeServices[mode]) {
  console.error(`[FAILED] Unknown development mode: ${mode}`);
  process.exit(1);
}

const C = {
  reset: "\x1b[0m",
  bold: "\x1b[1m",
  dim: "\x1b[2m",
  cyan: "\x1b[36m",
  blue: "\x1b[34m",
  magenta: "\x1b[35m",
  yellow: "\x1b[33m",
  green: "\x1b[32m",
  red: "\x1b[31m",
  gray: "\x1b[90m",
};
const services = {
  userApi: {
    group: "USER APPLICATION",
    label: "API",
    folder: "backend",
    url: "http://localhost:5000",
    health: "http://localhost:5000/health/ready",
    color: C.cyan,
  },
  userWeb: {
    group: "USER APPLICATION",
    label: "WEB",
    folder: "frontend",
    backend: "userApi",
    url: "http://localhost:5173",
    color: C.magenta,
  },
  adminApi: {
    group: "ADMIN APPLICATION",
    label: "API",
    folder: "backendAdmin",
    url: "http://localhost:5001",
    health: "http://localhost:5001/health/ready",
    color: C.blue,
  },
  adminWeb: {
    group: "ADMIN APPLICATION",
    label: "WEB",
    folder: "frontendAdmin",
    backend: "adminApi",
    url: "http://localhost:5174",
    color: C.yellow,
  },
  aiApi: {
    group: "AI SERVICE",
    label: "API",
    folder: "ai_service",
    url: "http://127.0.0.1:8000",
    health: "http://127.0.0.1:8000/",
    color: C.green,
    command: "python",
  },
};
const portOverrides = {
  userApi: process.env.BACKEND_PORT,
  adminApi: process.env.ADMIN_API_PORT,
  userWeb: process.env.FRONTEND_PORT,
  adminWeb: process.env.ADMIN_WEB_PORT,
  aiApi: process.env.AI_SERVICE_PORT,
};
for (const [key, port] of Object.entries(portOverrides)) {
  if (!port) continue;
  if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535)
    throw new Error("Invalid port for " + key);
  const service = services[key];
  const origin = new URL(service.url);
  origin.port = port;
  service.url = origin.origin;
  if (service.health) service.health = service.url + new URL(service.health).pathname;
}
const selected = modeServices[mode];
const state = Object.fromEntries(
  Object.keys(services).map((key) => [
    key,
    {
      status: selected.includes(key) ? (services[key].backend ? "waiting" : "starting") : "idle",
      detail: services[key].backend
        ? `Waiting for ${services[services[key].backend].group.replace(" APPLICATION", "")} API`
        : "Starting process",
      runStartedAt: null,
      elapsed: null,
      phases: {},
    },
  ]),
);
const children = new Map();
const externallyRunning = new Set();

let stopping = false;
let frame = 0;
let renderedLines = 0;
let animation = null;
let finalShown = false;
const interactive = Boolean(process.stdout.isTTY && !process.env.NO_COLOR);
const READY_TIMEOUT_MS = 120000;
const ansi =
  /[\u001B\u009B][[\]()#;?]*(?:(?:(?:[a-zA-Z\d]*(?:;[-a-zA-Z\d\/#&.:=?%@~_]+)*)?\u0007)|(?:(?:\d{1,4}(?:;\d{0,4})*)?[\dA-PR-TZcf-nq-uy=><~]))/g;
const stripAnsi = (value) => value.replace(ansi, "").trimEnd();

const orbit = [0, 1, 2, 5, 8, 7, 6, 3];
function lattice(status) {
  if (status === "ready") return `${C.green}✓${C.reset}       `;
  if (status === "failed") return `${C.red}✕${C.reset}       `;
  if (status === "waiting" || status === "idle") return `${C.gray}○○○ ○·○ ○○○${C.reset}`;
  const cells = Array(9).fill(`${C.gray}○${C.reset}`);
  cells[4] = `${C.gray}·${C.reset}`;
  cells[orbit[frame % orbit.length]] = `${C.bold}●${C.reset}`;
  cells[orbit[(frame + 7) % orbit.length]] = "•";
  return `${cells.slice(0, 3).join("")} ${cells.slice(3, 6).join("")} ${cells.slice(6).join("")}`;
}
function formatDuration(ms) {
  return `${(Math.max(0, ms) / 1000).toFixed(1)}s`;
}
function timingLabel(key) {
  const data = state[key];
  if (externallyRunning.has(key)) return "Already running";
  if (data.runStartedAt == null) return "Not started";
  const duration = data.elapsed ?? Date.now() - data.runStartedAt;
  if (data.status === "ready") return `Ready in ${formatDuration(duration)}`;
  if (data.status === "failed") return `Failed after ${formatDuration(duration)}`;
  return `${formatDuration(duration)} elapsed`;
}
function beginStartupCycle(key) {
  state[key].runStartedAt = Date.now();
  state[key].elapsed = null;
  state[key].phases = {};
}
function title() {
  if (mode === "all") return "AI MENTOR | ALL SERVICES";
  if (mode === "user") return "AI MENTOR | USER APPLICATION";
  if (mode === "admin") return "AI MENTOR | ADMIN APPLICATION";
  if (mode === "ai") return "AI MENTOR | AI SERVICE";
  return `AI MENTOR | ${services[selected[0]].group.replace(" APPLICATION", "")} ${services[selected[0]].label}`;
}
function markPhase(key, name, event = "start") {
  const phases = state[key].phases;
  const now = Date.now();
  phases[name] ??= {};
  if (event === "start" && phases[name].startedAt == null) phases[name].startedAt = now;
  if (event === "end" && phases[name].endedAt == null) {
    phases[name].startedAt ??= state[key].runStartedAt ?? now;
    phases[name].endedAt = now;
  }
}
function phaseDuration(key, name) {
  const phase = state[key].phases[name];
  if (!phase?.startedAt || !phase?.endedAt) return null;
  return `${((phase.endedAt - phase.startedAt) / 1000).toFixed(1)}s`;
}
function phaseSummary(key) {
  if (services[key].label !== "API" || state[key].status !== "ready") return null;
  const parts = [
    ["DB Connect", phaseDuration(key, "database")],
    [key === "aiApi" ? "Startup" : "Schema", phaseDuration(key, "schema")],
    ["Health", phaseDuration(key, "health")],
  ].filter(([, value]) => value);
  return parts.length
    ? `${"".padEnd(22)}${parts.map(([label, value]) => `${label} ${value}`).join("  |  ")}`
    : null;
}
function commandFor(key) {
  if (key !== "aiApi") return { executable: process.execPath, args: [npmCli, "run", "dev"] };
  if (!require("node:fs").existsSync(python))
    throw new Error(
      "AI service Python environment not found. Run npm run setup:ai or set AI_SERVICE_PYTHON.",
    );
  return { executable: python, args: ["-m", "backend.graceful_server"] };
}

function servicePrefix(key) {
  if (services[key].group === "USER APPLICATION") return "USER";
  if (services[key].group === "ADMIN APPLICATION") return "ADMIN";
  return "AI";
}

function serviceUrl(key) {
  // Keep the full protocol so VS Code recognizes this as a clickable terminal URL.
  return services[key].url;
}

function readyFooter(allReady) {
  if (!allReady) {
    return [
      `${C.dim}Live startup status${C.reset}`,
      `${C.dim}Press Ctrl+C to stop services started by this terminal.${C.reset}`,
    ];
  }

  const ownedCount = children.size;
  const reusedCount = externallyRunning.size;

  if (ownedCount === 0 && reusedCount > 0) {
    return [
      `${C.green}${C.bold}EXISTING SERVICES ARE HEALTHY${C.reset}`,
      "This terminal started no process. Stop services from the terminal that originally launched them.",
    ];
  }

  if (reusedCount > 0) {
    return [
      `${C.green}${C.bold}SELECTED SERVICES ARE READY${C.reset}`,
      "Ctrl+C stops only services started by this terminal. Reused services remain running.",
    ];
  }

  return [
    `${C.green}${C.bold}ALL SELECTED SERVICES ARE READY${C.reset}`,
    "Per-cycle readiness times are shown above. Press Ctrl+C to stop.",
  ];
}

function serviceRow(key, statusColor) {
  const service = services[key];
  const data = state[key];
  const mark = lattice(data.status).padEnd(10);
  const role = service.label.padEnd(4);
  const status = data.status.toUpperCase().padEnd(10);
  const detail = data.detail.slice(0, 28).padEnd(28);
  return `  ${mark} ${service.color}${role}${C.reset} ${statusColor}${status}${C.reset}${detail}${C.dim}${timingLabel(key).padStart(16)}${C.reset}`;
}

function countPhysicalLines(lines) {
  const cols = process.stdout.columns || 80;
  return lines.reduce((total, line) => {
    const rawLen = stripAnsi(line).length;
    return total + Math.max(1, Math.ceil(rawLen / cols));
  }, 0);
}

function dashboardLines() {
  const lines = [
    `${C.bold}${title()}${C.reset}`,
    `${C.gray}────────────────────────────────────────────────────────────${C.reset}`,
  ];
  const groups = [...new Set(selected.map((key) => services[key].group))];
  for (const group of groups) {
    lines.push(`${C.bold}${group}${C.reset}`);
    for (const key of selected.filter((item) => services[item].group === group)) {
      const service = services[key];
      const data = state[key];
      const statusColor =
        data.status === "ready"
          ? C.green
          : data.status === "failed"
            ? C.red
            : data.status === "waiting"
              ? C.gray
              : service.color;
      lines.push(serviceRow(key, statusColor));
      const phases = phaseSummary(key);
      if (phases) lines.push(`${C.dim}${phases}${C.reset}`);
    }
    if (group !== groups.at(-1)) lines.push("");
  }
  lines.push(`${C.gray}────────────────────────────────────────────────────────────${C.reset}`);
  const allReady = selected.every((key) => state[key].status === "ready");
  lines.push(...readyFooter(allReady));
  return lines;
}
function clearDashboard() {
  if (!interactive || renderedLines === 0) return;
  // Move to column 0, move up by the exact number of physical rendered lines, then clear down
  process.stdout.write(`\x1b[0G\x1b[${renderedLines}A\x1b[J`);
  renderedLines = 0;
}
function render() {
  if (stopping || !interactive) return;
  clearDashboard();
  const lines = dashboardLines();
  process.stdout.write(`${lines.join("\n")}\n`);
  renderedLines = countPhysicalLines(lines);
  frame += 1;
}
function log(key, text, target = process.stdout) {
  const clean = stripAnsi(text).trim();
  if (!clean) return;
  if (
    /^> .*@.* (dev|start)$|^> (nodemon server\.js|vite)$|^\[nodemon\]|^(VITE v|➜\s*(Local|Network|press h))|Console Ninja|Database connected successfully|injected env/.test(
      clean,
    )
  )
    return;
  if (/^\[INFO\] (Allowed frontend origins|Keep this terminal open|HMR update means)/.test(clean))
    return;
  clearDashboard();
  target.write(
    `${services[key].color}[${servicePrefix(key)}/${services[key].label}]${C.reset} ${clean}\n`,
  );
  render();
}
function setState(key, status, detail) {
  const current = state[key];
  current.status = status;
  current.detail = detail;
  if ((status === "ready" || status === "failed") && current.elapsed == null) {
    current.elapsed = current.runStartedAt == null ? 0 : Date.now() - current.runStartedAt;
  }
  render();
}
async function awaitReady(key) {
  const service = services[key];
  const deadline = Date.now() + READY_TIMEOUT_MS;
  markPhase(key, "health", "start");
  while (!stopping && Date.now() < deadline) {
    if (await checkHealth(service)) {
      if (stopping) return;
      markPhase(key, "health", "end");
      markPhase(key, "process", "end");
      setState(key, "ready", serviceUrl(key));
      const dependent = selected.find((k) => services[k].backend === key);
      if (dependent) spawnService(dependent);
      finishIfReady();
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  if (!stopping) failService(key, "Readiness timed out at " + (service.health || service.url));
}

function stream(streamValue, key, target, onLine) {
  let pending = "";
  streamValue.on("data", (chunk) => {
    pending += chunk.toString();
    const lines = pending.split(/\r?\n/);
    pending = lines.pop() || "";
    for (const raw of lines) {
      Promise.resolve(onLine(stripAnsi(raw))).catch((error) => failService(key, error.message));
      log(key, raw, target);
    }
  });
}
function spawnService(key) {
  if (children.has(key) || state[key].status === "ready") return;
  const service = services[key];
  beginStartupCycle(key);
  markPhase(key, "process", "start");
  setState(key, "starting", service.label === "API" ? "Launching backend" : "Launching Vite");
  const command = commandFor(key);
  const serviceEnv = { ...process.env };
  if (key === "aiApi") Object.assign(serviceEnv, { PYTHONUTF8: "1", PYTHONIOENCODING: "utf-8" });
  else if (service.backend) {
    if (portOverrides[service.backend])
      serviceEnv.VITE_API_BASE_URL = services[service.backend].url;
    if (key === "userWeb" && portOverrides.adminWeb)
      serviceEnv.VITE_ADMIN_APP_URL = services.adminWeb.url;
    if (portOverrides[key]) command.args.push("--", "--port", portOverrides[key]);
  } else {
    if (portOverrides[key]) serviceEnv.PORT = portOverrides[key];
    if (portOverrides.aiApi) serviceEnv.AI_SERVICE_URL = services.aiApi.url;
    if (key === "userApi" && portOverrides.userWeb) serviceEnv.FRONTEND_URL = services.userWeb.url;
    if (key === "adminApi" && portOverrides.adminWeb)
      serviceEnv.FRONTEND_ADMIN_URL = services.adminWeb.url;
  }
  const child = spawn(command.executable, command.args, {
    cwd: service.folder,
    env: serviceEnv,
    stdio: ["inherit", "pipe", "pipe"],
    windowsHide: false,
    detached: process.platform !== "win32",
  });
  children.set(key, child);
  const onLine = async (text) => {
    if (text.includes("[nodemon] restarting due to changes")) {
      beginStartupCycle(key);
      markPhase(key, "process", "start");
      setState(key, "restarting", "Source changed");
    }
    if (text.includes("[CHECK] Connecting")) {
      markPhase(key, "database", "start");
      setState(key, "starting", "Connecting to database");
    }
    if (text.includes("Database connected") || text.includes("database connected")) {
      markPhase(key, "database", "end");
      markPhase(key, "schema", "start");
    }
    if (text.includes("schema synchronized")) {
      markPhase(key, "schema", "end");
      state[key].detail = "Database synchronized";
    }
    if (
      key === "aiApi" &&
      /^INFO:\s+\d+\.\d+\.\d+\.\d+:\d+ - "(?:GET \/status\/|GET \/transcript\/|POST \/generate)/.test(
        text,
      )
    )
      return;
  };
  stream(child.stdout, key, process.stdout, onLine);
  stream(child.stderr, key, process.stderr, onLine);
  child.on("error", (error) => failService(key, error.message));
  child.on("exit", (code, signal) => {
    children.delete(key);
    if (!stopping)
      failService(key, `Exited with code ${code ?? "unknown"}${signal ? ` (${signal})` : ""}`);
    if (children.size === 0 && stopping) process.exit(process.exitCode || 0);
  });
  void awaitReady(key).catch((error) => failService(key, error.message));
}
async function standaloneFrontend(key) {
  const apiKey = services[key].backend;
  setState(key, "checking", `Checking ${serviceUrl(apiKey)}`);
  if (!(await checkHealth(services[apiKey]))) {
    failService(
      key,
      `Backend unavailable. Run npm run dev:${apiKey === "userApi" ? "backend" : "backend-admin"}`,
    );
    return;
  }
  spawnService(key);
}
function finishIfReady() {
  if (finalShown || !selected.every((key) => state[key].status === "ready")) return;
  finalShown = true;
  if (animation) {
    clearInterval(animation);
    animation = null;
  }
  render();
  if (!interactive) console.log("[READY]", selected.map((k) => serviceUrl(k)).join(" "));
  if (interactive) process.stdout.write("\x1b[?25h");
}
function failService(key, detail) {
  if (detail.includes("EADDRINUSE")) {
    detail = `Port already in use for ${serviceUrl(key)}. Another ${services[key].label} process is running there.`;
  }
  setState(key, "failed", detail);
  clearDashboard();
  process.stderr.write(
    `${C.red}${C.bold}[FAILED] ${services[key].group} ${services[key].label}:${C.reset} ${detail}\n`,
  );
  render();
  process.exitCode = 1;
  stopAll();
}
function stopAll(signal = "SIGTERM") {
  if (stopping) return;
  stopping = true;
  if (animation) clearInterval(animation);
  clearDashboard();
  process.stdout.write("\x1b[?25h[STOPPING] Development services\n");
  for (const child of children.values()) {
    if (!child.pid || child.killed) continue;
    if (process.platform === "win32")
      require("node:child_process").spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"]);
    else
      try {
        process.kill(-child.pid, signal);
      } catch (error) {
        if (error.code !== "ESRCH") throw error;
      }
  }
}
async function detectExistingServices() {
  for (const key of selected) {
    const service = services[key];
    if (!(await checkHealth(service))) continue;
    externallyRunning.add(key);
    state[key].runStartedAt = null;
    state[key].elapsed = null;
    setState(key, "ready", `${serviceUrl(key)} | already running`);

    if (key === "userApi" || key === "adminApi") {
      const dependent = key === "userApi" ? "userWeb" : "adminWeb";
      if (selected.includes(dependent) && !externallyRunning.has(dependent)) {
        setState(dependent, "waiting", "Backend already available");
      }
    }
  }
}

function printExistingServiceNotice() {
  if (externallyRunning.size === 0) return;
  clearDashboard();
  for (const key of externallyRunning) {
    process.stdout.write(
      `${services[key].color}[${servicePrefix(key)}/${services[key].label}]${C.reset} ALREADY RUNNING | ${serviceUrl(key)} | Reusing existing process\n`,
    );
  }
  render();
}

async function main() {
  if (interactive) process.stdout.write("\x1b[?25l");
  render();
  animation = setInterval(render, 300);

  await detectExistingServices();
  printExistingServiceNotice();

  if (mode === "frontend") {
    if (externallyRunning.has("userWeb")) {
      finishIfReady();
      return;
    }
    return standaloneFrontend("userWeb");
  }
  if (mode === "frontend-admin") {
    if (externallyRunning.has("adminWeb")) {
      finishIfReady();
      return;
    }
    return standaloneFrontend("adminWeb");
  }

  for (const key of selected) {
    if (services[key].backend || externallyRunning.has(key)) continue;
    spawnService(key);
  }

  for (const apiKey of ["userApi", "adminApi"]) {
    if (!selected.includes(apiKey) || !externallyRunning.has(apiKey)) continue;
    const webKey = apiKey === "userApi" ? "userWeb" : "adminWeb";
    if (selected.includes(webKey) && !externallyRunning.has(webKey)) spawnService(webKey);
  }

  finishIfReady();
}
process.on("SIGINT", () => stopAll("SIGINT"));
process.on("SIGTERM", () => stopAll("SIGTERM"));
process.on("exit", () => {
  if (interactive) process.stdout.write("\x1b[?25h");
});
main().catch((error) => {
  process.stderr.write(`[FAILED] ${error.message}\n`);
  process.exit(1);
});
