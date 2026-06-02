import { createClient } from '@/lib/supabase/server';

export type AuditEventType = 
  | 'FILE_DOWNLOAD' 
  | 'FILE_DELETE' 
  | 'FILE_UPLOAD_REQUEST' 
  | 'STORAGE_PROVIDER_ADD' 
  | 'STORAGE_PROVIDER_DELETE' 
  | 'RATE_LIMIT_BREACH' 
  | 'KEY_ROTATION';

interface AuditLogOptions {
  eventType: AuditEventType;
  userId?: string | null;
  targetId?: string | null;
  ipAddress?: string | null;
  metadata?: Record<string, any>;
}

/**
 * Centrally records a security-sensitive event in the database 'audit_logs' table.
 * Runs in server-side contexts (API routes and server actions).
 */
export async function logAuditEvent({
  eventType,
  userId = null,
  targetId = null,
  ipAddress = null,
  metadata = {},
}: AuditLogOptions): Promise<boolean> {
  try {
    const supabase = await createClient();

    // 1. Resolve user ID if not provided explicitly
    let activeUserId = userId;
    if (!activeUserId) {
      const { data: { user } } = await supabase.auth.getUser();
      activeUserId = user?.id || null;
    }

    // 2. Insert the audit trail row
    const { error } = await supabase.from('audit_logs').insert({
      event_type: eventType,
      user_id: activeUserId,
      target_id: targetId,
      ip_address: ipAddress,
      metadata: {
        ...metadata,
        logged_via: 'nextjs_audit_utility',
      },
    });

    if (error) {
      console.error(`[audit] Failed to write audit log for event ${eventType}:`, error);
      return false;
    }

    return true;
  } catch (error) {
    console.error(`[audit] Exception while logging audit event ${eventType}:`, error);
    return false;
  }
}
