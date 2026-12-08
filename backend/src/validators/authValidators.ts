import { z } from 'zod';

export const registerSchema = z.object({
  email: z.string().trim().email('Valid email is required').max(255),
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .max(80)
    .regex(/^[a-zA-Z0-9_.-]+$/, 'Username may only contain letters, numbers, underscores, dots, and hyphens'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128),
  fullName: z.string().trim().min(2, 'Full name is required').max(150),
  role: z.enum(['city_planner', 'analyst', 'viewer']).optional().default('city_planner'),
  organization: z.string().trim().max(150).optional(),
  jobTitle: z.string().trim().max(120).optional(),
});

export const loginSchema = z.object({
  identifier: z.string().trim().min(1, 'Email or username is required'),
  password: z.string().min(1, 'Password is required'),
});

export const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(150).optional(),
  organization: z.string().trim().max(150).nullable().optional(),
  jobTitle: z.string().trim().max(120).nullable().optional(),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters').max(128),
});

export const adminUpdateUserSchema = z.object({
  role: z.enum(['admin', 'city_planner', 'analyst', 'viewer']).optional(),
  isActive: z.boolean().optional(),
});
