import { AuditLog } from '../models/AuditLog.js';

export async function audit(req, { action, entity, entityId = null, campus = null, details = {} }) {
  try {
    await AuditLog.create({
      actor: req?.user?._id || null,
      actorName: req?.user?.name || 'System',
      action,
      entity,
      entityId: entityId ? String(entityId) : null,
      campus,
      details,
    });
  } catch (e) {
    // Never block the real action because the log failed.
    console.error('audit log failed', e.message);
  }
}
