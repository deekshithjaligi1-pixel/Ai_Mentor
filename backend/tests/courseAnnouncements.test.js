import { describe, it, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import Notification from "../models/Notification.js";
import User from "../models/User.js";
import { CourseAnnouncement, CourseAnnouncementRead } from "../models/CourseAnnouncement.js";
import {
  listCourseAnnouncements,
  createCourseAnnouncement,
  updateCourseAnnouncement,
  archiveCourseAnnouncement,
  markCourseAnnouncementRead,
} from "../controllers/notificationController.js";

const mockRes = () => {
  const res = {
    statusCode: 200,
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
  return res;
};

describe("Course announcements controller (#721)", () => {
  afterEach(() => {
    mock.restoreAll();
  });

  it("blocks non-staff users from creating, updating, or archiving", async () => {
    const req = {
      params: { courseId: "6", announcementId: "a1" },
      body: { title: "Update", message: "Details" },
      user: { id: "u1", role: "user", purchasedCourses: [{ courseId: 6 }] },
    };

    const createRes = mockRes();
    await createCourseAnnouncement(req, createRes);
    assert.equal(createRes.statusCode, 403);

    const updateRes = mockRes();
    await updateCourseAnnouncement(req, updateRes);
    assert.equal(updateRes.statusCode, 403);

    const archiveRes = mockRes();
    await archiveCourseAnnouncement(req, archiveRes);
    assert.equal(archiveRes.statusCode, 403);
  });

  it("blocks non-enrolled learners from listing or marking announcements read", async () => {
    const req = {
      params: { courseId: "6", announcementId: "a1" },
      query: {},
      user: { id: "u2", role: "user", purchasedCourses: [{ courseId: 99 }] },
    };

    const listRes = mockRes();
    await listCourseAnnouncements(req, listRes);
    assert.equal(listRes.statusCode, 403);

    const readRes = mockRes();
    await markCourseAnnouncementRead(req, readRes);
    assert.equal(readRes.statusCode, 403);
  });

  it("hides archived announcements from learners and returns per-learner read state", async () => {
    const findAllMock = mock.method(CourseAnnouncement, "findAll", async () => [
      { id: "a1", courseId: 6, title: "Welcome", message: "Hi", status: "active" },
      { id: "a2", courseId: 6, title: "New Lab", message: "Check it", status: "active" },
    ]);
    mock.method(CourseAnnouncementRead, "findAll", async () => [
      { announcementId: "a1", readAt: "2026-12-24T10:00:00.000Z" },
    ]);

    const req = {
      params: { courseId: "6" },
      query: { includeArchived: "true" },
      user: { id: "u1", role: "user", purchasedCourses: [{ courseId: 6 }] },
    };
    const res = mockRes();

    await listCourseAnnouncements(req, res);

    assert.deepEqual(findAllMock.mock.calls[0].arguments[0], {
      where: { courseId: 6, status: "active" },
      order: [["createdAt", "DESC"]],
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.unreadCount, 1);
    assert.equal(res.body.canManage, false);
    assert.equal(res.body.announcements[0].isRead, true);
    assert.equal(res.body.announcements[1].isRead, false);
  });

  it("allows staff to publish and notifies enrolled learners via existing Notification model", async () => {
    mock.method(CourseAnnouncement, "create", async () => ({
      id: "a10",
      courseId: 6,
      authorId: "admin1",
      title: "Live Q&A",
      message: "Starts Friday",
      status: "active",
    }));
    mock.method(User, "findAll", async () => [
      { id: "admin1", purchasedCourses: [{ courseId: 6 }] },
      { id: "u1", purchasedCourses: [{ courseId: 6 }] },
      { id: "u2", purchasedCourses: [{ courseId: 99 }] },
    ]);
    const notifyMock = mock.method(Notification, "create", async () => ({ id: "n1" }));

    const req = {
      params: { courseId: "6" },
      body: { title: "Live Q&A", message: "Starts Friday" },
      user: { id: "admin1", role: "admin", purchasedCourses: [] },
    };
    const res = mockRes();

    await createCourseAnnouncement(req, res);

    assert.equal(res.statusCode, 201);
    assert.equal(notifyMock.mock.callCount(), 1);
    assert.equal(notifyMock.mock.calls[0].arguments[0].userId, "u1");
    assert.equal(notifyMock.mock.calls[0].arguments[0].type, "course");
    assert.deepEqual(notifyMock.mock.calls[0].arguments[0].metadata, {
      kind: "course_announcement",
      courseId: 6,
      announcementId: "a10",
    });
  });

  it("allows staff to update, archive, and view archived announcements", async () => {
    let savedCount = 0;
    const record = {
      id: "a1",
      courseId: 6,
      title: "Old title",
      message: "Old message",
      status: "active",
      archivedAt: null,
      async save() {
        savedCount += 1;
        return this;
      },
    };
    mock.method(CourseAnnouncement, "findOne", async () => record);

    const staffUser = { id: "admin1", role: "admin", purchasedCourses: [] };

    const updateRes = mockRes();
    await updateCourseAnnouncement(
      {
        params: { courseId: "6", announcementId: "a1" },
        body: { title: "Updated title", message: "Updated message" },
        user: staffUser,
      },
      updateRes,
    );
    assert.equal(updateRes.statusCode, 200);
    assert.equal(record.title, "Updated title");
    assert.equal(savedCount, 1);

    const archiveRes = mockRes();
    await archiveCourseAnnouncement(
      {
        params: { courseId: "6", announcementId: "a1" },
        user: staffUser,
      },
      archiveRes,
    );
    assert.equal(archiveRes.statusCode, 200);
    assert.equal(record.status, "archived");
    assert.ok(record.archivedAt instanceof Date);

    const findAllMock = mock.method(CourseAnnouncement, "findAll", async () => []);
    const listRes = mockRes();
    await listCourseAnnouncements(
      {
        params: { courseId: "6" },
        query: { includeArchived: "true" },
        user: staffUser,
      },
      listRes,
    );
    assert.deepEqual(findAllMock.mock.calls[0].arguments[0], {
      where: { courseId: 6 },
      order: [["createdAt", "DESC"]],
    });
  });

  it("persists per-learner read state and rejects archived announcements for learners", async () => {
    let findOneCalls = 0;
    mock.method(CourseAnnouncement, "findOne", async () => {
      findOneCalls += 1;
      if (findOneCalls === 1) {
        return { id: "a1", courseId: 6, status: "active" };
      }
      return null;
    });
    const readMock = mock.method(CourseAnnouncementRead, "findOrCreate", async () => [
      { announcementId: "a1", userId: "u1", readAt: "2026-12-24T12:00:00.000Z" },
      true,
    ]);

    const okRes = mockRes();
    await markCourseAnnouncementRead(
      {
        params: { courseId: "6", announcementId: "a1" },
        user: { id: "u1", role: "user", purchasedCourses: [{ courseId: 6 }] },
      },
      okRes,
    );
    assert.equal(okRes.statusCode, 200);
    assert.equal(okRes.body.isRead, true);
    assert.deepEqual(readMock.mock.calls[0].arguments[0].where, {
      announcementId: "a1",
      userId: "u1",
    });

    const archivedRes = mockRes();
    await markCourseAnnouncementRead(
      {
        params: { courseId: "6", announcementId: "a-archived" },
        user: { id: "u1", role: "user", purchasedCourses: [{ courseId: 6 }] },
      },
      archivedRes,
    );
    assert.equal(archivedRes.statusCode, 404);
  });
});
