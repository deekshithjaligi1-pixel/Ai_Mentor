import { AdminAuditEvent } from "../models/index.js";

const SENSITIVE_KEY_PATTERN =
  /(password|token|secret|authorization|credential|api.?key|card|cvv|cvc|payment.?secret)/i;

export const sanitizeAuditMetadata = (metadata) => {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(metadata)
      .filter(([key]) => !SENSITIVE_KEY_PATTERN.test(key))
      .map(([key, value]) => [
        key,
        value && typeof value === "object" && !Array.isArray(value)
          ? sanitizeAuditMetadata(value)
          : value,
      ]),
  );
};

export const recordAdminAudit = async (
  { actorId, action, targetType, targetId, metadata = {} },
  { transaction, AuditEventModel = AdminAuditEvent } = {},
) => {
  if (!actorId || !action || !targetType || targetId === undefined || targetId === null) {
    throw new Error("Admin audit event requires actor, action, target type, and target ID");
  }

  return AuditEventModel.create(
    {
      actorId: String(actorId),
      action,
      targetType,
      targetId: String(targetId),
      metadata: sanitizeAuditMetadata(metadata),
    },
    { transaction },
  );
};
