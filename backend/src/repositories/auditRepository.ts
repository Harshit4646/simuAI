import { query } from '../config/database';

export interface AuditLogInput {
  userId?: string | null;
  action: string;
  entityType?: string;
  entityId?: string;
  ipAddress?: string;
  userAgent?: string;
  status?: 'success' | 'failure';
  metadata?: Record<string, unknown>;
}

export interface AuditLogRecord {
  id: string;
  user_id: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  ip_address: string | null;
  user_agent: string | null;
  status: 'success' | 'failure';
  metadata: Record<string, unknown>;
  created_at: string;
}

export async function createAuditLog(input: AuditLogInput): Promise<void> {
  await query(
    `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, ip_address, user_agent, status, metadata)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
    [
      input.userId ?? null,
      input.action,
      input.entityType ?? null,
      input.entityId ?? null,
      input.ipAddress ?? null,
      input.userAgent ?? null,
      input.status ?? 'success',
      JSON.stringify(input.metadata ?? {}),
    ]
  );
}

export async function listAuditLogs(limit = 50): Promise<AuditLogRecord[]> {
  const safeLimit = Math.min(Math.max(limit, 1), 200);
  const res = await query<AuditLogRecord>(
    `SELECT id, user_id, action, entity_type, entity_id, ip_address, user_agent, status, metadata, created_at
     FROM audit_logs
     ORDER BY created_at DESC
     LIMIT $1`,
    [safeLimit]
  );
  return res.rows;
}
