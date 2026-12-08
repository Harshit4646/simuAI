import bcrypt from 'bcryptjs';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { env } from '../config/env';
import type { UserRole } from '../config/roles';
import { ApiError } from '../middleware/errorHandler';
import { createAuditLog } from '../repositories/auditRepository';
import {
  createUser,
  findByEmailOrUsername,
  findById,
  findWithHashById,
  updateLastLogin,
  updatePasswordHash,
  type PublicUser,
} from '../repositories/userRepository';

const BCRYPT_ROUNDS = 12;

export interface JwtPayload {
  sub: string;
  role: UserRole;
  username: string;
}

export interface RequestMeta {
  ipAddress?: string;
  userAgent?: string;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function signAccessToken(user: { id: string; role: UserRole; username: string }): string {
  const payload: JwtPayload = {
    sub: user.id,
    role: user.role,
    username: user.username,
  };
  const options: SignOptions = {
    expiresIn: env.jwtExpiresIn as SignOptions['expiresIn'],
  };
  return jwt.sign(payload, env.jwtSecret, options);
}

export function verifyAccessToken(token: string): JwtPayload {
  try {
    return jwt.verify(token, env.jwtSecret) as JwtPayload;
  } catch {
    throw new ApiError(401, 'Invalid or expired authentication token');
  }
}

export async function registerUser(
  input: {
    email: string;
    username: string;
    password: string;
    fullName: string;
    role: UserRole;
    organization?: string;
    jobTitle?: string;
  },
  meta: RequestMeta
): Promise<{ user: PublicUser; token: string }> {
  const existingEmail = await findByEmailOrUsername(input.email);
  if (existingEmail) {
    throw new ApiError(409, 'An account with this email already exists');
  }
  const existingUsername = await findByEmailOrUsername(input.username);
  if (existingUsername) {
    throw new ApiError(409, 'This username is already taken');
  }

  const passwordHash = await hashPassword(input.password);
  const user = await createUser({
    email: input.email,
    username: input.username,
    passwordHash,
    fullName: input.fullName,
    role: input.role,
    organization: input.organization,
    jobTitle: input.jobTitle,
  });

  const token = signAccessToken(user);

  await createAuditLog({
    userId: user.id,
    action: 'auth.register',
    entityType: 'user',
    entityId: user.id,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
    status: 'success',
    metadata: { role: user.role },
  });

  return { user, token };
}

export async function loginUser(
  input: { identifier: string; password: string },
  meta: RequestMeta
): Promise<{ user: PublicUser; token: string }> {
  const userRecord = await findByEmailOrUsername(input.identifier);
  if (!userRecord) {
    await createAuditLog({
      action: 'auth.login_failed',
      entityType: 'user',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      status: 'failure',
      metadata: { reason: 'user_not_found' },
    });
    throw new ApiError(401, 'Invalid credentials');
  }

  if (!userRecord.is_active) {
    await createAuditLog({
      userId: userRecord.id,
      action: 'auth.login_failed',
      entityType: 'user',
      entityId: userRecord.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      status: 'failure',
      metadata: { reason: 'account_disabled' },
    });
    throw new ApiError(403, 'Account is disabled. Contact an administrator.');
  }

  const valid = await verifyPassword(input.password, userRecord.password_hash);
  if (!valid) {
    await createAuditLog({
      userId: userRecord.id,
      action: 'auth.login_failed',
      entityType: 'user',
      entityId: userRecord.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      status: 'failure',
      metadata: { reason: 'invalid_password' },
    });
    throw new ApiError(401, 'Invalid credentials');
  }

  await updateLastLogin(userRecord.id);
  const publicUser = await findById(userRecord.id);
  if (!publicUser) {
    throw new ApiError(500, 'Failed to load user profile');
  }

  const token = signAccessToken(publicUser);

  await createAuditLog({
    userId: publicUser.id,
    action: 'auth.login',
    entityType: 'user',
    entityId: publicUser.id,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
    status: 'success',
  });

  return { user: publicUser, token };
}

export async function logoutUser(userId: string, meta: RequestMeta): Promise<void> {
  await createAuditLog({
    userId,
    action: 'auth.logout',
    entityType: 'user',
    entityId: userId,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
    status: 'success',
  });
}

export async function changeUserPassword(
  userId: string,
  currentPassword: string,
  newPassword: string,
  meta: RequestMeta
): Promise<void> {
  const userRecord = await findWithHashById(userId);
  if (!userRecord) {
    throw new ApiError(404, 'User not found');
  }

  const valid = await verifyPassword(currentPassword, userRecord.password_hash);
  if (!valid) {
    await createAuditLog({
      userId,
      action: 'user.password_change_failed',
      entityType: 'user',
      entityId: userId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      status: 'failure',
    });
    throw new ApiError(401, 'Current password is incorrect');
  }

  const newHash = await hashPassword(newPassword);
  await updatePasswordHash(userId, newHash);

  await createAuditLog({
    userId,
    action: 'user.password_changed',
    entityType: 'user',
    entityId: userId,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
    status: 'success',
  });
}
