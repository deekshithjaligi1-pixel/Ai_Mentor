import { describe, it } from "node:test";
import assert from "node:assert/strict";
import validate from "../middleware/validate.js";
import {
  contactMessageSchema,
  courseIdParamsSchema,
  submitFeedbackSchema,
  preferenceSchema,
  notificationIdParamsSchema,
  announcementParamsSchema,
  listAnnouncementsQuerySchema,
  createAnnouncementSchema,
  updateAnnouncementSchema,
} from "../schemas/learnerRoutesSchema.js";

const runValidate = (schema, { body = {}, params = {}, query = {} } = {}) => {
  const req = { id: "req-test-1", body, params, query, originalUrl: "/api/test" };
  let nextCalled = false;
  const res = {
    statusCode: 200,
    payload: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.payload = data;
      return this;
    },
  };

  validate(schema)(req, res, () => {
    nextCalled = true;
  });

  return { req, res, nextCalled };
};

describe("Centralized learner API validation (#937)", () => {
  it("validates contact messages (valid, missing, malformed email, oversized, strips unknown fields)", () => {
    const valid = runValidate(
      { body: contactMessageSchema },
      {
        body: {
          email: "  user@example.com  ",
          subject: "Need help",
          message: "I cannot access lesson two in my course.",
          isAdmin: true,
        },
      },
    );
    assert.equal(valid.nextCalled, true);
    assert.equal(valid.req.body.email, "user@example.com");
    assert.equal("isAdmin" in valid.req.body, false);

    const missing = runValidate({ body: contactMessageSchema }, { body: {} });
    assert.equal(missing.nextCalled, false);
    assert.equal(missing.res.statusCode, 400);
    assert.equal(missing.res.payload.error.code, "VALIDATION_ERROR");

    const malformed = runValidate(
      { body: contactMessageSchema },
      {
        body: { email: "not-an-email", subject: "Hi", message: "Too short" },
      },
    );
    assert.equal(malformed.nextCalled, false);
    assert.equal(malformed.res.statusCode, 400);

    const oversized = runValidate(
      { body: contactMessageSchema },
      {
        body: {
          email: "user@example.com",
          subject: "Valid subject",
          message: "a".repeat(5001),
        },
      },
    );
    assert.equal(oversized.nextCalled, false);
    assert.equal(oversized.res.statusCode, 400);
  });

  it("validates course feedback params and body", () => {
    const valid = runValidate(
      { params: courseIdParamsSchema, body: submitFeedbackSchema },
      { params: { courseId: "6" }, body: { rating: "5", review: "Great course!" } },
    );
    assert.equal(valid.nextCalled, true);
    assert.equal(valid.req.body.rating, 5);

    const badCourseId = runValidate(
      { params: courseIdParamsSchema, body: submitFeedbackSchema },
      { params: { courseId: "abc" }, body: { rating: 4 } },
    );
    assert.equal(badCourseId.nextCalled, false);
    assert.equal(badCourseId.res.statusCode, 400);

    const badRating = runValidate(
      { params: courseIdParamsSchema, body: submitFeedbackSchema },
      { params: { courseId: "6" }, body: { rating: 6, review: "a".repeat(2001) } },
    );
    assert.equal(badRating.nextCalled, false);
    assert.equal(badRating.res.statusCode, 400);
  });

  it("validates learner preferences (valid, missing, oversized)", () => {
    const valid = runValidate(
      { body: preferenceSchema },
      {
        body: {
          explanation_type: "simple",
          learning_style: "visual",
          teaching_pace: "moderate",
          example_type: "real-world",
          focus_area: "backend",
        },
      },
    );
    assert.equal(valid.nextCalled, true);

    const missing = runValidate(
      { body: preferenceSchema },
      { body: { explanation_type: "simple" } },
    );
    assert.equal(missing.nextCalled, false);
    assert.equal(missing.res.statusCode, 400);

    const oversized = runValidate(
      { body: preferenceSchema },
      {
        body: {
          explanation_type: "a".repeat(101),
          learning_style: "visual",
          teaching_pace: "fast",
          example_type: "code",
          focus_area: "frontend",
        },
      },
    );
    assert.equal(oversized.nextCalled, false);
    assert.equal(oversized.res.statusCode, 400);
  });

  it("validates notification and course announcement params, query, and body", () => {
    const validUuid = "550e8400-e29b-41d4-a716-446655440000";

    const badNotifId = runValidate(
      { params: notificationIdParamsSchema },
      { params: { id: "not-a-uuid" } },
    );
    assert.equal(badNotifId.nextCalled, false);
    assert.equal(badNotifId.res.statusCode, 400);

    const validQuery = runValidate(
      { params: courseIdParamsSchema, query: listAnnouncementsQuerySchema },
      { params: { courseId: "6" }, query: { includeArchived: "true" } },
    );
    assert.equal(validQuery.nextCalled, true);
    assert.equal(validQuery.req.validatedQuery.includeArchived, "true");

    const badQuery = runValidate(
      { params: courseIdParamsSchema, query: listAnnouncementsQuerySchema },
      { params: { courseId: "6" }, query: { includeArchived: "maybe" } },
    );
    assert.equal(badQuery.nextCalled, false);
    assert.equal(badQuery.res.statusCode, 400);

    const validCreate = runValidate(
      { params: courseIdParamsSchema, body: createAnnouncementSchema },
      { params: { courseId: "6" }, body: { title: "Update", message: "Quiz is live" } },
    );
    assert.equal(validCreate.nextCalled, true);

    const emptyUpdate = runValidate(
      { params: announcementParamsSchema, body: updateAnnouncementSchema },
      { params: { courseId: "6", announcementId: validUuid }, body: {} },
    );
    assert.equal(emptyUpdate.nextCalled, false);
    assert.equal(emptyUpdate.res.statusCode, 400);
  });
});
