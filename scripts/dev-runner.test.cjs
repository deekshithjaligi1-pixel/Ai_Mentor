const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { stripVTControlCharacters } = require("node:util");

test("interactive dashboard renders a ready admin API without stopping the runner", () => {
  // Simulate a healthy, already-running API so this test never needs a port or a database.
  const result = spawnSync(
    process.execPath,
    [
      "-e",
      `process.stdout.isTTY = true;
       globalThis.fetch = async () => Response.json({ status: "ready" });
       require(process.argv[1]);`,
      require.resolve("./dev-runner.cjs"),
      "backend-admin",
    ],
    {
      env: { ...process.env, NO_COLOR: "", npm_execpath: process.execPath },
      encoding: "utf8",
      timeout: 10000,
    },
  );

  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  const output = stripVTControlCharacters(result.stdout);
  assert.match(output, /API\s+READY\s+http:/);
  assert.match(output, /EXISTING SERVICES ARE HEALTHY/);
});
