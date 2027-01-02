import "../../shared/server/prime-test-token.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildLessonContext, MAX_LESSON_CONTEXT_CHARS } from "../services/lessonContext.js";
import { buildUserContext, MAX_USER_CONTEXT_CHARS } from "../services/contextBuilder.js";

const user = {
  purchasedCourses: [
    { courseId: 4, progress: { currentLesson: { lessonId: 9 } } },
    { courseId: 5, progress: { currentLesson: 12 } },
  ],
};

const models = (content) => ({
  authorize: async () => ({ allowed: true }),
  ModuleModel: { findAll: async () => [{ id: 2 }] },
  LessonModel: {
    findOne: async ({ where }) =>
      where.id === 9 && where.moduleId.includes(2) ? { id: 9, title: "Loops" } : null,
  },
  ContentModel: { findOne: async () => content },
});

test("loads the current lesson and keeps the combined context within budget", async () => {
  const lesson = await buildLessonContext(
    user,
    4,
    models({ introduction: "A".repeat(5000), keyConcepts: ["Loops"] }),
  );
  assert.deepEqual(lesson.source, { lessonId: 9, title: "Loops" });
  assert.equal(lesson.courseId, 4);
  assert.equal(Array.from(lesson.text).length, MAX_LESSON_CONTEXT_CHARS);
  const context = buildUserContext(
    user,
    {},
    {
      maxChars: MAX_USER_CONTEXT_CHARS - Array.from(lesson.text).length,
    },
  );
  assert.ok(Array.from(context + lesson.text).length <= MAX_USER_CONTEXT_CHARS);
});

test("includes the introduction and key concepts", async () => {
  const lesson = await buildLessonContext(
    user,
    undefined,
    models({
      introduction: "A loop repeats.",
      keyConcepts: ["Iteration"],
    }),
  );
  assert.match(lesson.text, /A loop repeats/);
  assert.match(lesson.text, /Iteration/);
});

test("returns no lesson when the selected course has no matching lesson", async () => {
  assert.equal(await buildLessonContext(user, 5, models({})), null);
  assert.equal(await buildLessonContext(user, 99, models({})), null);
});

test("returns no lesson when the course is unavailable", async () => {
  const dependencies = { ...models({}), authorize: async () => ({ allowed: false }) };
  assert.equal(await buildLessonContext(user, 4, dependencies), null);
});
