import Stripe from "stripe";
import Razorpay from "razorpay";

/**
 * Payment gateway access with bounded waiting.
 *
 * - Stripe: the SDK's own `timeout` and `maxNetworkRetries` are used. When retries are
 *   enabled the SDK sends an idempotency key, so a retried POST cannot charge twice.
 * - Razorpay: the SDK has no timeout or retry option, so every call is wrapped with a
 *   per-attempt timeout and a small number of retries for transient failures only.
 *
 * Limits can be tuned with optional environment variables (see getGatewayConfig).
 */

const DEFAULTS = { timeoutMs: 8000, maxRetries: 2, retryBaseDelayMs: 250 };
const MAX_RETRY_DELAY_MS = 2000;

const TRANSIENT_NETWORK_CODES = new Set([
  "ECONNRESET",
  "ECONNABORTED",
  "ECONNREFUSED",
  "ETIMEDOUT",
  "ENOTFOUND",
  "EAI_AGAIN",
  "EPIPE",
  "ENETUNREACH",
]);

const readInt = (name, fallback, min) => {
  const raw = process.env[name];
  if (raw === undefined || String(raw).trim() === "") return fallback;
  const value = Number(raw);
  return Number.isInteger(value) && value >= min ? value : fallback;
};

export const getGatewayConfig = () => ({
  stripeTimeoutMs: readInt("STRIPE_TIMEOUT_MS", DEFAULTS.timeoutMs, 1),
  stripeMaxNetworkRetries: readInt("STRIPE_MAX_NETWORK_RETRIES", DEFAULTS.maxRetries, 0),
  razorpayTimeoutMs: readInt("RAZORPAY_TIMEOUT_MS", DEFAULTS.timeoutMs, 1),
  razorpayMaxRetries: readInt("RAZORPAY_MAX_RETRIES", DEFAULTS.maxRetries, 0),
  retryBaseDelayMs: readInt("PAYMENT_GATEWAY_RETRY_BASE_DELAY_MS", DEFAULTS.retryBaseDelayMs, 0),
});

export const buildStripeOptions = (config) => ({
  timeout: config.stripeTimeoutMs,
  maxNetworkRetries: config.stripeMaxNetworkRetries,
});

export class GatewayTimeoutError extends Error {
  constructor(provider, timeoutMs) {
    super(`${provider} request timed out after ${timeoutMs}ms`);
    this.name = "GatewayTimeoutError";
    this.code = "GATEWAY_TIMEOUT";
    this.provider = provider;
  }
}

/**
 * Only failures that can succeed on a second try are retried: timeouts, HTTP 408, 429
 * and 5xx, and network-level errors. Other 4xx responses (invalid request, bad
 * credentials, card errors) and unknown errors are fatal and surface immediately.
 */
export const isRetryableGatewayError = (error) => {
  if (!error) return false;
  if (error instanceof GatewayTimeoutError) return true;

  const status = error.statusCode ?? error.status ?? error.response?.status;
  if (typeof status === "number") {
    return status === 408 || status === 429 || status >= 500;
  }
  return TRANSIENT_NETWORK_CODES.has(error.code);
};

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const withTimeout = (operation, timeoutMs, provider) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new GatewayTimeoutError(provider, timeoutMs)), timeoutMs);
    Promise.resolve()
      .then(operation)
      .then(
        (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        (error) => {
          clearTimeout(timer);
          reject(error);
        },
      );
  });

/**
 * Run `operation` with a per-attempt timeout and up to `maxRetries` retries (exponential
 * backoff) for retryable failures. The last error is rethrown unchanged.
 */
export const runWithRetry = async (
  operation,
  {
    provider,
    timeoutMs,
    maxRetries,
    baseDelayMs,
    sleep = defaultSleep,
    shouldRetry = isRetryableGatewayError,
  },
) => {
  let attempt = 0;
  for (;;) {
    try {
      return await withTimeout(operation, timeoutMs, provider);
    } catch (error) {
      if (attempt >= maxRetries || !shouldRetry(error)) throw error;
      await sleep(Math.min(baseDelayMs * 2 ** attempt, MAX_RETRY_DELAY_MS));
      attempt += 1;
    }
  }
};

let stripeClient;
let razorpayClient;

const getStripe = () => {
  if (!process.env.STRIPE_SECRET_KEY) {
    throw new Error("Missing STRIPE_SECRET_KEY environment variable");
  }
  stripeClient ??= new Stripe(
    process.env.STRIPE_SECRET_KEY,
    buildStripeOptions(getGatewayConfig()),
  );
  return stripeClient;
};

const getRazorpay = () => {
  const missing = ["RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET"].filter((key) => !process.env[key]);
  if (missing.length > 0) {
    throw new Error(`Missing Razorpay environment variables: ${missing.join(", ")}`);
  }
  razorpayClient ??= new Razorpay({
    key_id: process.env.RAZORPAY_KEY_ID,
    key_secret: process.env.RAZORPAY_KEY_SECRET,
  });
  return razorpayClient;
};

export const createPaymentGatewayServices = ({
  getStripeClient = getStripe,
  getRazorpayClient = getRazorpay,
  getConfig = getGatewayConfig,
  sleep = defaultSleep,
} = {}) => {
  const callRazorpay = (operation) => {
    const config = getConfig();
    return runWithRetry(operation, {
      provider: "Razorpay",
      timeoutMs: config.razorpayTimeoutMs,
      maxRetries: config.razorpayMaxRetries,
      baseDelayMs: config.retryBaseDelayMs,
      sleep,
    });
  };

  return {
    // Stripe timeouts and retries are configured on the client itself.
    createStripeCheckoutSession(options, idempotencyKey) {
      return getStripeClient().checkout.sessions.create(
        options,
        idempotencyKey ? { idempotencyKey } : undefined,
      );
    },
    // Configuration errors are thrown here, before any call, and are never retried.
    createRazorpayOrder(options) {
      const client = getRazorpayClient();
      return callRazorpay(() => client.orders.create(options));
    },
    fetchRazorpayPayment(paymentId) {
      const client = getRazorpayClient();
      return callRazorpay(() => client.payments.fetch(paymentId));
    },
    fetchRazorpayOrder(orderId) {
      const client = getRazorpayClient();
      return callRazorpay(() => client.orders.fetch(orderId));
    },
    // Local signature check, no network call.
    constructStripeWebhookEvent(payload, signature, secret) {
      return getStripeClient().webhooks.constructEvent(payload, signature, secret);
    },
  };
};

export const paymentGatewayServices = createPaymentGatewayServices();
