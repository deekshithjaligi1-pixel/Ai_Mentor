const migration = require("node:path").basename(__filename);
const indexes = [
  ["payments_success_user_course_unique", ["userId", "courseId"], { where: { status: "success" } }],
  ["payments_razorpay_order_id_unique", ["razorpayOrderId"], {}],
  ["payments_razorpay_payment_id_unique", ["razorpayPaymentId"], {}],
];

module.exports = {
  async up(q) {
    const existing = await q.showIndex("Payments");
    for (const [name, fields, options] of indexes) {
      const index = existing.find((i) => i.name === name);
      if (index) {
        if (!index.unique || index.fields.map((f) => f.attribute).join() !== fields.join()) {
          throw new Error("Unexpected definition for " + name);
        }
        continue;
      }
      await q.addIndex("Payments", fields, { name, unique: true, ...options });
      await q.recordOwnership(migration, "index", name);
    }
  },
  async down(q) {
    for (const [name] of indexes) {
      if (await q.hasOwnership(migration, "index", name)) {
        await q.removeIndex("Payments", name);
        await q.clearOwnership(migration, "index", name);
      }
    }
  },
};
