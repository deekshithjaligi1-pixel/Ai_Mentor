import { test } from "node:test";
import assert from "node:assert/strict";
import {
  emailSchema,
  forgotPasswordSchema,
  googleLoginSchema,
  loginSchema,
  normalizeEmail,
  registerSchema,
  resetPasswordSchema,
} from "../schemas/authSchema.js";

const validRegistration = {
  firstName: "Neeraj",
  lastName: "Saini",
  name: "Neeraj Saini",
  email: "neeraj@example.com",
  password: "StrongPass1!",
};

test("registerSchema accepts a complete valid registration", () => {
  assert.equal(registerSchema.safeParse(validRegistration).success, true);
});

test("registerSchema rejects invalid names, email, and weak passwords", () => {
  const result = registerSchema.safeParse({
    firstName: "",
    lastName: "",
    name: "N",
    email: "invalid",
    password: "weak",
  });
  assert.equal(result.success, false);
  const paths = new Set(result.error.issues.map((issue) => issue.path[0]));
  for (const field of ["firstName", "lastName", "name", "email", "password"]) {
    assert.equal(paths.has(field), true);
  }
});

test("auth request schemas enforce required fields", () => {
  assert.equal(loginSchema.safeParse({ email: "a@example.com", password: "x" }).success, true);
  assert.equal(loginSchema.safeParse({ email: "bad", password: "" }).success, false);
  assert.equal(forgotPasswordSchema.safeParse({ email: "bad" }).success, false);
  assert.equal(resetPasswordSchema.safeParse({ password: "StrongPass1!" }).success, true);
  assert.equal(googleLoginSchema.safeParse({ idToken: "" }).success, false);
});

test("emailSchema trims surrounding whitespace and preserves letter case", () => {
  for (const input of [" student@example.com", "student@example.com ", " student@example.com "]) {
    const result = emailSchema.safeParse(input);
    assert.equal(result.success, true);
    assert.equal(result.data, "student@example.com");
  }

  const cased = emailSchema.safeParse("  Student.Name@Example.COM  ");
  assert.equal(cased.success, true);
  assert.equal(cased.data, "Student.Name@Example.COM");
  assert.equal(normalizeEmail("  Student.Name@Example.COM  "), "Student.Name@Example.COM");
});

test("auth schemas reject internal whitespace in email", () => {
  for (const invalidEmail of [
    "student @example.com",
    "student@ example.com",
    "student @ example.com",
  ]) {
    assert.equal(
      registerSchema.safeParse({ ...validRegistration, email: invalidEmail }).success,
      false,
    );
    assert.equal(
      loginSchema.safeParse({ email: invalidEmail, password: "Password123!" }).success,
      false,
    );
    assert.equal(forgotPasswordSchema.safeParse({ email: invalidEmail }).success, false);
  }
});

test("registerSchema and loginSchema do not trim or normalize passwords", () => {
  const paddedPassword = " Password123! ";
  const regResult = registerSchema.safeParse({
    ...validRegistration,
    email: " user@example.com ",
    password: paddedPassword,
  });
  assert.equal(regResult.success, true);
  assert.equal(regResult.data.email, "user@example.com");
  assert.equal(regResult.data.password, paddedPassword);

  const loginResult = loginSchema.safeParse({
    email: " user@example.com ",
    password: paddedPassword,
  });
  assert.equal(loginResult.success, true);
  assert.equal(loginResult.data.email, "user@example.com");
  assert.equal(loginResult.data.password, paddedPassword);
});
