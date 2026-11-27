import { db } from "./db";

export function audit(userId: string | null, entity: string, entityId: string, action: string, changes?: object) {
  return db.auditLog.create({ data: { userId, entity, entityId, action, changes: changes ?? undefined } });
}
