export type UserRole = 'admin' | 'city_planner' | 'analyst' | 'viewer';

export interface UserProfile {
  id: string;
  email: string;
  username: string;
  full_name: string;
  role: UserRole;
  organization: string | null;
  job_title: string | null;
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AuthPayload {
  user: UserProfile;
  permissions: string[];
  token: string;
}

export interface DashboardOverview {
  counts: {
    cities: number;
    buildings: number;
    roads: number;
    facilities: number;
    scenarios: number;
    simulationRuns: number;
  };
  recentSimulations: Array<{
    id: string;
    city_id: string;
    city_name: string | null;
    simulation_type: string;
    status: string;
    created_at: string;
    duration_ms: number | null;
  }>;
  aiAgents: Array<{
    id: string;
    agent_key: string;
    name: string;
    specialty: string;
    is_enabled: boolean;
  }>;
}

export interface AuditLogEntry {
  id: string;
  user_id: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  ip_address: string | null;
  status: 'success' | 'failure';
  metadata: Record<string, unknown>;
  created_at: string;
}
