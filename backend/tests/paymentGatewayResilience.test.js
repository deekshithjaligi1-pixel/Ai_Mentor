import { test } from "node:test";
import assert from "node:assert/strict";

const {
  GatewayTimeoutError,
  buildStripeOptions,
  createPaymentGatewayServices,
  getGatewayConfig,
  isRetryableGatewayError,
  runWithRetry,
} = await import("../services/paymentGatewayServices.js");

const statusError = (statusCode) =>
  Object.assign(new Error(`status ${statusCode}`), { statusCode });
const networkError = (code) => Object.assign(new Error(code), { code });

const withEnv = async (values, run) => {
  const saved = {};
  for (const key of Object.keys(values)) {
    saved[key] = process.env[key];
    if (values[key] === undefined) delete process.env[key];
    else process.env[key] = values[key];
  }
  try {
    return await run();
  } finally {
    for (const key of Object.keys(values)) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
};

const recordSleep = () => {
  const delays = [];
  return { delays, sleep: async (ms) => delays.push(ms) };
};

const retryOptions = (overrides = {}) => ({
  provider: "Razorpay",
  timeoutMs: 1000,
  maxRetries: 2,
  baseDelayMs: 250,
  ...overrides,
});

const hangForever = () => new Promise(() => {});

// ---------------------------------------------------------------- configuration

test("gateway limits have safe defaults", async () => {
  await withEnv(
    {
      STRIPE_TIMEOUT_MS: undefined,
      STRIPE_MAX_NETWORK_RETRIES: undefined,
      RAZORPAY_TIMEOUT_MS: undefined,
      RAZORPAY_MAX_RETRIES: undefined,
      PAYMENT_GATEWAY_RETRY_BASE_DELAY_MS: undefined,
    },
    () => {
      assert.deepEqual(getGatewayConfig(), {
        stripeTimeoutMs: 8000,
        stripeMaxNetworkRetries: 2,
        razorpayTimeoutMs: 8000,
        razorpayMaxRetries: 2,
        retryBaseDelayMs: 250,
      });
    },
  );
});

test("gateway limits can be set from the environment and ignore invalid values", async () => {
  await withEnv(
    {
      STRIPE_TIMEOUT_MS: "5000",
      STRIPE_MAX_NETWORK_RETRIES: "1",
      RAZORPAY_TIMEOUT_MS: "0",
      RAZORPAY_MAX_RETRIES: "abc",
      PAYMENT_GATEWAY_RETRY_BASE_DELAY_MS: "-5",
    },
    () => {
      const config = getGatewayConfig();
      assert.equal(config.stripeTimeoutMs, 5000);
      assert.equal(config.stripeMaxNetworkRetries, 1);
      assert.equal(config.razorpayTimeoutMs, 8000);
      assert.equal(config.razorpayMaxRetries, 2);
      assert.equal(config.retryBaseDelayMs, 250);
    },
  );
});

test("the Stripe client is configured with the timeout and automatic retries", () => {
  assert.deepEqual(buildStripeOptions({ stripeTimeoutMs: 7000, stripeMaxNetworkRetries: 3 }), {
    timeout: 7000,
    maxNetworkRetries: 3,
  });
});

// ---------------------------------------------------------------- what is retried

test("transient failures are retryable and fatal ones are not", () => {
  for (const error of [
    statusError(408),
    statusError(429),
    statusError(500),
    statusError(503),
    networkError("ECONNRESET"),
    networkError("ETIMEDOUT"),
    networkError("ENOTFOUND"),
    new GatewayTimeoutError("Razorpay", 10),
  ]) {
    assert.equal(isRetryableGatewayError(error), true, String(error.message));
  }

  for (const error of [
    statusError(400),
    statusError(401),
    statusError(403),
    statusError(404),
    statusError(422),
    new Error("something unexpected"),
    undefined,
  ]) {
    assert.equal(isRetryableGatewayError(error), false, String(error?.message));
  }
});

// ---------------------------------------------------------------- retry behavior

test("a successful call is made once with no waiting", async () => {
  const { delays, sleep } = recordSleep();
  let calls = 0;

  const result = await runWithRetry(async () => {
    calls += 1;
    return "ok";
  }, retryOptions({ sleep }));

  assert.equal(result, "ok");
  assert.equal(calls, 1);
  assert.deepEqual(delays, []);
});

test("transient failures are retried with exponential backoff and then succeed", async () => {
  for (const failure of [statusError(429), statusError(503), networkError("ECONNRESET")]) {
    const { delays, sleep } = recordSleep();
    let calls = 0;

    const result = await runWithRetry(async () => {
      calls += 1;
      if (calls <= 2) throw failure;
      return "order";
    }, retryOptions({ sleep }));

    assert.equal(result, "order");
    assert.equal(calls, 3);
    assert.deepEqual(delays, [250, 500]);
  }
});

test("retries stop after the limit and the last error is rethrown unchanged", async () => {
  const { delays, sleep } = recordSleep();
  const failure = statusError(503);
  let calls = 0;

  await assert.rejects(
    runWithRetry(
      async () => {
        calls += 1;
        throw failure;
      },
      retryOptions({ sleep, maxRetries: 2 }),
    ),
    (error) => error === failure,
  );

  assert.equal(calls, 3);
  assert.deepEqual(delays, [250, 500]);
});

test("fatal failures are not retried", async () => {
  for (const failure of [statusError(400), statusError(401), statusError(404), new Error("boom")]) {
    const { delays, sleep } = recordSleep();
    let calls = 0;

    await assert.rejects(
      runWithRetry(async () => {
        calls += 1;
        throw failure;
      }, retryOptions({ sleep })),
      (error) => error === failure,
    );

    assert.equal(calls, 1);
    assert.deepEqual(delays, []);
  }
});

test("the backoff delay never grows past the cap", async () => {
  const { delays, sleep } = recordSleep();

  await assert.rejects(
    runWithRetry(
      async () => {
        throw statusError(503);
      },
      retryOptions({ sleep, maxRetries: 6, baseDelayMs: 1000 }),
    ),
  );

  assert.ok(delays.every((delay) => delay <= 2000));
  assert.equal(delays.at(-1), 2000);
});

// ---------------------------------------------------------------- timeouts

test("a call that never answers is cut off at the timeout with a typed error", async () => {
  const started = Date.now();

  await assert.rejects(
    runWithRetry(hangForever, retryOptions({ timeoutMs: 30, maxRetries: 0 })),
    (error) =>
      error instanceof GatewayTimeoutError &&
      error.code === "GATEWAY_TIMEOUT" &&
      error.provider === "Razorpay",
  );

  assert.ok(Date.now() - started < 1000);
});

test("a timed-out attempt is retried and a later attempt can succeed", async () => {
  const { delays, sleep } = recordSleep();
  let calls = 0;

  const result = await runWithRetry(
    () => {
      calls += 1;
      return calls === 1 ? hangForever() : Promise.resolve("recovered");
    },
    retryOptions({ timeoutMs: 30, sleep }),
  );

  assert.equal(result, "recovered");
  assert.equal(calls, 2);
  assert.deepEqual(delays, [250]);
});

test("repeated timeouts end in a bounded number of attempts", async () => {
  const { sleep } = recordSleep();
  let calls = 0;

  await assert.rejects(
    runWithRetry(
      () => {
        calls += 1;
        return hangForever();
      },
      retryOptions({ timeoutMs: 20, maxRetries: 2, sleep }),
    ),
    (error) => error instanceof GatewayTimeoutError,
  );

  assert.equal(calls, 3);
});

test("a slow answer that arrives before the timeout is accepted", async () => {
  const result = await runWithRetry(
    () => new Promise((resolve) => setTimeout(() => resolve("slow but fine"), 20)),
    retryOptions({ timeoutMs: 500 }),
  );

  assert.equal(result, "slow but fine");
});

test("a late failure after a timeout does not cause an unhandled rejection", async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on("unhandledRejection", onUnhandled);

  try {
    await assert.rejects(
      runWithRetry(
        () =>
          new Promise((_, reject) => {
            setTimeout(() => reject(new Error("late failure")), 40);
          }),
        retryOptions({ timeoutMs: 10, maxRetries: 0 }),
      ),
      (error) => error instanceof GatewayTimeoutError,
    );
    await new Promise((resolve) => setTimeout(resolve, 100));
  } finally {
    process.off("unhandledRejection", onUnhandled);
  }

  assert.equal(unhandled, 0);
});

