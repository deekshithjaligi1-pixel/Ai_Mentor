import { test } from "node:test";
import assert from "node:assert/strict";
import { Admin } from "../models/index.js";
import { registerAdmin, loginAdmin } from "../controllers/authController.js";

function createResponse() {
  return {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.body = data;
      return this;
    },
  };
}

test("registerAdmin looks up and creates admin with trimmed email", async () => {
  const originalFindOne = Admin.findOne;
  const originalCreate = Admin.create;

  let lookupEmail;
  let createdData;

  Admin.findOne = async ({ where }) => {
    lookupEmail = where.email;
    return null;
  };

  Admin.create = async (data) => {
    createdData = data;
    return {
      id: 1,
      name: data.name,
      email: data.email,
      role: data.role,
    };
  };

  try {
    const req = {
      body: {
        name: "Admin User",
        email: "  editor@example.org ",
        password: " StrongPass1! ",
      },
    };
    const res = createResponse();

    await registerAdmin(req, res);

    assert.equal(lookupEmail, "editor@example.org");
    assert.equal(createdData.email, "editor@example.org");
    assert.equal(createdData.password, " StrongPass1! ");
    assert.equal(res.statusCode, 201);
    assert.equal(res.body.email, "editor@example.org");
  } finally {
    Admin.findOne = originalFindOne;
    Admin.create = originalCreate;
  }
});

test("registerAdmin preserves duplicate account behavior", async () => {
  const originalFindOne = Admin.findOne;
  const originalCreate = Admin.create;

  let createCalled = false;

  Admin.findOne = async () => ({ id: 1 });
  Admin.create = async () => {
    createCalled = true;
  };

  try {
    const req = {
      body: {
        name: "Admin User",
        email: "  editor@example.org ",
        password: "StrongPass1!",
      },
    };
    const res = createResponse();

    await registerAdmin(req, res);

    assert.equal(res.statusCode, 400);
    assert.equal(res.body.message, "Admin already exists");
    assert.equal(createCalled, false);
  } finally {
    Admin.findOne = originalFindOne;
    Admin.create = originalCreate;
  }
});

test("loginAdmin looks up admin with trimmed email and preserves password", async () => {
  const originalFindOne = Admin.findOne;

  let lookupEmail;
  let matchedPassword;

  const mockAdmin = {
    id: 2,
    name: "Admin User",
    email: "editor@example.org",
    role: "admin",
    status: "active",
    async matchPassword(password) {
      matchedPassword = password;
      return true;
    },
  };

  Admin.findOne = async ({ where }) => {
    lookupEmail = where.email;
    return mockAdmin;
  };

  const originalJwtSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "test_secret";

  try {
    const req = {
      body: {
        email: "  editor@example.org\t",
        password: " password ",
      },
    };
    const res = createResponse();

    await loginAdmin(req, res);

    assert.equal(lookupEmail, "editor@example.org");
    assert.equal(matchedPassword, " password ");
    assert.equal(res.body.email, "editor@example.org");
    assert.ok(res.body.token);
  } finally {
    Admin.findOne = originalFindOne;

    if (originalJwtSecret === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = originalJwtSecret;
    }
  }
});
