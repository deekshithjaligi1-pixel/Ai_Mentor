import test from "node:test";
import assert from "node:assert/strict";
import { compareByOrderThenCreatedAtThenId } from "../controllers/courseController.js";

test("equal position and timestamp, different IDs -> lower ID first", () => {
  const items = [
    { id: 42, order: 1, createdAt: "2026-01-01T10:00:00.000Z" },
    { id: 41, order: 1, createdAt: "2026-01-01T10:00:00.000Z" },
  ];
  items.sort(compareByOrderThenCreatedAtThenId);
  assert.deepEqual(
    items.map((i) => i.id),
    [41, 42],
  );
});

test("equal position, different creation times -> earlier creation time first", () => {
  const items = [
    { id: 1, order: 1, createdAt: "2026-01-01T11:00:00.000Z" },
    { id: 2, order: 1, createdAt: "2026-01-01T09:00:00.000Z" },
  ];
  items.sort(compareByOrderThenCreatedAtThenId);
  assert.deepEqual(
    items.map((i) => i.id),
    [2, 1],
  );
});

test("lower ID with later position -> explicit position wins", () => {
  const items = [
    { id: 10, order: 2, createdAt: "2026-01-01T09:00:00.000Z" },
    { id: 41, order: 1, createdAt: "2026-01-01T10:00:00.000Z" },
    { id: 42, order: 1, createdAt: "2026-01-01T10:00:00.000Z" },
  ];
  items.sort(compareByOrderThenCreatedAtThenId);
  assert.deepEqual(
    items.map((i) => i.id),
    [41, 42, 10],
  );
});

test("missing position and position zero -> explicit zero comes first", () => {
  const items = [
    { id: 1, order: null, createdAt: "2026-01-01T08:00:00.000Z" },
    { id: 2, order: undefined, createdAt: "2026-01-01T08:00:00.000Z" },
    { id: 3, order: 0, createdAt: "2026-01-01T12:00:00.000Z" },
  ];
  items.sort(compareByOrderThenCreatedAtThenId);
  assert.deepEqual(
    items.map((i) => i.id),
    [3, 1, 2],
  );
});

test("two empty modules with identical timestamps and positions -> stable order by ID", () => {
  const modules = [
    { id: 20, order: 1, createdAt: "2026-01-01T10:00:00.000Z", lessons: [] },
    { id: 15, order: 1, createdAt: "2026-01-01T10:00:00.000Z", lessons: [] },
  ];
  modules.sort(compareByOrderThenCreatedAtThenId);
  assert.deepEqual(
    modules.map((m) => m.id),
    [15, 20],
  );
});
