import { query } from '../config/database';
import type { UserRole } from '../config/roles';

export interface UserRecord {
  id: string;
  email: string;
  username: string;
  password_hash: string;
  full_name: string;
  role: UserRole;
  organization: string | null;
  job_title: string | null;
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

export type PublicUser = Omit<UserRecord, 'password_hash'>;

const PUBLIC_COLUMNS = `
  id, email, username, full_name, role, organization, job_title,
  is_active, last_login_at, created_at, updated_at
`;

export async function findByEmailOrUsername(identifier: string): Promise<UserRecord | null> {
  const res = await query<UserRecord>(
    `SELECT * FROM users WHERE LOWER(email) = LOWER($1) OR LOWER(username) = LOWER($1) LIMIT 1`,
    [identifier]
  );
  return res.rows[0] ?? null;
}

export async function findById(id: string): Promise<PublicUser | null> {
  const res = await query<PublicUser>(`SELECT ${PUBLIC_COLUMNS} FROM users WHERE id = $1 LIMIT 1`, [id]);
  return res.rows[0] ?? null;
}

export async function findWithHashById(id: string): Promise<UserRecord | null> {
  const res = await query<UserRecord>(`SELECT * FROM users WHERE id = $1 LIMIT 1`, [id]);
  return res.rows[0] ?? null;
}

export async function createUser(input: {
  email: string;
  username: string;
  passwordHash: string;
  fullName: string;
  role: UserRole;
  organization?: string;
  jobTitle?: string;
}): Promise<PublicUser> {
  const res = await query<PublicUser>(
    `INSERT INTO users (email, username, password_hash, full_name, role, organization, job_title)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING ${PUBLIC_COLUMNS}`,
    [
      input.email.toLowerCase(),
      input.username,
      input.passwordHash,
      input.fullName,
      input.role,
      input.organization ?? null,
      input.jobTitle ?? null,
    ]
  );
  return res.rows[0];
}

export async function updateLastLogin(userId: string): Promise<void> {
  await query(`UPDATE users SET last_login_at = NOW() WHERE id = $1`, [userId]);
}

export async function updateProfile(
  userId: string,
  input: { fullName?: string; organization?: string | null; jobTitle?: string | null }
): Promise<PublicUser | null> {
  const res = await query<PublicUser>(
    `UPDATE users
     SET full_name = COALESCE($2, full_name),
         organization = CASE WHEN $3::boolean THEN $4 ELSE organization END,
         job_title = CASE WHEN $5::boolean THEN $6 ELSE job_title END
     WHERE id = $1
     RETURNING ${PUBLIC_COLUMNS}`,
    [
      userId,
      input.fullName ?? null,
      input.organization !== undefined,
      input.organization ?? null,
      input.jobTitle !== undefined,
      input.jobTitle ?? null,
    ]
  );
  return res.rows[0] ?? null;
}

export async function updatePasswordHash(userId: string, passwordHash: string): Promise<void> {
  await query(`UPDATE users SET password_hash = $2 WHERE id = $1`, [userId, passwordHash]);
}

export async function listUsers(): Promise<PublicUser[]> {
  const res = await query<PublicUser>(`SELECT ${PUBLIC_COLUMNS} FROM users ORDER BY created_at DESC`);
  return res.rows;
}

export async function adminUpdateUser(
  userId: string,
  input: { role?: UserRole; isActive?: boolean }
): Promise<PublicUser | null> {
  const res = await query<PublicUser>(
    `UPDATE users
     SET role = COALESCE($2, role),
         is_active = COALESCE($3, is_active)
     WHERE id = $1
     RETURNING ${PUBLIC_COLUMNS}`,
    [userId, input.role ?? null, input.isActive ?? null]
  );
  return res.rows[0] ?? null;
}
