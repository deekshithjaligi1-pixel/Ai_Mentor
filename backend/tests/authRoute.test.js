import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

process.env.JWT_SECRET = "test-jwt-secret";
process.env.NODE_ENV = "test";

const { default: express } = await import("express");
const { default: User } = await import("../models/User.js");
const { default: Notification } = await import("../models/Notification.js");
const { authServices } = await import("../services/authExternalServices.js");
const { default: authRoutes } = await import("../routes/auth.js");
const { errorHandler } = await import("../middleware/errorMiddleware.js");

// In-memory mock database for auth tests
const MOCK_USERS = [
  {
    id: 1,
    firstName: "Test",
    lastName: "User",
    name: "Test User",
    email: "existing@example.com",
    password: "$2a$10$FakeHashedPassword", // bcrypt hash stub or mock matchPassword
    role: "student",
    isBlocked: false,
    isProfileComplete: true,
    purchasedCourses: [],
    matchPassword: async (pwd) => pwd === "CorrectPassword123!",
  },
  {
    id: 2,
    firstName: "Blocked",
    lastName: "User",
    name: "Blocked User",
    email: "blocked@example.com",
    password: "$2a$10$FakeHashedPassword",
    role: "student",
    isBlocked: true,
    isProfileComplete: true,
    purchasedCourses: [],
    matchPassword: async (pwd) => pwd === "CorrectPassword123!",
  },
  {
    id: 3,
    firstName: "Case",
    lastName: "User",
    name: "Case User",
    email: "CaseSensitive@Example.COM",
    password: "$2a$10$FakeHashedPassword",
    role: "student",
    isBlocked: false,
    isProfileComplete: true,
    purchasedCourses: [],
    matchPassword: async (pwd) => pwd === " PaddedPass123! ",
    save: async () => {},
  },
];

const originals = {
  findOne: User.findOne,
  create: User.create,
  notificationCreate: Notification.create,
  sendEmail: authServices.sendEmail,
};

let findOneCalls = [];
let createCalls = [];
let sendEmailCalls = [];

let server;
let baseUrl;

before(async () => {
  User.findOne = async ({ where }) => {
    findOneCalls.push(where.email);
    return MOCK_USERS.find((u) => u.email === where.email) ?? null;
  };

  Notification.create = async (notificationData) => ({
    id: "test-notification",
    ...notificationData,
  });

  authServices.sendEmail = async (options) => {
    sendEmailCalls.push(options);
    return { messageId: "mock-message-id" };
  };

  User.create = async (userData) => {
    createCalls.push(userData);
    const newUser = {
      id: MOCK_USERS.length + 1,
      ...userData,
      role: "student",
      isBlocked: false,
      isProfileComplete: true,
      purchasedCourses: [],
      matchPassword: async (pwd) => pwd === userData.password,
      save: async () => {},
    };
    MOCK_USERS.push(newUser);
    return newUser;
  };

  const app = express();
  app.use(express.json());
  app.use("/api/auth", authRoutes);
  app.use(errorHandler);

  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  User.findOne = originals.findOne;
  await new Promise((resolve) => server.close(resolve));
  await new Promise((resolve) => setImmediate(resolve));
  User.create = originals.create;
  Notification.create = originals.notificationCreate;
  authServices.sendEmail = originals.sendEmail;
});

const post = (path, body) =>
  fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

test("registering a new user with valid details returns 201 and JWT token", async () => {
  const res = await post("/api/auth/register", {
    firstName: "John",
    lastName: "Doe",
    name: "John Doe",
    email: "newuser@example.com",
    password: "Password123!",
  });

  assert.equal(res.status, 201);
  const data = await res.json();
  assert.equal(data.email, "newuser@example.com");
  assert.ok(data.token, "JWT token should be returned");
});

test("registering with an already existing email returns 409", async () => {
  const res = await post("/api/auth/register", {
    firstName: "Test",
    lastName: "User",
    name: "Test User",
    email: "existing@example.com",
    password: "Password123!",
  });

  assert.equal(res.status, 409);
  const data = await res.json();
  assert.equal(data.error.message, "User already exists");
  assert.equal(data.error.code, "CONFLICT");
});

test("login with wrong password returns 401", async () => {
  const res = await post("/api/auth/login", {
    email: "existing@example.com",
    password: "WrongPassword!",
  });

  assert.equal(res.status, 401);
  const data = await res.json();
  assert.equal(data.error.message, "Invalid email or password");
  assert.equal(data.error.code, "UNAUTHORIZED");
});

