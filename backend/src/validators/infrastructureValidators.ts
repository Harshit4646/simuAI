import { z } from 'zod';

const lat = z.number().min(-90).max(90);
const lng = z.number().min(-180).max(180);
const position = z.tuple([lng, lat]);
const linearRing = z.array(position).min(4).superRefine((coordinates, context) => {
  const first = coordinates[0];
  const last = coordinates[coordinates.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: 'Polygon rings must be closed.' });
  }
});
const polygonGeometrySchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('Polygon'), coordinates: z.array(linearRing).min(1) }),
  z.object({ type: z.literal('MultiPolygon'), coordinates: z.array(z.array(linearRing).min(1)).min(1) }),
]);
const validateCoordinatePair = (
  value: { lat?: number; lng?: number },
  context: z.RefinementCtx
) => {
  if ((value.lat === undefined) !== (value.lng === undefined)) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Latitude and longitude must be provided together.',
    });
  }
};

export const createRoadSchema = z.object({
  cityId: z.string().uuid(),
  name: z.string().trim().min(2).max(150),
  roadClass: z.enum(['highway', 'arterial', 'secondary', 'residential', 'service']).default('secondary'),
  lanes: z.number().int().min(1).max(12).default(2),
  speedLimit: z.number().positive().max(160).default(50),
  capacity: z.number().int().positive().default(1200),
  length: z.number().positive().default(100),
  oneWay: z.boolean().default(false),
  status: z.enum(['open', 'closed', 'restricted']).default('open'),
  coordinates: z.array(position).min(2),
});

export const updateRoadSchema = z.object({
  name: z.string().trim().min(2).max(150).optional(),
  roadClass: z.enum(['highway', 'arterial', 'secondary', 'residential', 'service']).optional(),
  lanes: z.number().int().min(1).max(12).optional(),
  speedLimit: z.number().positive().max(160).optional(),
  capacity: z.number().int().positive().optional(),
  length: z.number().positive().optional(),
  status: z.enum(['open', 'closed', 'restricted']).optional(),
  coordinates: z.array(position).min(2).optional(),
});

export const createIntersectionSchema = z.object({
  cityId: z.string().uuid(),
  name: z.string().trim().max(120).optional(),
  externalNodeId: z.string().trim().max(100).optional(),
  intersectionType: z.enum(['standard', 'roundabout', 'signalized', 'highway_junction']).default('standard'),
  hasSignal: z.boolean().default(false),
  lat,
  lng,
});

export const updateIntersectionSchema = z.object({
  name: z.string().trim().max(120).nullable().optional(),
  externalNodeId: z.string().trim().max(100).nullable().optional(),
  intersectionType: z.enum(['standard', 'roundabout', 'signalized', 'highway_junction']).optional(),
  hasSignal: z.boolean().optional(),
  lat: lat.optional(),
  lng: lng.optional(),
}).superRefine(validateCoordinatePair);

export const createBuildingSchema = z.object({
  cityId: z.string().uuid(),
  zoneId: z.string().uuid().nullable().optional(),
  name: z.string().trim().max(150).optional(),
  category: z.enum(['residential', 'commercial', 'industrial', 'public', 'mixed']).default('residential'),
  floors: z.number().int().min(1).max(200).nullable().optional(),
  heightMeters: z.number().positive().max(1000).optional(),
  heightIsEstimated: z.boolean().default(true),
  footprintIsEstimated: z.boolean().default(true),
  estimatedOccupants: z.number().int().min(0).default(20),
  energyProfile: z.enum(['low', 'standard', 'high', 'industrial']).default('standard'),
  lat,
  lng,
  footprint: polygonGeometrySchema.optional(),
});

export const updateBuildingSchema = z.object({
  zoneId: z.string().uuid().nullable().optional(),
  name: z.string().trim().max(150).nullable().optional(),
  category: z.enum(['residential', 'commercial', 'industrial', 'public', 'mixed']).optional(),
  floors: z.number().int().min(1).max(200).optional(),
  heightMeters: z.number().positive().max(1000).optional(),
  heightIsEstimated: z.boolean().optional(),
  footprintIsEstimated: z.boolean().optional(),
  estimatedOccupants: z.number().int().min(0).optional(),
  energyProfile: z.enum(['low', 'standard', 'high', 'industrial']).optional(),
  lat: lat.optional(),
  lng: lng.optional(),
  footprint: polygonGeometrySchema.nullable().optional(),
}).superRefine(validateCoordinatePair);

export const createFacilitySchema = z.object({
  cityId: z.string().uuid(),
  name: z.string().trim().min(2).max(150),
  facilityType: z.enum(['hospital', 'school', 'fire_station', 'police_station', 'park', 'parking', 'transit_stop']),
  capacity: z.number().int().min(0).default(100),
  radius: z.number().positive().default(2000),
  status: z.enum(['active', 'planned', 'inactive']).default('active'),
  lat,
  lng,
}).superRefine(validateCoordinatePair);

export const updateFacilitySchema = z.object({
  name: z.string().trim().min(2).max(150).optional(),
  facilityType: z.enum(['hospital', 'school', 'fire_station', 'police_station', 'park', 'parking', 'transit_stop']).optional(),
  capacity: z.number().int().min(0).optional(),
  radius: z.number().positive().optional(),
  status: z.enum(['active', 'planned', 'inactive']).optional(),
  lat: lat.optional(),
  lng: lng.optional(),
}).superRefine(validateCoordinatePair);

export const createUtilitySchema = z.object({
  cityId: z.string().uuid(),
  name: z.string().trim().min(2).max(150),
  assetType: z.enum(['electricity_substation', 'water_treatment', 'water_reservoir', 'solar_plant', 'pump_station']),
  capacityValue: z.number().positive(),
  capacityUnit: z.enum(['MW', 'kW', 'MLD', 'm3_per_day']),
  status: z.enum(['active', 'maintenance', 'overloaded', 'planned']).default('active'),
  lat,
  lng,
}).superRefine(validateCoordinatePair);

export const updateUtilitySchema = z.object({
  name: z.string().trim().min(2).max(150).optional(),
  assetType: z.enum(['electricity_substation', 'water_treatment', 'water_reservoir', 'solar_plant', 'pump_station']).optional(),
  capacityValue: z.number().positive().optional(),
  capacityUnit: z.enum(['MW', 'kW', 'MLD', 'm3_per_day']).optional(),
  status: z.enum(['active', 'maintenance', 'overloaded', 'planned']).optional(),
  lat: lat.optional(),
  lng: lng.optional(),
}).superRefine(validateCoordinatePair);

export const createTrafficSignalSchema = z.object({
  cityId: z.string().uuid(),
  intersectionId: z.string().uuid(),
  cycleSeconds: z.number().int().min(20).max(300).default(90),
  greenNsSeconds: z.number().int().min(5).default(40),
  greenEwSeconds: z.number().int().min(5).default(40),
  yellowSeconds: z.number().int().min(2).max(10).default(5),
  isAdaptive: z.boolean().default(false),
  status: z.enum(['active', 'flashing', 'offline']).default('active'),
});

export const updateTrafficSignalSchema = z.object({
  cycleSeconds: z.number().int().min(20).max(300).optional(),
  greenNsSeconds: z.number().int().min(5).optional(),
  greenEwSeconds: z.number().int().min(5).optional(),
  yellowSeconds: z.number().int().min(2).max(10).optional(),
  isAdaptive: z.boolean().optional(),
  status: z.enum(['active', 'flashing', 'offline']).optional(),
});
