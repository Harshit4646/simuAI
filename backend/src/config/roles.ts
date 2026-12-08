export type UserRole = 'admin' | 'city_planner' | 'analyst' | 'viewer';

export type Permission =
  | 'users:manage'
  | 'audit:read'
  | 'cities:read'
  | 'cities:write'
  | 'scenarios:write'
  | 'simulations:run'
  | 'reports:export';

export const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  admin: [
    'users:manage',
    'audit:read',
    'cities:read',
    'cities:write',
    'scenarios:write',
    'simulations:run',
    'reports:export',
  ],
  city_planner: [
    'cities:read',
    'cities:write',
    'scenarios:write',
    'simulations:run',
    'reports:export',
  ],
  analyst: [
    'cities:read',
    'scenarios:write',
    'simulations:run',
    'reports:export',
  ],
  viewer: ['cities:read'],
};

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Admin',
  city_planner: 'City Planner',
  analyst: 'Analyst',
  viewer: 'Viewer',
};

export function hasPermission(role: UserRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}
