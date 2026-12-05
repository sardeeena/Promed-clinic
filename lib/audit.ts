import { getSupabaseAdminClient } from './supabase/admin';
import type { AuthenticatedUser } from './auth/rbac';

export interface AuditEntryInput {
  user?: AuthenticatedUser | null;
  userEmail?: string | null;
  userRole?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  summary: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string | null;
}

export async function recordAuditLog(entry: AuditEntryInput): Promise<void> {
  const admin = getSupabaseAdminClient();
  const { error } = await admin.from('audit_logs').insert({
    actor_profile_id: entry.user?.id ?? null,
    actor_email: entry.user?.email ?? entry.userEmail ?? null,
    actor_role: entry.user?.role_code ?? entry.userRole ?? null,
    action: entry.action,
    entity_type: entry.entityType,
    entity_id: entry.entityId ?? null,
    summary: entry.summary,
    metadata_json: entry.metadata ?? {},
    ip_address: entry.ipAddress ?? null,
  });

  if (error) {
    console.error('Audit log insert failed:', error.message);
  }
}
