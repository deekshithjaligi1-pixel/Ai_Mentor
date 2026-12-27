import { DataTypes, Model, Op } from "sequelize";
import { sequelize } from "../config/db.js";

export const PAYMENT_STATES = Object.freeze({
  INITIATED: "initiated",
  PROCESSING: "processing",
  SUCCESS: "success",
  FAILED: "failed",
});

export const ALLOWED_PAYMENT_TRANSITIONS = Object.freeze({
  initiated: ["processing", "failed"],
  processing: ["success", "failed"],
  failed: ["initiated"],
  success: [],
});

class Payment extends Model {
  static canTransition(fromStatus, toStatus) {
    return Boolean(ALLOWED_PAYMENT_TRANSITIONS[fromStatus]?.includes(toStatus));
  }

  static async reconcileStalePayments({ timeoutMs = 30 * 60 * 1000, now = new Date() } = {}) {
    const cutoff = new Date(now.getTime() - timeoutMs);
    const [affectedCount] = await Payment.update(
      { status: "failed" },
      {
        where: {
          status: { [Op.in]: ["initiated", "processing"] },
          updatedAt: { [Op.lt]: cutoff },
        },
      },
    );
    return affectedCount;
  }
}

Payment.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },

    userId: {
      type: DataTypes.UUID,
      allowNull: false,
      references: {
        model: "Users",
        key: "id",
      },
    },

    courseId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },

    courseTitle: {
      type: DataTypes.STRING,
      allowNull: false,
    },

    amount: {
      type: DataTypes.INTEGER, // stored in paise (₹499 = 49900)
      allowNull: false,
    },

    currency: {
      type: DataTypes.STRING,
      defaultValue: "inr",
    },

    // status: initiated | processing | success | failed
    status: {
      type: DataTypes.ENUM("initiated", "processing", "success", "failed"),
      defaultValue: "initiated",
      allowNull: false,
    },

    // The UUID generated on the client — prevents duplicate charges
    idempotencyKey: {
      type: DataTypes.STRING(255),
      allowNull: false,
    },
    requestHash: {
      type: DataTypes.STRING(64),
      allowNull: false,
    },

    // Payment gateway: "stripe" | "razorpay"
    gateway: {
      type: DataTypes.ENUM("stripe", "razorpay"),
      defaultValue: "stripe",
      allowNull: false,
    },
    stripeIdempotencyKey: {
      type: DataTypes.STRING(255),
      allowNull: true,
    },

    // Stripe fields
    stripeSessionId: {
      type: DataTypes.STRING,
    },

    stripePaymentIntentId: {
      type: DataTypes.STRING,
    },

    // Razorpay fields
    razorpayOrderId: {
      type: DataTypes.STRING,
    },

    razorpayPaymentId: {
      type: DataTypes.STRING,
    },

    // Cached response for idempotency
    cachedResponse: {
      type: DataTypes.JSONB,
      defaultValue: {},
    },

    // Cache expiry (24 hours from creation)
    cacheExpiresAt: {
      type: DataTypes.DATE,
    },
  },
  {
    sequelize,
    modelName: "Payment",
    tableName: "Payments",
    timestamps: true, // adds createdAt and updatedAt automatically
    indexes: [
      { fields: ["userId"] },
      {
        fields: ["userId", "gateway", "idempotencyKey"],
        unique: true,
        name: "payments_user_gateway_idempotency_unique",
      },
      { fields: ["stripeSessionId"] },
      {
        name: "payments_success_user_course_unique",
        fields: ["userId", "courseId"],
        unique: true,
        where: { status: PAYMENT_STATES.SUCCESS },
      },
      { name: "payments_razorpay_order_id_unique", fields: ["razorpayOrderId"], unique: true },
      {
        name: "payments_razorpay_payment_id_unique",
        fields: ["razorpayPaymentId"],
        unique: true,
      },
      { fields: ["status"] },
    ],
  },
);

export default Payment;
