import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import express from "express";
import jwt from "jsonwebtoken";

import User from "../models/User.js";
import Course from "../models/Course.js";
import Lesson from "../models/Lesson.js";
import QuizAttempt from "../models/QuizAttempt.js";
import quizRoutes from "../routes/quizRoutes.js";

const userId = "00000000-0000-4000-8000-000000000001";
const courseId = 7;
const lessonId = 31;
const secret = "quiz-route-test-secret";

const questions = [
  {
    question: "What is JavaScript?",
    options: ["A language", "A database", "An OS", "A browser"],
    correct_index: 0,
    explanation: "JavaScript is a programming language.",
  },
  {
    question: "What does HTML define?",
    options: ["Structure", "Styling", "Database", "Networking"],
    correct_index: 0,
    explanation: "HTML defines webpage structure.",
  },
];

const originals = {
  userFindByPk: User.findByPk,
  courseFindByPk: Course.findByPk,
  lessonFindOne: Lesson.findOne,
  attemptCreate: QuizAttempt.create,
  attemptFindOne: QuizAttempt.findOne,
  fetch: globalThis.fetch,
  jwtSecret: process.env.JWT_SECRET,
  aiServiceUrl: process.env.AI_SERVICE_URL,
};

let server;
let baseUrl;
let course;
let lesson;
let attempt;
let aiAvailable;

before(async () => {
  process.env.JWT_SECRET = secret;
  process.env.AI_SERVICE_URL = "http://ai-service.test";

  const app = express();
  app.use(express.json());
  app.use("/api/quiz", quizRoutes);

  server = app.listen(0);
  await once(server, "listening");
  baseUrl = `http://127.0.0.1:${server.address().port}/api/quiz`;
});

beforeEach(() => {
  course = {
    id: courseId,
    status: "published",
    priceValue: 0,
  };

  lesson = {
    id: lessonId,
    title: "JavaScript Basics",
    content: {
      introduction: "JavaScript is used to build interactive websites.",
      keyConcepts: ["variables", "functions"],
    },
  };

  attempt = {
    id: "attempt-1",
    userId,
    courseId,
    lessonId,
    questions,
    completed: false,
    async save() {
      this.saved = true;
    },
  };

  aiAvailable = true;

  User.findByPk = async (id) => ({
    id,
    role: "student",
    purchasedCourses: [{ courseId }],
    isBlocked: false,
    passwordChangedAt: null,
  });

  Course.findByPk = async () => course;
  Lesson.findOne = async () => lesson;
  QuizAttempt.create = async (data) => ({ id: "attempt-1", ...data });
  QuizAttempt.findOne = async () => attempt;

  globalThis.fetch = async (url, options) => {
    if (String(url).startsWith("http://ai-service.test/")) {
      if (!aiAvailable) {
        return Response.json({ error: "Unavailable" }, { status: 500 });
      }

      assert.equal(options.method, "POST");
      return Response.json({ questions });
    }

    return originals.fetch(url, options);
  };
});

after(async () => {
  User.findByPk = originals.userFindByPk;
  Course.findByPk = originals.courseFindByPk;
  Lesson.findOne = originals.lessonFindOne;
  QuizAttempt.create = originals.attemptCreate;
  QuizAttempt.findOne = originals.attemptFindOne;
  globalThis.fetch = originals.fetch;

  if (originals.jwtSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = originals.jwtSecret;

  if (originals.aiServiceUrl === undefined) delete process.env.AI_SERVICE_URL;
  else process.env.AI_SERVICE_URL = originals.aiServiceUrl;

  if (server) {
    server.close();
    await once(server, "close");
  }
});

const request = (path, { method = "GET", body, authenticated = true } = {}) =>
  originals.fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(authenticated ? { Authorization: `Bearer ${jwt.sign({ id: userId }, secret)}` } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

test("quiz routes generate, protect, and submit quiz attempts", async (t) => {
  await t.test("generates a quiz without exposing correct answers", async () => {
    const response = await request("/generate", {
      method: "POST",
      body: { courseId, lessonId },
    });
    const body = await response.json();

    assert.equal(response.status, 201);
    assert.equal(body.success, true);
    assert.equal(body.attemptId, "attempt-1");
    assert.equal(body.questions.length, 2);
    assert.equal("correct_index" in body.questions[0], false);
  });

  await t.test("rejects learners without paid course access", async () => {
    course.priceValue = 500;

    User.findByPk = async (id) => ({
      id,
      role: "student",
      purchasedCourses: [],
      isBlocked: false,
      passwordChangedAt: null,
    });

    const response = await request("/generate", {
      method: "POST",
      body: { courseId, lessonId },
    });

    assert.equal(response.status, 403);
  });

  await t.test("rejects quiz generation when the AI service fails", async () => {
    aiAvailable = false;

    const response = await request("/generate", {
      method: "POST",
      body: { courseId, lessonId },
    });

    assert.equal(response.status, 502);
  });

  await t.test("rejects unauthenticated quiz generation", async () => {
    const response = await request("/generate", {
      method: "POST",
      body: { courseId, lessonId },
      authenticated: false,
    });

    assert.equal(response.status, 401);
  });

  await t.test("grades answers and returns detailed review", async () => {
    const response = await request("/attempt-1/submit", {
      method: "POST",
      body: { answers: [0, 1] },
    });
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.score, 50);
    assert.equal(body.correctCount, 1);
    assert.equal(body.incorrectCount, 1);
    assert.equal(body.completed, true);
    assert.equal(body.questions[0].isCorrect, true);
    assert.equal(body.questions[1].isCorrect, false);
    assert.equal(body.questions[0].correctAnswer, "A language");
    assert.equal(attempt.saved, true);
  });

  await t.test("rejects an answer list with the wrong number of answers", async () => {
    const response = await request("/attempt-1/submit", {
      method: "POST",
      body: { answers: [0] },
    });

    assert.equal(response.status, 400);
  });

  await t.test("does not allow submitting another learner's attempt", async () => {
    QuizAttempt.findOne = async () => null;

    const response = await request("/attempt-1/submit", {
      method: "POST",
      body: { answers: [0, 1] },
    });

    assert.equal(response.status, 404);
  });

  await t.test("rejects a second submission after an attempt is completed", async () => {
    attempt.completed = true;
    QuizAttempt.findOne = async () => null;

    const response = await request("/attempt-1/submit", {
      method: "POST",
      body: { answers: [0, 1] },
    });

    assert.equal(response.status, 404);
  });
});
