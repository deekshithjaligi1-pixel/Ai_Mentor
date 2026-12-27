import { createHash, randomUUID } from "node:crypto";
import express from "express";
import { stripePaymentLimiter } from "../middleware/rateLimiter.js";
import { protect } from "../middleware/authMiddleware.js";
import Payment from "../models/Payment.js";
import Course from "../models/Course.js";
import { paymentGatewayServices } from "../services/paymentGatewayServices.js";
import buildLogger from "../utils/logger.js";
import validate from "../middleware/validate.js";
import { createPaymentSchema, paymentStatusParamsSchema } from "../schemas/paymentSchema.js";

const router = express.Router();

const prodRedactPaths = ["idempotencyKey", "stripeIdempotencyKey"];

const log = buildLogger("PAYMENT", prodRedactPaths);

//  CREATE CHECKOUT SESSION — with idempotency protection
router.post(
  "/create-checkout-session",
  protect,
  validate({ body: createPaymentSchema }),
  stripePaymentLimiter,
  async (req, res) => {
    try {
      const { course, courseId: bodyCourseId, idempotencyKey } = req.body;
      const userId = req.user.id;
      const targetCourseId = bodyCourseId || course?.id;

      const courseRecord = await Course.findByPk(targetCourseId);
      if (!courseRecord || courseRecord.status !== "published") {
        return res.status(404).json({
          success: false,
          error: { code: "NOT_FOUND", message: "Course not found or unavailable", details: [] },
        });
      }

      const priceValue = Number(courseRecord.priceValue);
      if (!Number.isFinite(priceValue) || priceValue <= 0) {
        return res.status(400).json({
          success: false,
          error: { code: "BAD_REQUEST", message: "Invalid course price", details: [] },
        });
      }
      const amount = Math.round(priceValue * 100);
      const currency = (courseRecord.currency || "inr").toLowerCase();
      const courseTitle = courseRecord.title;

      const requestHash = createHash("sha256")
        .update(
          JSON.stringify({
            gateway: "stripe",
            courseId: courseRecord.id,
            amount,
            currency,
          }),
        )
        .digest("hex");
      const existing = await Payment.findOne({
        where: {
          userId,
          gateway: "stripe",
          idempotencyKey,
        },
      });

      if (existing) {
        if (existing.requestHash !== requestHash) {
          return res.status(409).json({
            success: false,
            error: {
              code: "IDEMPOTENCY_CONFLICT",
              message: "Idempotency key was already used with different payment details",
              details: [],
            },
          });
        }
        const hasCachedPayload =
          existing.cachedResponse && Object.keys(existing.cachedResponse).length > 0;
        const isNotExpired =
          !existing.cacheExpiresAt || new Date(existing.cacheExpiresAt) > new Date();
        if (hasCachedPayload && isNotExpired && existing.status !== "failed") {
          log.info({ idempotencyKey }, "Returning cached checkout response");
          return res.status(200).json(existing.cachedResponse);
        }
        if (existing.status !== "failed") {
          return res.status(409).json({
            success: false,
            error: {
              code: "PAYMENT_IN_PROGRESS",
              message: "A payment request with this idempotency key is already being processed",
              details: [],
            },
          });
        }
      }

      const cacheExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
      let payment;

      // If a previous attempt failed, re-initialize it cleanly for retry
      // Atomically claim a failed payment for retry
      if (existing) {
        const [updatedCount] = await Payment.update(
          {
            stripeIdempotencyKey: randomUUID(),
            requestHash,
            courseId: courseRecord.id,
            courseTitle,
            amount,
            currency,
            status: "initiated",
            cachedResponse: {},
            cacheExpiresAt,
          },
          {
            where: {
              id: existing.id,
              userId,
              gateway: "stripe",
              requestHash,
              status: "failed",
            },
          },
        );

        if (updatedCount !== 1) {
          return res.status(409).json({
            success: false,
            error: {
              code: "PAYMENT_IN_PROGRESS",
              message: "Another request has already started this payment",
              details: [],
            },
          });
        }

        payment = await Payment.findByPk(existing.id);
      } else {
        try {
          payment = await Payment.create({
            userId,
            requestHash,
            stripeIdempotencyKey: randomUUID(),
            courseId: courseRecord.id,
            courseTitle,
            amount,
            currency,
            status: "initiated",
            idempotencyKey,
            gateway: "stripe",
            cacheExpiresAt,
          });
        } catch (createError) {
          if (createError.name !== "SequelizeUniqueConstraintError") {
            throw createError;
          }

          const concurrentPayment = await Payment.findOne({
            where: { userId, gateway: "stripe", idempotencyKey },
          });

          if (!concurrentPayment) {
            throw createError;
          }

          if (concurrentPayment.requestHash !== requestHash) {
            return res.status(409).json({
              success: false,
              error: {
                code: "IDEMPOTENCY_CONFLICT",
                message: "Idempotency key was already used with different payment details",
                details: [],
              },
            });
          }

          const hasCachedPayload =
            concurrentPayment.cachedResponse &&
            Object.keys(concurrentPayment.cachedResponse).length > 0;

          const isNotExpired =
            !concurrentPayment.cacheExpiresAt ||
            new Date(concurrentPayment.cacheExpiresAt) > new Date();

          if (hasCachedPayload && isNotExpired && concurrentPayment.status !== "failed") {
            return res.status(200).json(concurrentPayment.cachedResponse);
          }

          return res.status(409).json({
            success: false,
            error: {
              code: "PAYMENT_IN_PROGRESS",
              message: "Another request has already started this payment",
              details: [],
            },
          });
        }
      }

      const successUrl = `${process.env.FRONTEND_URL}/success?courseId=${courseRecord.id}&title=${encodeURIComponent(courseTitle)}`;

      // Wrap gateway call so failure guarantees status: "failed"
      let session;
      try {
        session = await paymentGatewayServices.createStripeCheckoutSession(
          {
            payment_method_types: ["card"],
            mode: "payment",
            line_items: [
              {
                price_data: {
                  currency,
                  product_data: { name: courseTitle },
                  unit_amount: amount,
                },
                quantity: 1,
              },
            ],
            metadata: {
              courseId: courseRecord.id.toString(),
              courseTitle,
              userId: userId.toString(),
              paymentId: payment.id,
              idempotencyKey,
            },
            success_url: successUrl,
            cancel_url: `${process.env.FRONTEND_URL}/courses`,
          },
          payment.stripeIdempotencyKey,
        );
      } catch (stripeErr) {
        await payment.update({ status: "failed" });
        throw stripeErr;
      }

      const cachedResponse = { url: session.url, paymentId: payment.id };

      await payment.update({
        status: "processing",
        stripeSessionId: session.id,
        cachedResponse,
      });

      return res.status(200).json(cachedResponse);
    } catch (error) {
      log.error({ err: error }, "Stripe checkout failed");
      return res.status(500).json({
        success: false,
        error: { code: "INTERNAL_SERVER_ERROR", message: "Internal Server Error", details: [] },
      });
    }
  },
);

