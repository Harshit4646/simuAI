export interface HealthResponse {
  success: boolean;
  status: 'ok' | 'degraded';
  service: string;
  timestamp: string;
  dependencies: {
    database: {
      connected: boolean;
      postgisInstalled: boolean;
      postgisVersion: string | null;
      error?: string;
    };
    simulationService: {
      reachable: boolean;
      status: string;
      engines?: Record<string, boolean>;
      error?: string;
    };
  };
}

export interface NavItem {
  id: string;
  label: string;
  path: string;
  phase: number;
}