test("login with valid credentials returns 200 and token", async () => {
  const res = await post("/api/auth/login", {
    email: "existing@example.com",
    password: "CorrectPassword123!",
  });

  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.email, "existing@example.com");
  assert.ok(data.token);
});

test("login for a blocked user returns 403 Account suspended", async () => {
  const res = await post("/api/auth/login", {
    email: "blocked@example.com",
    password: "CorrectPassword123!",
  });

  assert.equal(res.status, 403);
  const data = await res.json();
  assert.equal(data.error.message, "Account suspended");
  assert.equal(data.error.code, "FORBIDDEN");
});

test("register trims surrounding email whitespace, preserves case, and leaves password untouched", async () => {
  findOneCalls = [];
  createCalls = [];
  const rawPassword = " Password123! ";
  const res = await post("/api/auth/register", {
    firstName: "Alice",
    lastName: "Smith",
    name: "Alice Smith",
    email: "  Alice.Smith@Example.COM  ",
    password: rawPassword,
  });

  assert.equal(res.status, 201);
  const data = await res.json();
  assert.equal(data.email, "Alice.Smith@Example.COM");
  assert.deepEqual(findOneCalls, ["Alice.Smith@Example.COM"]);
  assert.equal(createCalls.length, 1);
  assert.equal(createCalls[0].email, "Alice.Smith@Example.COM");
  assert.equal(createCalls[0].password, rawPassword);
});

test("register rejects internal whitespace in email before database lookup", async () => {
  for (const badEmail of [
    "student @example.com",
    "student@ example.com",
    "student @ example.com",
  ]) {
    findOneCalls = [];
    createCalls = [];
    const res = await post("/api/auth/register", {
      firstName: "Bad",
      lastName: "Email",
      name: "Bad Email",
      email: badEmail,
      password: "Password123!",
    });

    assert.equal(res.status, 400);
    const data = await res.json();
    assert.equal(data.error.code, "VALIDATION_ERROR");
    assert.equal(findOneCalls.length, 0);
    assert.equal(createCalls.length, 0);
  }
});

test("login trims surrounding email whitespace, preserves case, and does not trim password", async () => {
  for (const emailInput of [
    " CaseSensitive@Example.COM",
    "CaseSensitive@Example.COM ",
    " CaseSensitive@Example.COM ",
  ]) {
    findOneCalls = [];
    const res = await post("/api/auth/login", {
      email: emailInput,
      password: " PaddedPass123! ",
    });

    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.email, "CaseSensitive@Example.COM");
    assert.deepEqual(findOneCalls, ["CaseSensitive@Example.COM"]);
  }

  // Trimmed password must not match a password stored with surrounding spaces
  const wrongPwdRes = await post("/api/auth/login", {
    email: " CaseSensitive@Example.COM ",
    password: "PaddedPass123!",
  });
  assert.equal(wrongPwdRes.status, 401);
});

test("login rejects internal whitespace in email before authentication", async () => {
  for (const badEmail of [
    "student @example.com",
    "student@ example.com",
    "student @ example.com",
  ]) {
    findOneCalls = [];
    const res = await post("/api/auth/login", {
      email: badEmail,
      password: "CorrectPassword123!",
    });

    assert.equal(res.status, 400);
    const data = await res.json();
    assert.equal(data.error.code, "VALIDATION_ERROR");
    assert.equal(findOneCalls.length, 0);
  }
});

test("forgot-password trims surrounding email whitespace, preserves case, and keeps generic response", async () => {
  process.env.FRONTEND_URL = "http://frontend.test";
  findOneCalls = [];
  sendEmailCalls = [];

  const res = await post("/api/auth/forgot-password", {
    email: "  CaseSensitive@Example.COM  ",
  });

  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), {
    message: "If an account exists for this email, a reset link has been sent.",
  });
  assert.deepEqual(findOneCalls, ["CaseSensitive@Example.COM"]);
  assert.equal(sendEmailCalls.length, 1);
  assert.equal(sendEmailCalls[0].email, "CaseSensitive@Example.COM");
});

test("forgot-password rejects internal whitespace in email", async () => {
  for (const badEmail of [
    "student @example.com",
    "student@ example.com",
    "student @ example.com",
  ]) {
    findOneCalls = [];
    sendEmailCalls = [];
    const res = await post("/api/auth/forgot-password", {
      email: badEmail,
    });

    assert.equal(res.status, 400);
    const data = await res.json();
    assert.equal(data.error.code, "VALIDATION_ERROR");
    assert.equal(findOneCalls.length, 0);
    assert.equal(sendEmailCalls.length, 0);
  }
});
