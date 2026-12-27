import { CourseReports } from "../models/CourseReports.js";
import { User, Notification } from "../models/index.js";
import { logServerError, sendServerError } from "../utils/apiError.js";
import { buildPaginationMeta, parseReportQuery } from "../utils/reportQuery.js";
const COURSE_REPORT_STATUSES = ["pending", "resolved", "rejected"];

CourseReports.belongsTo(User, {
  foreignKey: "userId",
  as: "user",
});

export const updateReportStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status, reason } = req.body;

    if (!["pending", "resolved", "rejected"].includes(status)) {
      return res.status(400).json({
        message: "Invalid status",
      });
    }

    if (status === "rejected" && (!reason || !String(reason).trim())) {
      return res.status(400).json({
        message: "Rejection reason is required",
      });
    }

    const report = await CourseReports.findByPk(id);

    if (!report) {
      return res.status(404).json({
        message: "Report not found",
      });
    }

    report.status = status;
    await report.save();

    if (status === "resolved" || status === "rejected") {
      const title =
        status === "resolved" ? "Your report has been resolved" : "Your report was rejected";

      const baseMessage =
        status === "resolved"
          ? `Your report on "${report.courseName}" has been reviewed and marked as resolved.`
          : `Your report on "${report.courseName}" was rejected. Reason: ${reason}`;

      try {
        await Notification.create({
          userId: report.userId,
          title,
          message: baseMessage,
          type: "account",
          metadata: {
            reportId: report.id,
            status,
            ...(status === "rejected" ? { reason } : {}),
          },
        });
      } catch (notifyErr) {
        // Log only: a failed notification must not fail the status update
        logServerError(req, notifyErr, "courseReportsController.updateReportStatus.notification");
      }
    }

    res.status(200).json({
      message: "Report updated successfully",
      data: report,
    });
  } catch (err) {
    return sendServerError(req, res, err, "courseReportsController.updateReportStatus");
  }
};

export const deleteReport = async (req, res) => {
  try {
    const { id } = req.params;
    const report = await CourseReports.findByPk(id);

    if (!report) {
      return res.status(404).json({
        message: "Report not found",
      });
    }

    await report.destroy();

    res.status(200).json({
      message: "Report deleted successfully",
    });
  } catch (err) {
    return sendServerError(req, res, err, "courseReportsController.deleteReport");
  }
};

export const getAllCourseReports = async (req, res) => {
  try {
    const parsed = parseReportQuery(req.query, COURSE_REPORT_STATUSES);
    if (!parsed.ok) {
      return res.status(400).json({
        success: false,
        message: parsed.message,
      });
    }

    const { count, rows } = await CourseReports.findAndCountAll({
      where: parsed.where,
      include: [
        {
          model: User,
          as: "user",
          attributes: ["name"],
        },
      ],
      order: [
        ["createdAt", "DESC"],
        ["id", "DESC"],
      ],
      limit: parsed.limit,
      offset: parsed.offset,
      distinct: true,
    });

    res.status(200).json({
      success: true,
      data: rows,
      pagination: buildPaginationMeta({
        page: parsed.page,
        limit: parsed.limit,
        total: count,
      }),
    });
  } catch (err) {
    return sendServerError(req, res, err, "courseReportsController.getAllCourseReports");
  }
};
