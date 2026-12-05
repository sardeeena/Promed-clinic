import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseServerConfig } from './config';

let adminClient: SupabaseClient | null = null;

/**
 * Restricted Server-Only Supabase Secret Client (`SUPABASE_SECRET_KEY`).
 * Use ONLY for:
 *  - Transactional RPCs granted strictly to `service_role` (booking, reschedule, cancel, payments, refunds, daily close, rate limits, bootstrap)
 *  - Supabase Auth Admin operations (staff creation, controlled super-admin bootstrap, password recovery links, user deactivation)
 *  - Public lead/enquiries & audit log appends after server-side validation
 *  - Signed URL generation / storage writes after strict RBAC verification
 * NEVER import in client components or expose keys to browser bundles.
 */
export function getSupabaseAdminClient(): SupabaseClient {
  if (typeof window !== 'undefined') {
    throw new Error('getSupabaseAdminClient must never run in the browser.');
  }
  const { url, secretKey } = getSupabaseServerConfig();
  if (!adminClient) {
    adminClient = createClient(url, secretKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
  }
  return adminClient;
}
