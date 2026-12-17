import { AuditLogModel } from '../models/index.js';

export async function recordAuditLog(params: {
  instituteId: string;
  userId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  details?: Record<string, unknown>;
}): Promise<void> {
  await AuditLogModel.create({
    instituteId: params.instituteId,
    userId: params.userId ?? null,
    action: params.action,
    entityType: params.entityType,
    entityId: params.entityId ?? null,
    details: params.details ?? {}
  });
}
