import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ensureProfileCompleteness,
  formatFullName,
  resolveGoogleProfileNames,
} from "../utils/userUtils.js";

test("formatFullName handles missing values and extra whitespace", () => {
  assert.equal(formatFullName("Neeraj", "Saini"), "Neeraj Saini");
  assert.equal(formatFullName("Neeraj", undefined), "Neeraj");
  assert.equal(formatFullName(undefined, undefined), "");
  assert.equal(formatFullName("  Asha  ", "  de   Silva "), "Asha de Silva");
});

test("resolveGoogleProfileNames normalizes whitespace and preserves precedence", () => {
  assert.deepEqual(resolveGoogleProfileNames({ name: "  Asha   Rao " }), {
    firstName: "Asha",
    lastName: "Rao",
    fullName: "Asha Rao",
  });
  assert.deepEqual(resolveGoogleProfileNames({ name: "\tAsha\t  de   Silva\n" }), {
    firstName: "Asha",
    lastName: "de Silva",
    fullName: "Asha de Silva",
  });
  assert.deepEqual(resolveGoogleProfileNames({ name: "  Asha  " }), {
    firstName: "Asha",
    lastName: "",
    fullName: "Asha",
  });
  assert.deepEqual(
    resolveGoogleProfileNames({
      name: "Asha Rao",
      given_name: "Rao",
      family_name: "Asha",
    }),
    {
      firstName: "Rao",
      lastName: "Asha",
      fullName: "Rao Asha",
    },
  );
  assert.deepEqual(
    resolveGoogleProfileNames({
      name: "   \t  ",
      email: "asha.learner@example.com",
    }),
    {
      firstName: "asha.learner",
      lastName: "",
      fullName: "asha.learner",
    },
  );
  assert.deepEqual(
    resolveGoogleProfileNames({
      given_name: "Marie Claire",
      name: "Marie Claire",
    }),
    {
      firstName: "Marie Claire",
      lastName: "",
      fullName: "Marie Claire",
    },
  );
});

test("ensureProfileCompleteness handles missing and complete users", async () => {
  assert.equal(await ensureProfileCompleteness(null), false);
  let saves = 0;
  const user = {
    firstName: " Neeraj ",
    lastName: " Saini ",
    bio: " Developer ",
    avatar_url: " avatar.png ",
    googleId: null,
    isProfileComplete: false,
    async save() {
      saves += 1;
    },
  };

  assert.equal(await ensureProfileCompleteness(user), true);
  assert.equal(user.isProfileComplete, true);
  assert.equal(saves, 1);
});

test("Google-linked profiles require a password and unchanged state is not saved", async () => {
  let saves = 0;
  const user = {
    firstName: "Neeraj",
    lastName: "Saini",
    bio: "Developer",
    avatar_url: "avatar.png",
    googleId: "google-id",
    password: "",
    isProfileComplete: false,
    async save() {
      saves += 1;
    },
  };

  assert.equal(await ensureProfileCompleteness(user), false);
  assert.equal(saves, 0);
});
