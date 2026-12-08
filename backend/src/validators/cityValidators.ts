import { z } from 'zod';

export const createCitySchema = z.object({
  name: z.string().trim().min(2).max(150),
  description: z.string().trim().max(1000).optional(),
  cityType: z.enum(['virtual', 'real_osm']).default('virtual'),
  country: z.string().trim().max(100).optional(),
  region: z.string().trim().max(100).optional(),
  centerLat: z.number().min(-90).max(90),
  centerLng: z.number().min(-180).max(180),
  estimatedPopulation: z.number().int().min(0).default(0),
  areaSqKm: z.number().min(0).default(0),
});

export const updateCitySchema = z.object({
  name: z.string().trim().min(2).max(150).optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  country: z.string().trim().max(100).nullable().optional(),
  region: z.string().trim().max(100).nullable().optional(),
});

export const generateVirtualCitySchema = z.object({
  name: z.string().trim().min(2).max(150),
  description: z.string().trim().max(1000).optional(),
  centerLat: z.number().min(-90).max(90).default(28.6139),
  centerLng: z.number().min(-180).max(180).default(77.209),
  widthKm: z.number().gt(0.5).max(20).default(4),
  heightKm: z.number().gt(0.5).max(20).default(4),
  roadDensity: z.number().int().min(3).max(12).default(5),
  numZones: z.number().int().min(2).max(12).default(4),
  numBuildings: z.number().int().min(5).max(300).default(40),
  seed: z.number().int().optional(),
  facilities: z.record(z.string(), z.number().int().min(0).max(20)).optional(),
});

export const importOsmCitySchema = z.object({
  name: z.string().trim().min(2).max(150),
  description: z.string().trim().max(1000).optional(),
  north: z.number().min(-90).max(90),
  south: z.number().min(-90).max(90),
  east: z.number().min(-180).max(180),
  west: z.number().min(-180).max(180),
});

export const addCityFeatureSchema = z.discriminatedUnion('featureType', [
  z.object({
    featureType: z.literal('facility'),
    name: z.string().trim().min(2).max(150),
    facilityType: z.enum(['hospital', 'school', 'fire_station', 'police_station', 'park', 'parking', 'transit_stop']),
    capacity: z.number().int().min(0).default(200),
    serviceRadiusMeters: z.number().positive().default(2000),
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
  }),
  z.object({
    featureType: z.literal('building'),
    name: z.string().trim().min(2).max(150),
    category: z.enum(['residential', 'commercial', 'industrial', 'public', 'mixed']),
    floors: z.number().int().min(1).max(200).default(3),
    estimatedOccupants: z.number().int().min(0).default(30),
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
  }),
]);
