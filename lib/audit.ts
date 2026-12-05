import type { DatabaseSync } from 'node:sqlite';
import type { AuthenticatedUser } from './auth/rbac';

export interface AuditEntryInput {
  user?: AuthenticatedUser | null;
  userEmail?: string | null;
  userRole?: string | null;
  action: string;
  entityType: string;
  entityId?: string | number | null;
  summary: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string | null;
}

export function recordAuditLog(db: DatabaseSync, entry: AuditEntryInput): void {
  db.prepare(
    `INSERT INTO audit_logs (user_id, user_email, user_role, action, entity_type, entity_id, summary, metadata_json, ip_address)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    entry.user?.id ?? null,
    entry.user?.email ?? entry.userEmail ?? null,
    entry.user?.role_code ?? entry.userRole ?? null,
    entry.action,
    entry.entityType,
    entry.entityId !== undefined && entry.entityId !== null ? String(entry.entityId) : null,
    entry.summary,
    JSON.stringify(entry.metadata ?? {}),
    entry.ipAddress ?? null
  );
}
