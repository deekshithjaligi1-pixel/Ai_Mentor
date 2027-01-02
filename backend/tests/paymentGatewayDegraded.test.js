import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import jwt from "jsonwebtoken";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "payment-degraded-test-secret";
process.env.STRIPE_SECRET_KEY = "sk_test_dummy";
process.env.FRONTEND_URL = "http://frontend.test";
process.env.RAZORPAY_KEY_ID = "rzp_test_dummy";
process.env.RAZORPAY_KEY_SECRET = "razorpay-test-secret";

const { default: express } = await import("express");
const { default: User } = await import("../models/User.js");
const { default: Payment } = await import("../models/Payment.js");
const { default: Course } = await import("../models/Course.js");
const { default: Notification } = await import("../models/Notification.js");
const { sequelize } = await import("../config/db.js");
const { paymentGatewayServices, createPaymentGatewayServices } =
  await import("../services/paymentGatewayServices.js");
const { default: paymentRoutes } = await import("../routes/payment.js");
const { default: razorpayRoutes } = await import("../routes/razorpay.js");

const originals = {
  userFindByPk: User.findByPk,
  paymentFindOne: Payment.findOne,
  paymentCreate: Payment.create,
  courseFindByPk: Course.findByPk,
  createStripeCheckoutSession: paymentGatewayServices.createStripeCheckoutSession,
  createRazorpayOrder: paymentGatewayServices.createRazorpayOrder,
  notificationCreate: Notification.create,
  transaction: sequelize.transaction,
};

let server;
let baseUrl;
let paymentCreates;
let paymentUpdates;

