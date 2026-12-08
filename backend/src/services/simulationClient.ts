import axios, { AxiosInstance } from 'axios';
import { env } from '../config/env';

export const simulationHttpClient: AxiosInstance = axios.create({
  baseURL: env.simulationServiceUrl,
  timeout: env.simulationTimeoutMs,
  headers: {
    'Content-Type': 'application/json',
  },
});

export async function checkSimulationServiceHealth(): Promise<{
  reachable: boolean;
  status: string;
  engines?: Record<string, boolean>;
  error?: string;
}> {
  try {
    const response = await simulationHttpClient.get('/health', { timeout: 5000 });
    return {
      reachable: true,
      status: response.data?.status || 'ok',
      engines: response.data?.engines,
    };
  } catch (err) {
    return {
      reachable: false,
      status: 'unreachable',
      error: err instanceof Error ? err.message : 'Failed to reach simulation service',
    };
  }
}
