import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const transforms = readFileSync(new URL('../../database/migrations/008_local_3d_transforms.sql', import.meta.url), 'utf8');
const cityBuilder = readFileSync(new URL('../../database/migrations/009_city_builder_models_and_roads.sql', import.meta.url), 'utf8');
const runner = readFileSync(new URL('../../scripts/migrate.mjs', import.meta.url), 'utf8');

describe('local city editor database migrations', () => {
  it('registers migrations by discovering sorted SQL files and defines guarded transform columns', () => {
    expect(runner).toContain("filter((f) => f.endsWith('.sql')).sort()");
    for (const table of ['intersections', 'facilities', 'utility_assets']) {
      expect(transforms).toContain(`ALTER TABLE ${table}`);
    }
    for (const column of ['rotation_degrees', 'scale_x', 'scale_y', 'scale_z']) {
      expect(transforms).toContain(`ADD COLUMN IF NOT EXISTS ${column} DOUBLE PRECISION NOT NULL DEFAULT`);
      expect(transforms).toContain(`CHECK (${column} BETWEEN`);
    }
    expect(transforms).not.toContain('ALTER TABLE buildings');
    expect(transforms).not.toContain('ALTER TABLE roads');
  });

  it('adds persisted road construction properties and supported procedural facility types', () => {
    expect(cityBuilder).toContain('road_width_meters DOUBLE PRECISION NOT NULL DEFAULT 6.4');
    expect(cityBuilder).toContain('sidewalks BOOLEAN NOT NULL DEFAULT TRUE');
    expect(cityBuilder).toContain('has_median BOOLEAN NOT NULL DEFAULT FALSE');
    expect(cityBuilder).toContain("'pedestrian'");
    expect(cityBuilder).toContain("'college'");
    expect(cityBuilder).toContain("'bus_station'");
    expect(cityBuilder).toContain("'power_station'");
  });
});
