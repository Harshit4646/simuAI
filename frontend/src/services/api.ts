import axios from 'axios';
import type { AuthPayload, AuditLogEntry, DashboardOverview, UserProfile, UserRole } from '../types/auth';
import type { HealthResponse } from '../types/system';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api';
export const TOKEN_STORAGE_KEY = 'simucity_token';

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_STORAGE_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export async function fetchSystemHealth(): Promise<HealthResponse> {
  const { data } = await apiClient.get<HealthResponse>('/health');
  return data;
}

export async function registerApi(payload: {
  email: string;
  username: string;
  password: string;
  fullName: string;
  role?: 'city_planner' | 'analyst' | 'viewer';
  organization?: string;
  jobTitle?: string;
}): Promise<AuthPayload> {
  const { data } = await apiClient.post<{ success: boolean; data: AuthPayload }>('/auth/register', payload);
  return data.data;
}

export async function loginApi(payload: { identifier: string; password: string }): Promise<AuthPayload> {
  const { data } = await apiClient.post<{ success: boolean; data: AuthPayload }>('/auth/login', payload);
  return data.data;
}

export async function logoutApi(): Promise<void> {
  await apiClient.post('/auth/logout');
}

export async function fetchMeApi(): Promise<{ user: UserProfile; permissions: string[] }> {
  const { data } = await apiClient.get<{
    success: boolean;
    data: { user: UserProfile; permissions: string[] };
  }>('/auth/me');
  return data.data;
}

export async function updateProfileApi(payload: {
  fullName?: string;
  organization?: string | null;
  jobTitle?: string | null;
}): Promise<{ user: UserProfile; permissions: string[] }> {
  const { data } = await apiClient.patch<{
    success: boolean;
    data: { user: UserProfile; permissions: string[] };
  }>('/users/profile', payload);
  return data.data;
}

export async function changePasswordApi(payload: {
  currentPassword: string;
  newPassword: string;
}): Promise<void> {
  await apiClient.post('/users/change-password', payload);
}

export async function fetchDashboardOverviewApi(): Promise<DashboardOverview> {
  const { data } = await apiClient.get<{ success: boolean; data: DashboardOverview }>('/dashboard/overview');
  return data.data;
}

export async function fetchAllUsersApi(): Promise<UserProfile[]> {
  const { data } = await apiClient.get<{ success: boolean; data: { users: UserProfile[] } }>('/users');
  return data.data.users;
}

export async function adminUpdateUserApi(
  userId: string,
  payload: { role?: UserRole; isActive?: boolean }
): Promise<UserProfile> {
  const { data } = await apiClient.patch<{ success: boolean; data: { user: UserProfile } }>(
    `/users/${userId}/role`,
    payload
  );
  return data.data.user;
}

export async function fetchAuditLogsApi(limit = 50): Promise<AuditLogEntry[]> {
  const { data } = await apiClient.get<{ success: boolean; data: { logs: AuditLogEntry[] } }>(
    `/admin/audit-logs?limit=${limit}`
  );
  return data.data.logs;
}
