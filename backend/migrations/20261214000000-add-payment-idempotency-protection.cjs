"use strict";

const crypto = require("node:crypto");
const { QueryTypes } = require("sequelize");

const migrationName = "20261214000000-add-payment-idempotency-protection.cjs";
const oldIndexName = "payments_idempotency_key";
const newIndexName = "payments_user_gateway_idempotency_unique";

const getFieldName = (field) => field.attribute || field.name;

const isSingleKeyIndex = (index) =>
  index.unique && index.fields.length === 1 && getFieldName(index.fields[0]) === "idempotencyKey";

const isCompositeIndex = (index) =>
  index.unique &&
  index.fields.length === 3 &&
  ["userId", "gateway", "idempotencyKey"].every(
    (field, position) => getFieldName(index.fields[position]) === field,
  );

const makeRequestHash = (payment) => {
  const request = {
    gateway: payment.gateway || "stripe",
    courseId: Number(payment.courseId),
    amount: Number(payment.amount),
    currency:
      payment.gateway === "razorpay"
        ? (payment.currency || "INR").toUpperCase()
        : (payment.currency || "inr").toLowerCase(),
  };

  if (!Number.isFinite(request.courseId) || !Number.isFinite(request.amount)) {
    throw new Error(`Cannot backfill requestHash for payment ${payment.id}`);
  }

  return crypto.createHash("sha256").update(JSON.stringify(request)).digest("hex");
};

module.exports = {
  async up(queryInterface, Sequelize) {
    const tables = await queryInterface.showAllTables();
    const tableExists = tables.some(
      (table) => (typeof table === "string" ? table : table.tableName).toLowerCase() === "payments",
    );

    if (!tableExists) {
      throw new Error("Payments table does not exist.");
    }

    let description = await queryInterface.describeTable("Payments");

    if (!description.requestHash) {
      await queryInterface.addColumn("Payments", "requestHash", {
        type: Sequelize.STRING(64),
        allowNull: true,
      });

      await queryInterface.recordOwnership(migrationName, "column", "requestHash");

      description = await queryInterface.describeTable("Payments");
    }
    if (!description.stripeIdempotencyKey) {
      await queryInterface.addColumn("Payments", "stripeIdempotencyKey", {
        type: Sequelize.STRING(255),
        allowNull: true,
      });

      await queryInterface.recordOwnership(migrationName, "column", "stripeIdempotencyKey");
    }

    // Backfill using exactly the same SHA-256 input structure as the routes.
    const payments = await queryInterface.sequelize.query(
      `SELECT "id", "gateway", "courseId", "amount", "currency"
       FROM "Payments"
       WHERE "requestHash" IS NULL`,
      { type: QueryTypes.SELECT },
    );

    for (const payment of payments) {
      await queryInterface.bulkUpdate(
        "Payments",
        { requestHash: makeRequestHash(payment) },
        { id: payment.id },
      );
    }

    await queryInterface.changeColumn("Payments", "requestHash", {
      type: Sequelize.STRING(64),
      allowNull: false,
    });

    const indexes = await queryInterface.showIndex("Payments");
    const oldIndex = indexes.find(
      (index) => index.name === oldIndexName || isSingleKeyIndex(index),
    );

    if (oldIndex) {
      await queryInterface.removeIndex("Payments", oldIndex.name);
      await queryInterface.recordOwnership(migrationName, "removed-index", oldIndex.name);
    }

    const refreshedIndexes = await queryInterface.showIndex("Payments");
    const compositeIndex = refreshedIndexes.find(isCompositeIndex);

    if (!compositeIndex) {
      const duplicates = await queryInterface.sequelize.query(
        `SELECT "userId", "gateway", "idempotencyKey", COUNT(*) AS count
         FROM "Payments"
         GROUP BY "userId", "gateway", "idempotencyKey"
         HAVING COUNT(*) > 1
         LIMIT 1`,
        { type: QueryTypes.SELECT },
      );

      if (duplicates.length > 0) {
        throw new Error(
          "Cannot create the composite idempotency index: duplicate keys exist for the same user and gateway.",
        );
      }

      await queryInterface.addIndex("Payments", ["userId", "gateway", "idempotencyKey"], {
        name: newIndexName,
        unique: true,
      });

      await queryInterface.recordOwnership(migrationName, "index", newIndexName);
    }
  },
  async down(queryInterface) {
    // Find the exact original index name recorded during up().
    const ownershipRows = await queryInterface.sequelize.query(
      `SELECT "objectName"
       FROM "MigrationOwnership"
       WHERE "migrationName" = :migrationName
         AND "objectType" = 'removed-index'`,
      {
        replacements: { migrationName },
        type: QueryTypes.SELECT,
      },
    );

    const removedIndexName = ownershipRows[0]?.objectName;

    // Check rollback safety before changing anything.
    if (removedIndexName) {
      const duplicates = await queryInterface.sequelize.query(
        `SELECT "idempotencyKey", COUNT(*) AS count
         FROM "Payments"
         GROUP BY "idempotencyKey"
         HAVING COUNT(*) > 1
         LIMIT 1`,
        { type: QueryTypes.SELECT },
      );

      if (duplicates.length > 0) {
        throw new Error(
          "Cannot restore the old global idempotency index: duplicate keys exist across payments. Resolve duplicates before rolling back.",
        );
      }
    }

    const indexes = await queryInterface.showIndex("Payments");
    const compositeIndex = indexes.find(
      (index) => index.name === newIndexName && isCompositeIndex(index),
    );

    if (
      compositeIndex &&
      (await queryInterface.hasOwnership(migrationName, "index", newIndexName))
    ) {
      await queryInterface.removeIndex("Payments", newIndexName);
    }

    const refreshedIndexes = await queryInterface.showIndex("Payments");
    const oldIndexExists = refreshedIndexes.some(
      (index) => index.name === removedIndexName || isSingleKeyIndex(index),
    );

    if (removedIndexName && !oldIndexExists) {
      await queryInterface.addIndex("Payments", ["idempotencyKey"], {
        name: removedIndexName,
        unique: true,
      });
    }

    const description = await queryInterface.describeTable("Payments");

    if (
      description.requestHash &&
      (await queryInterface.hasOwnership(migrationName, "column", "requestHash"))
    ) {
      await queryInterface.removeColumn("Payments", "requestHash");
    }
    if (
      description.stripeIdempotencyKey &&
      (await queryInterface.hasOwnership(migrationName, "column", "stripeIdempotencyKey"))
    ) {
      await queryInterface.removeColumn("Payments", "stripeIdempotencyKey");
    }

    await queryInterface.clearOwnership(migrationName, "column", "requestHash");
    await queryInterface.clearOwnership(migrationName, "column", "stripeIdempotencyKey");

    await queryInterface.clearOwnership(migrationName, "index", newIndexName);
    if (removedIndexName) {
      await queryInterface.clearOwnership(migrationName, "removed-index", removedIndexName);
    }
  },
};
