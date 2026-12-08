import { beforeEach, describe, expect, it, vi } from 'vitest';

const { queryMock } = vi.hoisted(() => ({ queryMock: vi.fn() }));

vi.mock('../src/config/database', () => ({
  pool: {},
  query: queryMock,
}));

import { getCityInfrastructureStatistics } from '../src/repositories/cityRepository';

describe('city infrastructure statistics repository', () => {
  beforeEach(() => {
    queryMock.mockReset();
  });

  it('counts buildings, roads, and facilities by city_id', async () => {
    queryMock.mockResolvedValue({ rows: [{ buildings: 12, roads: 30, facilities: 4 }] });

    await expect(getCityInfrastructureStatistics('city-1')).resolves.toEqual({
      buildings: 12,
      roads: 30,
      facilities: 4,
    });

    const [sql, values] = queryMock.mock.calls[0];
    expect(sql).toContain('FROM buildings WHERE city_id = $1');
    expect(sql).toContain('FROM roads WHERE city_id = $1');
    expect(sql).toContain('FROM facilities WHERE city_id = $1');
    expect(values).toEqual(['city-1']);
  });

  it('returns zero counts when the city has no infrastructure', async () => {
    queryMock.mockResolvedValue({ rows: [{ buildings: 0, roads: 0, facilities: 0 }] });

    await expect(getCityInfrastructureStatistics('empty-city')).resolves.toEqual({
      buildings: 0,
      roads: 0,
      facilities: 0,
    });
  });
});
