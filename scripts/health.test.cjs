const test = require("node:test");
const assert = require("node:assert/strict");
const { checkHealth } = require("./health.cjs");

test("readiness requires a matching service, not just an occupied port", async (t) => {
  const service = { health: "http://localhost:5000/health/ready" };
  for (const [status, body, expected] of [
    [404, { status: "ready" }, false],
    [503, { status: "not_ready" }, false],
    [200, { status: "alive" }, false],
    [200, { status: "ready" }, true],
  ]) {
    const mocked = t.mock.method(globalThis, "fetch", async () => Response.json(body, { status }));
    assert.equal(await checkHealth(service), expected);
    mocked.mock.restore();
  }
});
