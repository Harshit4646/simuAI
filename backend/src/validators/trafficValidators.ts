import { z } from 'zod';

export const createTrafficSimulationSchema = z.object({
  cityId: z.string().uuid(),
  scenarioId: z.string().uuid().optional(),
  trafficProfile: z.enum(['normal', 'peak_hour', 'road_closure', 'increased_demand']).default('normal'),
  durationMinutes: z.number().int().min(1).max(360).default(30),
  trafficDemand: z.number().int().min(0).max(100000).default(240),
  demandMultiplier: z.number().min(0.1).max(10).default(1),
  closedRoadIds: z.array(z.string().uuid()).default([]),
});