// ---------------------------------------------------------------- the service itself

const smallConfig = () => ({
  stripeTimeoutMs: 20,
  stripeMaxNetworkRetries: 2,
  razorpayTimeoutMs: 20,
  razorpayMaxRetries: 2,
  retryBaseDelayMs: 1,
});

const makeServices = ({ razorpay, stripe } = {}) => {
  const { delays, sleep } = recordSleep();
  const services = createPaymentGatewayServices({
    getRazorpayClient: () => razorpay,
    getStripeClient: () => stripe,
    getConfig: smallConfig,
    sleep,
  });
  return { services, delays };
};

test("creating a Razorpay order retries a transient failure and passes the options through", async () => {
  const seen = [];
  const razorpay = {
    orders: {
      async create(options) {
        seen.push(options);
        if (seen.length === 1) throw statusError(503);
        return { id: "order_1" };
      },
    },
  };
  const { services } = makeServices({ razorpay });

  const order = await services.createRazorpayOrder({ amount: 49900, currency: "INR" });

  assert.deepEqual(order, { id: "order_1" });
  assert.equal(seen.length, 2);
  assert.deepEqual(seen[0], { amount: 49900, currency: "INR" });
});

test("creating a Razorpay order does not retry a rejected request", async () => {
  const failure = statusError(400);
  let calls = 0;
  const razorpay = {
    orders: {
      async create() {
        calls += 1;
        throw failure;
      },
    },
  };
  const { services, delays } = makeServices({ razorpay });

  await assert.rejects(services.createRazorpayOrder({ amount: 1 }), (error) => error === failure);

  assert.equal(calls, 1);
  assert.deepEqual(delays, []);
});

