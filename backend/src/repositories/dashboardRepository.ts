import { query } from '../config/database';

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

export async function getDashboardOverview(): Promise<DashboardOverview> {
  const [countsRes, simsRes, agentsRes] = await Promise.all([
    query<{
      cities: number;
      buildings: number;
      roads: number;
      facilities: number;
      scenarios: number;
      simulation_runs: number;
    }>(`
      SELECT
        (SELECT COUNT(*)::int FROM cities) AS cities,
        (SELECT COUNT(*)::int FROM buildings) AS buildings,
        (SELECT COUNT(*)::int FROM roads) AS roads,
        (SELECT COUNT(*)::int FROM facilities) AS facilities,
        (SELECT COUNT(*)::int FROM scenarios) AS scenarios,
        (SELECT COUNT(*)::int FROM simulation_runs) AS simulation_runs
    `),
    query<{
      id: string;
      city_id: string;
      city_name: string | null;
      simulation_type: string;
      status: string;
      created_at: string;
      duration_ms: number | null;
    }>(`
      SELECT sr.id, sr.city_id, c.name AS city_name, sr.simulation_type, sr.status, sr.created_at, sr.duration_ms
      FROM simulation_runs sr
      LEFT JOIN cities c ON c.id = sr.city_id
      ORDER BY sr.created_at DESC
      LIMIT 5
    `),
    query<{
      id: string;
      agent_key: string;
      name: string;
      specialty: string;
      is_enabled: boolean;
    }>(`
      SELECT id, agent_key, name, specialty, is_enabled
      FROM ai_agents
      ORDER BY name ASC
    `),
  ]);

  const row = countsRes.rows[0];
  return {
    counts: {
      cities: row?.cities ?? 0,
      buildings: row?.buildings ?? 0,
      roads: row?.roads ?? 0,
      facilities: row?.facilities ?? 0,
      scenarios: row?.scenarios ?? 0,
      simulationRuns: row?.simulation_runs ?? 0,
    },
    recentSimulations: simsRes.rows,
    aiAgents: agentsRes.rows,
  };
}
