import { Request, Response } from 'express';
import { checkDatabaseHealth } from '../config/database';
import { checkSimulationServiceHealth } from '../services/simulationClient';

export async function getHealth(_req: Request, res: Response): Promise<void> {
  const [database, simulationService] = await Promise.all([
    checkDatabaseHealth(),
    checkSimulationServiceHealth(),
  ]);

  const allHealthy = database.connected && simulationService.reachable;

  res.status(200).json({
    success: true,
    status: allHealthy ? 'ok' : 'degraded',
    service: 'simucity-backend',
    timestamp: new Date().toISOString(),
    dependencies: {
      database,
      simulationService,
    },
  });
}