//  GET PAYMENT STATUS — check if payment succeeded (useful when webhook is slow)
router.get(
  "/status/:paymentId",
  protect,
  validate({ params: paymentStatusParamsSchema }),
  async (req, res) => {
    try {
      const payment = await Payment.findByPk(req.params.paymentId);

      if (!payment) {
        return res.status(404).json({
          success: false,
          error: { code: "NOT_FOUND", message: "Payment not found", details: [] },
        });
      }

      // Only allow user to check their own payment
      if (payment.userId !== req.user.id) {
        return res.status(403).json({
          success: false,
          error: { code: "FORBIDDEN", message: "Unauthorized", details: [] },
        });
      }

      if (
        (payment.status === "initiated" || payment.status === "processing") &&
        payment.cacheExpiresAt &&
        new Date(payment.cacheExpiresAt) <= new Date() &&
        typeof payment.update === "function"
      ) {
        await payment.update({ status: "failed" });
        payment.status = "failed";
      }
      return res.status(200).json({
        paymentId: payment.id,
        status: payment.status,
        courseId: payment.courseId,
        courseTitle: payment.courseTitle,
        amount: payment.amount,
        currency: payment.currency,
        gateway: payment.gateway,
        createdAt: payment.createdAt,
      });
    } catch (error) {
      log.error({ err: error }, "Payment status failed");
      return res.status(500).json({
        success: false,
        error: { code: "INTERNAL_SERVER_ERROR", message: "Internal Server Error", details: [] },
      });
    }
  },
);

export default router;
