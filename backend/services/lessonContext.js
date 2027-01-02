import Lesson from "../models/Lesson.js";
import LessonContent from "../models/LessonContent.js";
import Module from "../models/Module.js";
import { authorizeCourseAccess } from "../utils/courseAccess.js";

export const MAX_LESSON_CONTEXT_CHARS = 3000;

const positiveId = (value) => {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
};

export async function buildLessonContext(
  user,
  courseId,
  {
    authorize = authorizeCourseAccess,
    ModuleModel = Module,
    LessonModel = Lesson,
    ContentModel = LessonContent,
  } = {},
) {
  const courses = Array.isArray(user?.purchasedCourses) ? user.purchasedCourses : [];
  const course = courses.find(
    (entry) =>
      entry?.progress?.currentLesson != null &&
      (courseId == null || positiveId(entry.courseId) === positiveId(courseId)),
  );
  const activeCourseId = positiveId(course?.courseId);
  const saved = course?.progress?.currentLesson;
  const lessonId = positiveId(
    saved && typeof saved === "object" ? (saved.lessonId ?? saved.id) : saved,
  );
  if (!activeCourseId || !lessonId) return null;
  const access = await authorize(user, activeCourseId);
  if (!access.allowed) return null;

  const modules = await ModuleModel.findAll({
    where: { courseId: activeCourseId },
    attributes: ["id"],
  });
  if (!modules.length) return null;
  const lesson = await LessonModel.findOne({
    where: { id: lessonId, moduleId: modules.map((module) => module.id) },
    attributes: ["id", "title"],
  });
  if (!lesson) return null;
  const content = await ContentModel.findOne({
    where: { lessonId },
    attributes: ["introduction", "keyConcepts"],
  });
  const parts = [];
  if (typeof content?.introduction === "string") parts.push(content.introduction);
  if (content?.keyConcepts) {
    parts.push(
      typeof content.keyConcepts === "string"
        ? content.keyConcepts
        : JSON.stringify(content.keyConcepts),
    );
  }
  const text = Array.from(parts.join("\n\n").trim().toWellFormed())
    .slice(0, MAX_LESSON_CONTEXT_CHARS)
    .join("");
  return {
    text,
    courseId: activeCourseId,
    source: { lessonId: lesson.id, title: lesson.title },
  };
}
