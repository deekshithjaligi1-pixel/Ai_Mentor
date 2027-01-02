import { test } from "node:test";
import assert from "node:assert/strict";
import { runAutoSeed } from "../../backend/utils/runAutoSeed.js";

test("AUTO_SEED=true runs admin startup seeding", async () => {
  let calls = 0;
  const ran = await runAutoSeed({
    env: { AUTO_SEED: "true" },
    seed: async () => {
      calls += 1;
    },
    logger: { info() {}, warn() {} },
  });

  assert.equal(ran, true);
  assert.equal(calls, 1);
});

test("AUTO_SEED=false skips admin startup seeding", async () => {
  let calls = 0;
  const ran = await runAutoSeed({
    env: { AUTO_SEED: "false" },
    seed: async () => {
      calls += 1;
    },
  });

  assert.equal(ran, false);
  assert.equal(calls, 0);
});

test("unset AUTO_SEED skips admin startup seeding", async () => {
  let calls = 0;
  const ran = await runAutoSeed({
    env: {},
    seed: async () => {
      calls += 1;
    },
  });

  assert.equal(ran, false);
  assert.equal(calls, 0);
});

test("admin seeding failure is logged and does not fail startup", async () => {
  let warning;
  const ran = await runAutoSeed({
    env: { AUTO_SEED: "true" },
    seed: async () => {
      throw new Error("admin seed failed");
    },
    logger: {
      info() {},
      warn(details, message) {
        warning = { details, message };
      },
    },
  });

  assert.equal(ran, false);
  assert.equal(warning.details.err.message, "admin seed failed");
  assert.match(warning.message, /continuing server startup/);
});
