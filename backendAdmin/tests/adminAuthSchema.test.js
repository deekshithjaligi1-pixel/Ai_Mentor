import { test } from "node:test";
import assert from "node:assert/strict";
import {
  adminLoginSchema,
  adminRegisterSchema,
  changePasswordSchema,
} from "../schemas/adminAuthSchema.js";

test("admin login accepts valid credentials", () => {
  assert.equal(
    adminLoginSchema.safeParse({ email: "admin@example.com", password: "password" }).success,
    true,
  );
});

test("admin login rejects malformed email and missing password", () => {
  const result = adminLoginSchema.safeParse({ email: "bad", password: "" });
  assert.equal(result.success, false);
  assert.deepEqual(
    new Set(result.error.issues.map((issue) => issue.path[0])),
    new Set(["email", "password"]),
  );
});

test("admin registration enforces all credential rules", () => {
  assert.equal(
    adminRegisterSchema.safeParse({
      name: "Admin User",
      email: "admin@example.com",
      password: "StrongPass1!",
    }).success,
    true,
  );
  const invalid = adminRegisterSchema.safeParse({ name: "A", email: "bad", password: "weak" });
  assert.equal(invalid.success, false);
  const paths = new Set(invalid.error.issues.map((issue) => issue.path[0]));
  for (const field of ["name", "email", "password"]) assert.equal(paths.has(field), true);
});

test("change password requires current and strong new passwords", () => {
  assert.equal(
    changePasswordSchema.safeParse({ currentPassword: "current", newPassword: "NewStrong1!" })
      .success,
    true,
  );
  assert.equal(
    changePasswordSchema.safeParse({ currentPassword: "", newPassword: "weak" }).success,
    false,
  );
});

test("admin login trims surrounding email whitespace", () => {
  const result = adminLoginSchema.safeParse({
    email: "  editor@example.org \t",
    password: " password ",
  });

  assert.equal(result.success, true);
  assert.equal(result.data.email, "editor@example.org");
  assert.equal(result.data.password, " password ");
});

test("admin registration trims surrounding email whitespace", () => {
  const result = adminRegisterSchema.safeParse({
    name: "Admin User",
    email: "  editor@example.org ",
    password: "StrongPass1!",
  });

  assert.equal(result.success, true);
  assert.equal(result.data.email, "editor@example.org");
});

test("admin login and registration reject whitespace-only and internal-space emails", () => {
  const invalidEmails = ["   ", "edit or@example.org"];

  for (const email of invalidEmails) {
    assert.equal(adminLoginSchema.safeParse({ email, password: "password" }).success, false);

    assert.equal(
      adminRegisterSchema.safeParse({
        name: "Admin User",
        email,
        password: "StrongPass1!",
      }).success,
      false,
    );
  }
});