before(async () => {
  const app = express();
  app.use(express.json());
  app.use("/api/payment", paymentRoutes);
  app.use("/api/payment/razorpay", razorpayRoutes);
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

beforeEach(() => {
  paymentCreates = 0;
  paymentUpdates = [];
  User.findByPk = async (id) => ({ id, isBlocked: false, passwordChangedAt: null });
  Course.findByPk = async (id) => ({
    id: Number(id),
    title: "Course",
    priceValue: 250,
    currency: "INR",
    status: "published",
  });
  Payment.findOne = async () => null;
  Payment.create = async () => {
    paymentCreates += 1;
    return {
      id: "payment-1",
      async update(data) {
        paymentUpdates.push(data);
      },
    };
  };
  Notification.create = async (data) => ({ id: "notification", ...data });
  sequelize.transaction = async () => ({
    finished: undefined,
    async commit() {
      this.finished = "commit";
    },
    async rollback() {
      this.finished = "rollback";
    },
  });
  paymentGatewayServices.createStripeCheckoutSession = async () => {
    throw new Error("unexpected Stripe call");
  };
  paymentGatewayServices.createRazorpayOrder = async () => {
    throw new Error("unexpected Razorpay call");
  };
});

after(async () => {
  User.findByPk = originals.userFindByPk;
  Payment.findOne = originals.paymentFindOne;
  Payment.create = originals.paymentCreate;
  Course.findByPk = originals.courseFindByPk;
  paymentGatewayServices.createStripeCheckoutSession = originals.createStripeCheckoutSession;
  paymentGatewayServices.createRazorpayOrder = originals.createRazorpayOrder;
  Notification.create = originals.notificationCreate;
  sequelize.transaction = originals.transaction;
  await new Promise((resolve) => server.close(resolve));
});

const post = (path, body, userId = "user-1") =>
  fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${jwt.sign({ id: userId }, process.env.JWT_SECRET)}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

const createRazorpayOrder = (idempotencyKey) =>
  post("/api/payment/razorpay/create-order", {
    course: { id: 9, title: "Razorpay Course", priceValue: 250 },
    idempotencyKey,
  });

const createStripeSession = (idempotencyKey) =>
  post("/api/payment/create-checkout-session", {
    course: { id: 7, title: "Course", priceValue: 100 },
    idempotencyKey,
  });

// A gateway service layer with tiny limits, backed by a fake provider client.
const servicesWith = ({ razorpay, stripe }) =>
  createPaymentGatewayServices({
    getRazorpayClient: () => razorpay,
    getStripeClient: () => stripe,
    getConfig: () => ({
      stripeTimeoutMs: 30,
      stripeMaxNetworkRetries: 2,
      razorpayTimeoutMs: 30,
      razorpayMaxRetries: 1,
      retryBaseDelayMs: 1,
    }),
    sleep: async () => {},
  });

const quiet = async (run) => {
  const originalError = console.error;
  const originalLog = console.log;
  console.error = () => {};
  console.log = () => {};
  try {
    return await run();
  } finally {
    console.error = originalError;
    console.log = originalLog;
  }
};

const statusError = (statusCode) =>
  Object.assign(new Error(`status ${statusCode}`), { statusCode });
const hangForever = () => new Promise(() => {});

// ---------------------------------------------------------------- Razorpay

test("a Razorpay order request that hangs fails in bounded time and marks the payment failed", async () => {
  let calls = 0;
  const razorpay = {
    orders: {
      create() {
        calls += 1;
        return hangForever();
      },
    },
  };
  paymentGatewayServices.createRazorpayOrder = servicesWith({ razorpay }).createRazorpayOrder;
  const started = Date.now();

  const res = await quiet(() => createRazorpayOrder("degraded-hang"));

  assert.equal(res.status, 500);
  assert.deepEqual(await res.json(), {
    success: false,
    error: { code: "INTERNAL_SERVER_ERROR", message: "Internal Server Error", details: [] },
  });
  assert.equal(calls, 2); // first attempt plus one retry, then it gives up
  assert.equal(paymentCreates, 1);
  assert.deepEqual(paymentUpdates, [{ status: "failed" }]);
  assert.ok(Date.now() - started < 3000);
});

test("a transient Razorpay failure is retried and the learner still gets one order", async () => {
  let calls = 0;
  const razorpay = {
    orders: {
      async create(options) {
        calls += 1;
        if (calls === 1) throw statusError(503);
        return { id: "order-after-retry", amount: options.amount, currency: options.currency };
      },
    },
  };
  paymentGatewayServices.createRazorpayOrder = servicesWith({ razorpay }).createRazorpayOrder;

  const res = await createRazorpayOrder("degraded-retry");

  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.orderId, "order-after-retry");
  assert.equal(data.paymentId, "payment-1");
  assert.equal(calls, 2);
  assert.equal(paymentCreates, 1); // one payment row, however many gateway attempts
  assert.equal(paymentUpdates.at(-1).status, "processing");
  assert.equal(paymentUpdates.at(-1).razorpayOrderId, "order-after-retry");
});

test("a slow Razorpay answer that arrives inside the timeout still succeeds", async () => {
  const razorpay = {
    orders: {
      create: (options) =>
        new Promise((resolve) =>
          setTimeout(() => resolve({ id: "order-slow", amount: options.amount }), 10),
        ),
    },
  };
  paymentGatewayServices.createRazorpayOrder = servicesWith({ razorpay }).createRazorpayOrder;

  const res = await createRazorpayOrder("degraded-slow");

  assert.equal(res.status, 200);
  assert.equal((await res.json()).orderId, "order-slow");
});

test("a Razorpay request the provider rejects is not retried and marks the payment failed", async () => {
  let calls = 0;
  const razorpay = {
    orders: {
      async create() {
        calls += 1;
        throw statusError(400);
      },
    },
  };
  paymentGatewayServices.createRazorpayOrder = servicesWith({ razorpay }).createRazorpayOrder;

  const res = await quiet(() => createRazorpayOrder("degraded-fatal"));

  assert.equal(res.status, 500);
  assert.equal(calls, 1);
  assert.deepEqual(paymentUpdates, [{ status: "failed" }]);
});

// ---------------------------------------------------------------- Stripe

test("a Stripe connection failure ends as a predictable 500 and marks the payment failed", async () => {
  let calls = 0;
  const stripe = {
    checkout: {
      sessions: {
        async create() {
          calls += 1;
          throw Object.assign(new Error("An error occurred with our connection to Stripe."), {
            type: "StripeConnectionError",
          });
        },
      },
    },
  };
  paymentGatewayServices.createStripeCheckoutSession = servicesWith({
    stripe,
  }).createStripeCheckoutSession;

  const res = await quiet(() => createStripeSession("degraded-stripe-fail"));

  assert.equal(res.status, 500);
  assert.deepEqual(await res.json(), {
    success: false,
    error: { code: "INTERNAL_SERVER_ERROR", message: "Internal Server Error", details: [] },
  });
  assert.equal(calls, 1); // retries happen inside the Stripe SDK, not in a second layer
  assert.equal(paymentCreates, 1);
  assert.deepEqual(paymentUpdates, [{ status: "failed" }]);
});

test("a slow Stripe answer still creates the checkout session", async () => {
  const stripe = {
    checkout: {
      sessions: {
        create: () =>
          new Promise((resolve) =>
            setTimeout(
              () => resolve({ id: "session-slow", url: "https://checkout.test/slow" }),
              10,
            ),
          ),
      },
    },
  };
  paymentGatewayServices.createStripeCheckoutSession = servicesWith({
    stripe,
  }).createStripeCheckoutSession;

  const res = await createStripeSession("degraded-stripe-slow");

  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), {
    url: "https://checkout.test/slow",
    paymentId: "payment-1",
  });
  assert.equal(paymentUpdates.at(-1).status, "processing");
});