test("a hung Razorpay order request fails in bounded time instead of hanging", async () => {
  let calls = 0;
  const razorpay = {
    orders: {
      create() {
        calls += 1;
        return hangForever();
      },
    },
  };
  const { services } = makeServices({ razorpay });
  const started = Date.now();

  await assert.rejects(
    services.createRazorpayOrder({ amount: 1 }),
    (error) => error instanceof GatewayTimeoutError,
  );

  assert.equal(calls, 3);
  assert.ok(Date.now() - started < 2000);
});

test("fetching a Razorpay payment or order is retried too", async () => {
  const counts = { payment: 0, order: 0 };
  const razorpay = {
    payments: {
      async fetch(id) {
        counts.payment += 1;
        if (counts.payment === 1) throw networkError("ECONNRESET");
        return { id };
      },
    },
    orders: {
      async fetch(id) {
        counts.order += 1;
        if (counts.order === 1) throw statusError(500);
        return { id };
      },
    },
  };
  const { services } = makeServices({ razorpay });

  assert.deepEqual(await services.fetchRazorpayPayment("pay_1"), { id: "pay_1" });
  assert.deepEqual(await services.fetchRazorpayOrder("order_1"), { id: "order_1" });
  assert.deepEqual(counts, { payment: 2, order: 2 });
});

test("a missing Razorpay configuration is thrown immediately and never retried", () => {
  const { delays, sleep } = recordSleep();
  const services = createPaymentGatewayServices({
    getRazorpayClient: () => {
      throw new Error("Missing Razorpay environment variables: RAZORPAY_KEY_ID");
    },
    getConfig: smallConfig,
    sleep,
  });

  assert.throws(() => services.createRazorpayOrder({}), /Missing Razorpay environment variables/);
  assert.deepEqual(delays, []);
});

test("Stripe checkout is delegated to the Stripe client, which owns timeout and retries", async () => {
  const failure = new Error("stripe down");
  let calls = 0;
  const stripe = {
    checkout: {
      sessions: {
        async create(options) {
          calls += 1;
          assert.deepEqual(options, { mode: "payment" });
          throw failure;
        },
      },
    },
  };
  const { services } = makeServices({ stripe });

  await assert.rejects(
    services.createStripeCheckoutSession({ mode: "payment" }),
    (error) => error === failure,
  );

  // No second retry layer on top of the SDK's own.
  assert.equal(calls, 1);
});

test("Stripe webhook verification stays a local, synchronous check", () => {
  const stripe = {
    webhooks: {
      constructEvent(payload, signature, secret) {
        return { payload, signature, secret };
      },
    },
  };
  const { services } = makeServices({ stripe });

  const event = services.constructStripeWebhookEvent("body", "sig", "whsec");

  assert.deepEqual(event, { payload: "body", signature: "sig", secret: "whsec" });
  assert.equal(typeof event.then, "undefined");
});
