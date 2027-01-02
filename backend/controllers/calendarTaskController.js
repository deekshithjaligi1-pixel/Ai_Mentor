import { CalendarTask } from "../models/modelAssociations.js";
import { AppError, BadRequestError, NotFoundError, forwardError } from "../utils/error.js";

// @desc Get all calendar tasks for user
// @route GET /api/calendar
// @access Private
export const getCalendarTasks = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const tasks = await CalendarTask.findAll({
      where: { userId },
      order: [["createdAt", "ASC"]],
    });
    res.status(200).json(tasks);
  } catch (error) {
    return forwardError(
      next,
      res,
      new AppError(
        "Internal Server Error",
        500,
        "INTERNAL_SERVER_ERROR",
        [],
        error?.message || "Calendar task lookup failed",
      ),
      error,
    );
  }
};
// @desc Create a calendar task
// @route POST /api/calendar
// @access Private
export const createCalendarTask = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { date, text, status } = req.body;
    const task = await CalendarTask.create({
      userId,
      date,
      text,
      status: status || "Upcoming",
    });
    res.status(201).json(task);
  } catch (error) {
    return forwardError(
      next,
      res,
      new AppError(
        "Internal Server Error",
        500,
        "INTERNAL_SERVER_ERROR",
        [],
        error?.message || "Calendar task creation failed",
      ),
      error,
    );
  }
};
// @desc Update a calendar task
// @route PUT /api/calendar/:id
// @access Private
export const updateCalendarTask = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { id } = req.params;
    const { date, text, status } = req.body;
    const task = await CalendarTask.findOne({ where: { id, userId } });
    if (!task) {
      return forwardError(next, res, new NotFoundError("Task not found"));
    }
    if (date !== undefined) task.date = date;
    if (text !== undefined) task.text = text;
    if (status !== undefined) task.status = status;
    await task.save();
    res.status(200).json(task);
  } catch (error) {
    if (error?.parent?.code === "22P02" || error?.original?.code === "22P02") {
      return forwardError(next, res, new BadRequestError("Invalid task ID"), error);
    }
    return forwardError(
      next,
      res,
      new AppError(
        "Internal Server Error",
        500,
        "INTERNAL_SERVER_ERROR",
        [],
        error?.message || "Calendar task update failed",
      ),
      error,
    );
  }
};
// @desc Soft-delete a calendar task
// @route DELETE /api/calendar/:id
// @access Private
export const deleteCalendarTask = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { id } = req.params;
    const task = await CalendarTask.findOne({ where: { id, userId } });
    if (!task) {
      return forwardError(next, res, new NotFoundError("Task not found"));
    }
    await task.destroy();
    res.status(200).json({ success: true, message: "Task deleted successfully" });
  } catch (error) {
    if (error?.parent?.code === "22P02" || error?.original?.code === "22P02") {
      return forwardError(next, res, new BadRequestError("Invalid task ID"), error);
    }
    return forwardError(
      next,
      res,
      new AppError(
        "Internal Server Error",
        500,
        "INTERNAL_SERVER_ERROR",
        [],
        error?.message || "Calendar task deletion failed",
      ),
      error,
    );
  }
};
// @desc Restore a soft-deleted calendar task
// @route POST /api/calendar/:id/restore
// @access Private
export const restoreCalendarTask = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { id } = req.params;
    const task = await CalendarTask.findOne({
      where: { id, userId },
      paranoid: false,
    });
    if (!task) {
      return forwardError(next, res, new NotFoundError("Task not found"));
    }
    if (!task.deletedAt) {
      return forwardError(next, res, new BadRequestError("Task is not deleted"));
    }
    await task.restore();
    res.status(200).json({
      success: true,
      message: "Task restored successfully",
      task,
    });
  } catch (error) {
    if (error?.parent?.code === "22P02" || error?.original?.code === "22P02") {
      return forwardError(next, res, new BadRequestError("Invalid task ID"), error);
    }
    return forwardError(
      next,
      res,
      new AppError(
        "Internal Server Error",
        500,
        "INTERNAL_SERVER_ERROR",
        [],
        error?.message || "Calendar task restoration failed",
      ),
      error,
    );
  }
};
