import { Router } from 'express';
import type { PoolClient } from 'pg';
import { authenticateJWT, requirePermission } from '../middleware/authMiddleware';
import { pool } from '../config/database';
import { env } from '../config/env';
import { simulationHttpClient } from '../services/simulationClient';
import { validateBody } from '../middleware/validate';
import { ApiError } from '../middleware/errorHandler';
import {
  createRoadSchema, updateRoadSchema,
  createIntersectionSchema, updateIntersectionSchema,
  createBuildingSchema, updateBuildingSchema,
  createFacilitySchema, updateFacilitySchema,
  createUtilitySchema, updateUtilitySchema,
  createTrafficSignalSchema, updateTrafficSignalSchema,
} from '../validators/infrastructureValidators';
import { createTrafficSimulationSchema } from '../validators/trafficValidators';

const router = Router();
const ROAD_ENDPOINT_SNAP_METERS = 15;
router.use((req: any, res, next) => {
  if (/^\/(infrastructure|roads|intersections|buildings|facilities|utilities|traffic-signals|traffic|scenarios|simulations|recommendations)(\/|$)/.test(req.path)) {
    return authenticateJWT(req, res, next);
  }
  next();
});

async function ensureCityOwner(cityId: string, userId: string, role: string) {
  const result = await pool.query(
    `SELECT id, city_type FROM cities WHERE id = $1 AND ($2 = 'admin' OR owner_id = $3 OR owner_id IS NULL)`,
    [cityId, role, userId]
  );
  if (!result.rows[0]) {
    throw new ApiError(404, 'City not found or access denied');
  }
  return result.rows[0] as { id: string; city_type?: string };
}

async function ensureCityWritable(cityId: string, userId: string, role: string) {
  await ensureCityOwner(cityId, userId, role);
}

async function ensureEntityOwner(table: string, id: string, userId: string, role: string) {
  const allowedTables: Record<string, string> = {
    roads: 'roads',
    intersections: 'intersections',
    buildings: 'buildings',
    facilities: 'facilities',
    utility_assets: 'utility_assets',
    traffic_signals: 'traffic_signals',
  };
  const tableName = allowedTables[table];
  if (!tableName) throw new ApiError(500, 'Invalid infrastructure table');
  const result = await pool.query(
    `SELECT e.id, c.city_type FROM ${tableName} e JOIN cities c ON c.id=e.city_id
     WHERE e.id=$1 AND ($2='admin' OR c.owner_id=$3 OR c.owner_id IS NULL)`,
    [id, role, userId]
  );
  if (!result.rows[0]) throw new ApiError(404, 'Infrastructure asset not found or access denied');
}

async function ensureScenarioOwner(scenarioId: string, userId: string, role: string) {
  const result = await pool.query(
    `SELECT s.id FROM scenarios s JOIN cities c ON c.id=s.city_id
     WHERE s.id=$1 AND ($2='admin' OR c.owner_id=$3 OR c.owner_id IS NULL)`,
    [scenarioId, role, userId]
  );
  if (!result.rows[0]) throw new ApiError(404, 'Scenario not found or access denied');
}

async function ensureScenarioInCity(scenarioId: string, cityId: string, userId: string, role: string) {
  await ensureCityOwner(cityId, userId, role);
  const result = await pool.query(
    `SELECT id FROM scenarios WHERE id=$1 AND city_id=$2`,
    [scenarioId, cityId]
  );
  if (!result.rows[0]) throw new ApiError(404, 'Scenario not found in this city');
}

async function resolveRoadEndpoint(
  client: PoolClient,
  cityId: string,
  position: [number, number]
): Promise<{ id: string; lng: number; lat: number }> {
  const [lng, lat] = position;
  await client.query(
    'SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))',
    [cityId, `${lng.toFixed(5)},${lat.toFixed(5)}`]
  );
  const existing = await client.query<{ id: string; lng: number; lat: number }>(
    `SELECT id, ST_X(geom) AS lng, ST_Y(geom) AS lat
     FROM intersections
     WHERE city_id=$1 AND ST_DWithin(
       geom::geography,
       ST_SetSRID(ST_MakePoint($2,$3),4326)::geography,
       $4
     )
     ORDER BY ST_Distance(geom::geography, ST_SetSRID(ST_MakePoint($2,$3),4326)::geography)
     LIMIT 1`,
    [cityId, lng, lat, ROAD_ENDPOINT_SNAP_METERS]
  );
  if (existing.rows[0]) return existing.rows[0];
  const created = await client.query<{ id: string; lng: number; lat: number }>(
    `INSERT INTO intersections (city_id, name, geom)
     VALUES ($1, 'Road endpoint', ST_SetSRID(ST_MakePoint($2,$3),4326))
     RETURNING id, ST_X(geom) AS lng, ST_Y(geom) AS lat`,
    [cityId, lng, lat]
  );
  return created.rows[0];
}

async function connectRoadGeometry(
  client: PoolClient,
  cityId: string,
  coordinates: [number, number][]
): Promise<{ coordinates: [number, number][]; fromId: string; toId: string; lengthMeters: number }> {
  const normalized = coordinates.map(([lng, lat]) => [lng, lat] as [number, number]);
  const [start, end] = await Promise.all([
    resolveRoadEndpoint(client, cityId, normalized[0]),
    resolveRoadEndpoint(client, cityId, normalized[normalized.length - 1]),
  ]);
  normalized[0] = [start.lng, start.lat];
  normalized[normalized.length - 1] = [end.lng, end.lat];
  const geometry = JSON.stringify({ type: 'LineString', coordinates: normalized });
  const length = await client.query<{ length_meters: number }>(
    'SELECT ST_Length(ST_SetSRID(ST_GeomFromGeoJSON($1),4326)::geography) AS length_meters',
    [geometry]
  );
  return {
    coordinates: normalized,
    fromId: start.id,
    toId: end.id,
    lengthMeters: Number(length.rows[0].length_meters),
  };
}

router.get('/infrastructure/:cityId', requirePermission('cities:read'), async (req: any, res, next) => {
  try {
    await ensureCityOwner(req.params.cityId, req.user.id, req.user.role);
    const [roads, intersections, buildings, facilities, utilities, signals] = await Promise.all([
      pool.query(`SELECT id, from_intersection_id, to_intersection_id, name, road_class, lanes, speed_limit_kmh,
                         capacity_vph, length_meters, is_one_way, road_width_meters, sidewalks, has_median, surface_type, status,
                         ST_AsGeoJSON(geom)::json AS geom FROM roads WHERE city_id=$1`, [req.params.cityId]),
      pool.query(`SELECT id, external_node_id, name, intersection_type, has_signal,
                         rotation_degrees, scale_x, scale_y, scale_z,
                         ST_Y(geom) AS lat, ST_X(geom) AS lng FROM intersections WHERE city_id=$1`, [req.params.cityId]),
      pool.query(`SELECT id, zone_id, name, category, floors, height_meters, height_is_estimated,
                         footprint_is_estimated, estimated_occupants, energy_profile,
                         ST_Y(centroid) AS lat, ST_X(centroid) AS lng,
                         ST_AsGeoJSON(footprint)::json AS footprint
                  FROM buildings WHERE city_id=$1`, [req.params.cityId]),
      pool.query(`SELECT id, zone_id, name, facility_type, capacity, service_radius_meters, status,
                         rotation_degrees, scale_x, scale_y, scale_z,
                         nearest_intersection_id, ST_Y(geom) AS lat, ST_X(geom) AS lng
                  FROM facilities WHERE city_id=$1`, [req.params.cityId]),
      pool.query(`SELECT id, zone_id, name, asset_type, capacity_value, capacity_unit, status,
                         rotation_degrees, scale_x, scale_y, scale_z,
                         ST_Y(geom) AS lat, ST_X(geom) AS lng FROM utility_assets WHERE city_id=$1`, [req.params.cityId]),
      pool.query(`SELECT id, intersection_id, cycle_seconds, green_ns_seconds, green_ew_seconds, yellow_seconds, is_adaptive, status
                  FROM traffic_signals WHERE city_id=$1`, [req.params.cityId]),
    ]);
    res.json({ success: true, data: { roads: roads.rows, intersections: intersections.rows,
      buildings: buildings.rows, facilities: facilities.rows, utilities: utilities.rows, signals: signals.rows } });
  } catch (err) { next(err); }
});

router.post('/roads', requirePermission('cities:write'), validateBody(createRoadSchema), async (req: any, res, next) => {
  let client: PoolClient | undefined;
  try {
    await ensureCityWritable(req.body.cityId, req.user.id, req.user.role);
    const b = req.body;
    client = await pool.connect();
    await client.query('BEGIN');
    const connected = await connectRoadGeometry(client, b.cityId, b.coordinates);
    const result = await client.query(
      `INSERT INTO roads (city_id, from_intersection_id, to_intersection_id, name, road_class, lanes,
        speed_limit_kmh, capacity_vph, length_meters, is_one_way, road_width_meters, sidewalks, has_median,
        surface_type, status, geom)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,
        ST_SetSRID(ST_GeomFromGeoJSON($16),4326))
       RETURNING *`,
      [b.cityId, connected.fromId, connected.toId, b.name, b.roadClass, b.lanes, b.speedLimit, b.capacity,
       connected.lengthMeters, b.oneWay, b.roadWidthMeters, b.sidewalks, b.hasMedian, b.surfaceType, b.status,
       JSON.stringify({ type: 'LineString', coordinates: connected.coordinates })]
    );
    await client.query('COMMIT');
    res.status(201).json({ success:true, data:{road:result.rows[0]} });
  } catch (err) {
    await client?.query('ROLLBACK').catch(() => {});
    next(err);
  } finally {
    client?.release();
  }
});

router.patch('/roads/:id', requirePermission('cities:write'), validateBody(updateRoadSchema), async (req: any, res, next) => {
  let client: PoolClient | undefined;
  try {
    const b=req.body;
    await ensureEntityOwner('roads', req.params.id, req.user.id, req.user.role);
    client = await pool.connect();
    await client.query('BEGIN');
    const road = await client.query<{ city_id: string }>('SELECT city_id FROM roads WHERE id=$1 FOR UPDATE', [req.params.id]);
    if (!road.rows[0]) throw new ApiError(404, 'Road not found');
    const connected = b.coordinates
      ? await connectRoadGeometry(client, road.rows[0].city_id, b.coordinates)
      : null;
    const result=await client.query(
      `UPDATE roads SET name=COALESCE($2,name), road_class=COALESCE($3,road_class), lanes=COALESCE($4,lanes),
       speed_limit_kmh=COALESCE($5,speed_limit_kmh), capacity_vph=COALESCE($6,capacity_vph),
       is_one_way=COALESCE($8,is_one_way),
       road_width_meters=COALESCE($9,road_width_meters), sidewalks=COALESCE($10,sidewalks),
       has_median=COALESCE($11,has_median), surface_type=COALESCE($12,surface_type),
       status=COALESCE($13,status),
       from_intersection_id=CASE WHEN $14::boolean THEN $15 ELSE from_intersection_id END,
       to_intersection_id=CASE WHEN $14::boolean THEN $16 ELSE to_intersection_id END,
       length_meters=CASE WHEN $14::boolean THEN $17 ELSE COALESCE($7,length_meters) END,
       geom=CASE WHEN $14::boolean THEN ST_SetSRID(ST_GeomFromGeoJSON($18),4326) ELSE geom END
       WHERE id=$1 RETURNING *`,
      [req.params.id,b.name,b.roadClass,b.lanes,b.speedLimit,b.capacity,b.length,b.oneWay,b.roadWidthMeters,
       b.sidewalks,b.hasMedian,b.surfaceType,b.status,Boolean(connected),connected?.fromId,connected?.toId,
       connected?.lengthMeters,connected ? JSON.stringify({type:'LineString',coordinates:connected.coordinates}) : null]
    );
    if(!result.rows[0]) throw new ApiError(404, 'Road not found');
    await client.query('COMMIT');
    res.json({success:true,data:{road:result.rows[0]}});
  } catch(err){
    await client?.query('ROLLBACK').catch(() => {});
    next(err);
  } finally {
    client?.release();
  }
});

router.delete('/roads/:id', requirePermission('cities:write'), async(req:any,res,next)=>{
 try{await ensureEntityOwner('roads', req.params.id, req.user.id, req.user.role);const result=await pool.query('DELETE FROM roads WHERE id=$1',[req.params.id]);if(!result.rowCount)throw new ApiError(404,'Road not found');res.json({success:true,message:'Road deleted'});}catch(err){next(err);}
});

router.post('/intersections', requirePermission('cities:write'), validateBody(createIntersectionSchema), async(req:any,res,next)=>{
 try{await ensureCityWritable(req.body.cityId,req.user.id,req.user.role);const b=req.body;
 const r=await pool.query(`INSERT INTO intersections(city_id,external_node_id,name,intersection_type,has_signal,geom)
  VALUES($1,$2,$3,$4,$5,ST_SetSRID(ST_MakePoint($6,$7),4326)) RETURNING *`,
  [b.cityId,b.externalNodeId||null,b.name||null,b.intersectionType,b.hasSignal,b.lng,b.lat]);
 res.status(201).json({success:true,data:{intersection:r.rows[0]}});}catch(err){next(err);}
});

router.patch('/intersections/:id', requirePermission('cities:write'), validateBody(updateIntersectionSchema), async(req:any,res,next)=>{
 try{await ensureEntityOwner('intersections',req.params.id,req.user.id,req.user.role);const b=req.body;
 const r=await pool.query(`UPDATE intersections SET name=COALESCE($2,name),external_node_id=COALESCE($3,external_node_id),
  intersection_type=COALESCE($4,intersection_type),has_signal=COALESCE($5,has_signal),
  geom=CASE WHEN $6::boolean THEN ST_SetSRID(ST_MakePoint($7,$8),4326) ELSE geom END,
  rotation_degrees=COALESCE($9,rotation_degrees),scale_x=COALESCE($10,scale_x),
  scale_y=COALESCE($11,scale_y),scale_z=COALESCE($12,scale_z)
  WHERE id=$1 RETURNING *`,
  [req.params.id,b.name,b.externalNodeId,b.intersectionType,b.hasSignal,b.lat!==undefined||b.lng!==undefined,b.lng,b.lat,
   b.rotationDegrees,b.scaleX,b.scaleY,b.scaleZ]);
 if(!r.rows[0])throw new ApiError(404,'Intersection not found');res.json({success:true,data:{intersection:r.rows[0]}});}catch(err){next(err);}
});

router.delete('/intersections/:id', requirePermission('cities:write'), async(req:any,res,next)=>{
 try{await ensureEntityOwner('intersections',req.params.id,req.user.id,req.user.role);const r=await pool.query('DELETE FROM intersections WHERE id=$1',[req.params.id]);if(!r.rowCount)throw new ApiError(404,'Intersection not found');res.json({success:true,message:'Intersection deleted'});}catch(err){next(err);}
});

router.post('/buildings', requirePermission('cities:write'), validateBody(createBuildingSchema), async(req:any,res,next)=>{
 try{await ensureCityWritable(req.body.cityId,req.user.id,req.user.role);const b=req.body;
 const height=b.heightMeters ?? (b.floors ? Number((b.floors*env.buildingFloorHeightMeters).toFixed(1)) : null);
 const heightIsEstimated=b.heightMeters === undefined ? true : b.heightIsEstimated;
 const r=await pool.query(`INSERT INTO buildings(city_id,zone_id,name,category,floors,height_meters,height_is_estimated,footprint_is_estimated,estimated_occupants,energy_profile,footprint,centroid)
  VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,
   CASE WHEN $11::boolean THEN ST_SetSRID(ST_GeomFromGeoJSON($12),4326) ELSE NULL END,
   ST_SetSRID(ST_MakePoint($13,$14),4326)) RETURNING *`,
  [b.cityId,b.zoneId||null,b.name||null,b.category,b.floors??null,height,heightIsEstimated,b.footprintIsEstimated,
   b.estimatedOccupants,b.energyProfile,b.footprint !== undefined, b.footprint ? JSON.stringify(b.footprint) : null,b.lng,b.lat]);
 res.status(201).json({success:true,data:{building:r.rows[0]}});}catch(err){next(err);}
});

router.patch('/buildings/:id', requirePermission('cities:write'), validateBody(updateBuildingSchema), async(req:any,res,next)=>{
 try{await ensureEntityOwner('buildings',req.params.id,req.user.id,req.user.role);const b=req.body;
 const r=await pool.query(`UPDATE buildings SET zone_id=CASE WHEN $2::boolean THEN $3 ELSE zone_id END,
  name=CASE WHEN $4::boolean THEN $5 ELSE name END,category=COALESCE($6,category),floors=COALESCE($7,floors),
  height_meters=CASE WHEN $8::boolean THEN $9
    WHEN $10::boolean AND COALESCE(height_is_estimated,TRUE) THEN ROUND($11::numeric*$21::numeric,1)::double precision
    ELSE height_meters END,
  height_is_estimated=CASE WHEN $8::boolean THEN COALESCE($12,height_is_estimated)
    WHEN $10::boolean AND COALESCE(height_is_estimated,TRUE) THEN TRUE ELSE height_is_estimated END,
  estimated_occupants=COALESCE($13,estimated_occupants),energy_profile=COALESCE($14,energy_profile),
  centroid=CASE WHEN $15::boolean THEN ST_SetSRID(ST_MakePoint($16,$17),4326) ELSE centroid END,
  footprint=CASE WHEN $18::boolean THEN ST_SetSRID(ST_GeomFromGeoJSON($19),4326) ELSE footprint END,
  footprint_is_estimated=CASE WHEN $18::boolean THEN COALESCE($20,TRUE) ELSE footprint_is_estimated END
  WHERE id=$1 RETURNING *`,
  [req.params.id,b.zoneId!==undefined,b.zoneId||null,b.name!==undefined,b.name||null,b.category,b.floors,
   b.heightMeters!==undefined,b.heightMeters,b.floors!==undefined,b.floors,b.heightIsEstimated,
   b.estimatedOccupants,b.energyProfile,b.lat!==undefined,b.lng,b.lat,b.footprint!==undefined,
   b.footprint ? JSON.stringify(b.footprint) : null,b.footprintIsEstimated,env.buildingFloorHeightMeters]);
 if(!r.rows[0])throw new ApiError(404,'Building not found');res.json({success:true,data:{building:r.rows[0]}});}catch(err){next(err);}
});

router.delete('/buildings/:id', requirePermission('cities:write'), async(req:any,res,next)=>{
 try{await ensureEntityOwner('buildings',req.params.id,req.user.id,req.user.role);const r=await pool.query('DELETE FROM buildings WHERE id=$1',[req.params.id]);if(!r.rowCount)throw new ApiError(404,'Building not found');res.json({success:true,message:'Building deleted'});}catch(err){next(err);}
});

router.post('/facilities', requirePermission('cities:write'), validateBody(createFacilitySchema), async (req:any,res,next)=>{
 try{await ensureCityWritable(req.body.cityId,req.user.id,req.user.role);const b=req.body;
  const r=await pool.query(`INSERT INTO facilities(city_id,name,facility_type,capacity,service_radius_meters,status,
   rotation_degrees,scale_x,scale_y,scale_z,geom)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,ST_SetSRID(ST_MakePoint($11,$12),4326)) RETURNING *`,
   [b.cityId,b.name,b.facilityType,b.capacity,b.radius,b.status,b.rotationDegrees,b.scaleX,b.scaleY,b.scaleZ,b.lng,b.lat]);
  res.status(201).json({success:true,data:{facility:r.rows[0]}}); }catch(err){next(err);}
});

router.patch('/facilities/:id', requirePermission('cities:write'), validateBody(updateFacilitySchema), async(req:any,res,next)=>{
 try{await ensureEntityOwner('facilities',req.params.id,req.user.id,req.user.role);const b=req.body;const r=await pool.query(`UPDATE facilities SET name=COALESCE($2,name),facility_type=COALESCE($3,facility_type),
  capacity=COALESCE($4,capacity),service_radius_meters=COALESCE($5,service_radius_meters),status=COALESCE($6,status),
  geom=CASE WHEN $7::boolean THEN ST_SetSRID(ST_MakePoint($8,$9),4326) ELSE geom END,
  rotation_degrees=COALESCE($10,rotation_degrees),scale_x=COALESCE($11,scale_x),
  scale_y=COALESCE($12,scale_y),scale_z=COALESCE($13,scale_z)
  WHERE id=$1 RETURNING *`,
  [req.params.id,b.name,b.facilityType,b.capacity,b.radius,b.status,b.lat!==undefined||b.lng!==undefined,b.lng,b.lat,
   b.rotationDegrees,b.scaleX,b.scaleY,b.scaleZ]);if(!r.rows[0])throw new ApiError(404,'Facility not found');res.json({success:true,data:{facility:r.rows[0]}});}catch(err){next(err);}
});

router.delete('/facilities/:id', requirePermission('cities:write'), async(req:any,res,next)=>{
 try{await ensureEntityOwner('facilities',req.params.id,req.user.id,req.user.role);const r=await pool.query('DELETE FROM facilities WHERE id=$1',[req.params.id]);if(!r.rowCount)throw new ApiError(404,'Facility not found');res.json({success:true,message:'Facility deleted'});}catch(err){next(err);}
});

router.post('/utilities', requirePermission('cities:write'), validateBody(createUtilitySchema), async(req:any,res,next)=>{
 try{await ensureCityWritable(req.body.cityId,req.user.id,req.user.role);const b=req.body;
 const r=await pool.query(`INSERT INTO utility_assets(city_id,name,asset_type,capacity_value,capacity_unit,status,
  rotation_degrees,scale_x,scale_y,scale_z,geom)
  VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,ST_SetSRID(ST_MakePoint($11,$12),4326)) RETURNING *`,
  [b.cityId,b.name,b.assetType,b.capacityValue,b.capacityUnit,b.status,b.rotationDegrees,b.scaleX,b.scaleY,b.scaleZ,b.lng,b.lat]);
 res.status(201).json({success:true,data:{utility:r.rows[0]}});}catch(err){next(err);}
});

router.patch('/utilities/:id', requirePermission('cities:write'), validateBody(updateUtilitySchema), async(req:any,res,next)=>{
 try{await ensureEntityOwner('utility_assets',req.params.id,req.user.id,req.user.role);const b=req.body;
 const r=await pool.query(`UPDATE utility_assets SET name=COALESCE($2,name),asset_type=COALESCE($3,asset_type),
  capacity_value=COALESCE($4,capacity_value),capacity_unit=COALESCE($5,capacity_unit),status=COALESCE($6,status),
  geom=CASE WHEN $7::boolean THEN ST_SetSRID(ST_MakePoint($8,$9),4326) ELSE geom END,
  rotation_degrees=COALESCE($10,rotation_degrees),scale_x=COALESCE($11,scale_x),
  scale_y=COALESCE($12,scale_y),scale_z=COALESCE($13,scale_z)
  WHERE id=$1 RETURNING *`,
  [req.params.id,b.name,b.assetType,b.capacityValue,b.capacityUnit,b.status,b.lat!==undefined||b.lng!==undefined,b.lng,b.lat,
   b.rotationDegrees,b.scaleX,b.scaleY,b.scaleZ]);
 if(!r.rows[0])throw new ApiError(404,'Utility asset not found');res.json({success:true,data:{utility:r.rows[0]}});}catch(err){next(err);}
});

router.delete('/utilities/:id', requirePermission('cities:write'), async(req:any,res,next)=>{
 try{await ensureEntityOwner('utility_assets',req.params.id,req.user.id,req.user.role);const r=await pool.query('DELETE FROM utility_assets WHERE id=$1',[req.params.id]);if(!r.rowCount)throw new ApiError(404,'Utility asset not found');res.json({success:true,message:'Utility asset deleted'});}catch(err){next(err);}
});

router.post('/traffic-signals', requirePermission('cities:write'), validateBody(createTrafficSignalSchema), async(req:any,res,next)=>{
 try{await ensureCityWritable(req.body.cityId,req.user.id,req.user.role);
 const intersection=await pool.query(`SELECT id FROM intersections WHERE id=$1 AND city_id=$2`,[req.body.intersectionId,req.body.cityId]);
 if(!intersection.rows[0])throw new ApiError(404,'Intersection not found in this city');
 const b=req.body;
 const r=await pool.query(`INSERT INTO traffic_signals(city_id,intersection_id,cycle_seconds,green_ns_seconds,green_ew_seconds,yellow_seconds,is_adaptive,status)
  VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
  [b.cityId,b.intersectionId,b.cycleSeconds,b.greenNsSeconds,b.greenEwSeconds,b.yellowSeconds,b.isAdaptive,b.status]);
 res.status(201).json({success:true,data:{signal:r.rows[0]}});}catch(err){next(err);}
});

router.patch('/traffic-signals/:id', requirePermission('cities:write'), validateBody(updateTrafficSignalSchema), async(req:any,res,next)=>{
 try{await ensureEntityOwner('traffic_signals',req.params.id,req.user.id,req.user.role);const b=req.body;
 const r=await pool.query(`UPDATE traffic_signals SET cycle_seconds=COALESCE($2,cycle_seconds),
  green_ns_seconds=COALESCE($3,green_ns_seconds),green_ew_seconds=COALESCE($4,green_ew_seconds),
  yellow_seconds=COALESCE($5,yellow_seconds),is_adaptive=COALESCE($6,is_adaptive),status=COALESCE($7,status)
  WHERE id=$1 RETURNING *`,
  [req.params.id,b.cycleSeconds,b.greenNsSeconds,b.greenEwSeconds,b.yellowSeconds,b.isAdaptive,b.status]);
 if(!r.rows[0])throw new ApiError(404,'Traffic signal not found');res.json({success:true,data:{signal:r.rows[0]}});}catch(err){next(err);}
});

router.delete('/traffic-signals/:id', requirePermission('cities:write'), async(req:any,res,next)=>{
 try{await ensureEntityOwner('traffic_signals',req.params.id,req.user.id,req.user.role);const r=await pool.query('DELETE FROM traffic_signals WHERE id=$1',[req.params.id]);if(!r.rowCount)throw new ApiError(404,'Traffic signal not found');res.json({success:true,message:'Traffic signal deleted'});}catch(err){next(err);}
});

router.get('/scenarios/:cityId', requirePermission('scenarios:write'), async(req:any,res,next)=>{
 try{await ensureCityOwner(req.params.cityId,req.user.id,req.user.role);const r=await pool.query(`SELECT * FROM scenarios WHERE city_id=$1 ORDER BY is_baseline DESC,created_at DESC`,[req.params.cityId]);res.json({success:true,data:{scenarios:r.rows}});}catch(err){next(err);}
});

router.post('/scenarios', requirePermission('scenarios:write'), async(req:any,res,next)=>{
 try{if(req.body.parentScenarioId)await ensureScenarioInCity(req.body.parentScenarioId,req.body.cityId,req.user.id,req.user.role);else await ensureCityOwner(req.body.cityId,req.user.id,req.user.role);const r=await pool.query(`INSERT INTO scenarios(city_id,created_by,name,description,parent_scenario_id,is_baseline,status)
  VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
  [req.body.cityId,req.user.id,req.body.name,req.body.description||null,req.body.parentScenarioId||null,false,req.body.status||'draft']);res.status(201).json({success:true,data:{scenario:r.rows[0]}});}catch(err){next(err);}
});

router.post('/scenarios/:id/changes', requirePermission('scenarios:write'), async(req:any,res,next)=>{
 try{await ensureScenarioOwner(req.params.id,req.user.id,req.user.role);const b=req.body;const r=await pool.query(`INSERT INTO scenario_changes(scenario_id,target_entity_type,target_entity_id,action_type,change_payload,applied_order)
  VALUES($1,$2,$3,$4,$5,$6) RETURNING *`,
  [req.params.id,b.targetEntityType,b.targetEntityId||null,b.actionType,b.changePayload||{},b.appliedOrder||1]);res.status(201).json({success:true,data:{change:r.rows[0]}});}catch(err){next(err);}
});

router.get('/scenarios/:id/changes', requirePermission('scenarios:write'), async(req:any,res,next)=>{
 try{await ensureScenarioOwner(req.params.id,req.user.id,req.user.role);const r=await pool.query(`SELECT * FROM scenario_changes WHERE scenario_id=$1 ORDER BY applied_order,created_at`,[req.params.id]);res.json({success:true,data:{changes:r.rows}});}catch(err){next(err);}
});

router.post('/traffic/simulations', requirePermission('simulations:run'), validateBody(createTrafficSimulationSchema), async(req:any,res,next)=>{
 try{
  if(req.body.scenarioId)await ensureScenarioInCity(req.body.scenarioId,req.body.cityId,req.user.id,req.user.role);
  else await ensureCityOwner(req.body.cityId,req.user.id,req.user.role);
  const run=await pool.query(`INSERT INTO simulation_runs
   (city_id,scenario_id,triggered_by,simulation_type,status,parameters,assumptions,started_at)
   VALUES($1,$2,$3,'traffic','queued',$4,$5,NOW()) RETURNING *`,
   [req.body.cityId,req.body.scenarioId||null,req.user.id,
    JSON.stringify({trafficProfile:req.body.trafficProfile,durationMinutes:req.body.durationMinutes,
      trafficDemand:req.body.trafficDemand,demandMultiplier:req.body.demandMultiplier,
      closedRoadIds:req.body.closedRoadIds}),
    JSON.stringify({dataType:'synthetic',model:'discrete-time-networkx',notRealWorldValidation:true})]);
  const runId=run.rows[0].id;
  setImmediate(async()=>{
   const client=await pool.connect();
   try{
    await client.query(`UPDATE simulation_runs SET status='running' WHERE id=$1`,[runId]);
    const [roads,intersections,signals,scenarioChanges]=await Promise.all([
     client.query(`SELECT id,from_intersection_id,to_intersection_id,name,status,road_class,length_meters,speed_limit_kmh,
      capacity_vph,is_one_way,lanes FROM roads WHERE city_id=$1`,[req.body.cityId]),
     client.query(`SELECT id,external_node_id,name,intersection_type,has_signal FROM intersections WHERE city_id=$1`,[req.body.cityId]),
     client.query(`SELECT id,intersection_id,cycle_seconds,green_ns_seconds,green_ew_seconds,yellow_seconds,is_adaptive,status
      FROM traffic_signals WHERE city_id=$1`,[req.body.cityId]),
     req.body.scenarioId
      ? client.query(`SELECT target_entity_type,target_entity_id,action_type,change_payload
       FROM scenario_changes WHERE scenario_id=$1 ORDER BY applied_order,created_at`,[req.body.scenarioId])
      : Promise.resolve({rows:[]}),
    ]);
    const closedRoadIds=new Set<string>(req.body.closedRoadIds||[]);
    for(const change of scenarioChanges.rows){
     if(change.target_entity_type==='road' && change.target_entity_id){
      if(change.action_type==='close') closedRoadIds.add(change.target_entity_id);
      if(change.action_type==='reopen') closedRoadIds.delete(change.target_entity_id);
     }
    }
    const response=await simulationHttpClient.post('/simulations/traffic',{
     roads:roads.rows,
     intersections:intersections.rows,
     traffic_signals:signals.rows,
     duration_minutes:req.body.durationMinutes,
     vehicle_count:req.body.trafficDemand,
     demand_multiplier:req.body.demandMultiplier,
     traffic_profile:req.body.trafficProfile,
     closed_roads:[...closedRoadIds],
    });
    const traffic=response.data;
    await client.query(`INSERT INTO simulation_results
     (simulation_run_id,domain,summary_metrics,detailed_metrics,spatial_overlays)
     VALUES($1,'traffic',$2,$3,$4)
     ON CONFLICT(simulation_run_id,domain) DO UPDATE SET
      summary_metrics=EXCLUDED.summary_metrics,detailed_metrics=EXCLUDED.detailed_metrics,
      spatial_overlays=EXCLUDED.spatial_overlays`,
     [runId,JSON.stringify(traffic.summary||{}),
      JSON.stringify({road_metrics:traffic.detailed?.road_metrics||[],
        timeline:traffic.detailed?.timeline||[],
        disconnected_intersections:traffic.detailed?.disconnected_intersections||[],
        signal_optimization:traffic.signal_optimization||[]}),
      JSON.stringify(traffic.spatial_overlays||{})]);
    for(const metric of traffic.detailed?.road_metrics||[]){
     await client.query(`INSERT INTO traffic_simulation_metrics
      (simulation_run_id,road_id,minute,volume,utilization,average_speed_kmh,queue_length_meters,is_congested)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
      [runId,metric.road_id,req.body.durationMinutes,metric.volume||0,metric.utilization||0,
       metric.average_speed_kmh||0,metric.queue_length_meters||0,Boolean(metric.congested)]);
    }
    await client.query(`UPDATE simulation_runs SET status='completed',completed_at=NOW(),
     duration_ms=GREATEST(1,FLOOR(EXTRACT(EPOCH FROM (NOW()-started_at))*1000)::int)
     WHERE id=$1`,[runId]);
   }catch(err){
    await client.query(`UPDATE simulation_runs SET status='failed',completed_at=NOW(),
     error_message=$2 WHERE id=$1`,
     [runId,err instanceof Error?err.message:'Traffic simulation failed']).catch(()=>{});
   }finally{client.release();}
  });
  res.status(202).json({success:true,data:{run:run.rows[0]}});
 }catch(err){next(err);}
});

router.get('/traffic/simulations/:cityId', requirePermission('cities:read'), async(req:any,res,next)=>{
 try{
  await ensureCityOwner(req.params.cityId,req.user.id,req.user.role);
  const result=await pool.query(`SELECT sr.id,sr.status,sr.parameters,sr.assumptions,sr.started_at,
   sr.completed_at,sr.duration_ms,sr.error_message,
   coalesce(json_agg(sres) filter(where sres.id is not null),'[]') AS results
   FROM simulation_runs sr
   LEFT JOIN simulation_results sres ON sres.simulation_run_id=sr.id AND sres.domain='traffic'
   WHERE sr.city_id=$1 AND sr.simulation_type='traffic'
   GROUP BY sr.id ORDER BY sr.created_at DESC LIMIT 50`,
   [req.params.cityId]);
  res.json({success:true,data:{runs:result.rows}});
 }catch(err){next(err);}
});

router.get('/traffic/simulations/run/:runId', requirePermission('cities:read'), async(req:any,res,next)=>{
 try{
  const result=await pool.query(`SELECT sr.*,coalesce(json_agg(sres) filter(where sres.id is not null),'[]') AS results
   FROM simulation_runs sr
   LEFT JOIN simulation_results sres ON sres.simulation_run_id=sr.id
   WHERE sr.id=$1 GROUP BY sr.id`,[req.params.runId]);
  const run=result.rows[0];
  if(!run) throw new ApiError(404,'Traffic simulation not found');
  await ensureCityOwner(run.city_id,req.user.id,req.user.role);
  res.json({success:true,data:{run}});
 }catch(err){next(err);}
});

 router.post('/simulations/:domain/:cityId', requirePermission('simulations:run'), async(req:any,res,next)=>{
  const domain=req.params.domain;
  if(!['energy','water','accessibility'].includes(domain)) throw new ApiError(404,'Simulation domain not found');
  try{
   await ensureCityOwner(req.params.cityId,req.user.id,req.user.role);
   const client=await pool.connect();
   try{
    await client.query('BEGIN');
    const run=await client.query(`INSERT INTO simulation_runs(city_id,triggered_by,simulation_type,status,parameters,assumptions,started_at)
     VALUES($1,$2,$3,'running',$4,$5,NOW()) RETURNING *`,
     [req.params.cityId,req.user.id,domain==='water'?'water':domain,
      JSON.stringify(req.body?.parameters||{}),
      JSON.stringify({dataType:'deterministic-model',domain,notRealWorldValidation:true})]);
    let response;
    if(domain==='accessibility'){
     const [roads,intersections,buildings,facilities,zones]=await Promise.all([
      client.query(`SELECT id,from_intersection_id,to_intersection_id,status,road_class,length_meters,speed_limit_kmh,is_one_way FROM roads WHERE city_id=$1`,[req.params.cityId]),
      client.query(`SELECT id FROM intersections WHERE city_id=$1`,[req.params.cityId]),
      client.query(`SELECT id,estimated_occupants,ST_Y(centroid) lat,ST_X(centroid) lng FROM buildings WHERE city_id=$1`,[req.params.cityId]),
      client.query(`SELECT id,facility_type,status,nearest_intersection_id FROM facilities WHERE city_id=$1`,[req.params.cityId]),
      client.query(`SELECT id,population_estimate FROM city_zones WHERE city_id=$1`,[req.params.cityId]),
     ]);
     response=await simulationHttpClient.post('/simulations/accessibility',{
      roads:roads.rows,intersections:intersections.rows,buildings:buildings.rows,facilities:facilities.rows,zones:zones.rows,
      threshold_minutes:req.body?.parameters?.thresholdMinutes||15,
     });
    }else{
     const [buildings,utilities]=await Promise.all([
      client.query(`SELECT id,category,estimated_occupants,energy_profile,zone_id FROM buildings WHERE city_id=$1`,[req.params.cityId]),
      client.query(`SELECT id,asset_type,capacity_value,capacity_unit FROM utility_assets WHERE city_id=$1`,[req.params.cityId]),
     ]);
     response=await simulationHttpClient.post('/simulations/energy',{
      buildings:buildings.rows,utility_assets:utilities.rows,hour_of_day:req.body?.parameters?.hourOfDay||18,
     });
    }
    await client.query(`INSERT INTO simulation_results(simulation_run_id,domain,summary_metrics,detailed_metrics,spatial_overlays)
     VALUES($1,$2,$3,$4,$5)`,
     [run.rows[0].id,domain,JSON.stringify(response.data.summary||response.data),
      JSON.stringify(response.data.detailed||response.data),
      JSON.stringify(response.data.spatial_overlays||{})]);
    await client.query(`UPDATE simulation_runs SET status='completed',completed_at=NOW(),duration_ms=GREATEST(1,FLOOR(EXTRACT(EPOCH FROM (NOW()-started_at))*1000)::int) WHERE id=$1`,[run.rows[0].id]);
    await client.query('COMMIT');
    res.status(201).json({success:true,data:{run:run.rows[0],result:response.data}});
   }catch(err){
    await client.query('ROLLBACK').catch(()=>{});
    throw err;
   }finally{client.release();}
  }catch(err){next(err);}
 });

router.post('/simulations/run', requirePermission('simulations:run'), async(req:any,res,next)=>{
 const client=await pool.connect();
 try{
  const b=req.body;
   if(b.scenarioId)await ensureScenarioInCity(b.scenarioId,b.cityId,req.user.id,req.user.role);
   else await ensureCityOwner(b.cityId,req.user.id,req.user.role);
  await client.query('BEGIN');
  const run=await client.query(`INSERT INTO simulation_runs(city_id,scenario_id,triggered_by,simulation_type,status,parameters,assumptions,started_at)
   VALUES($1,$2,$3,$4,'running',$5,$6,NOW()) RETURNING *`,
   [b.cityId,b.scenarioId||null,req.user.id,b.type||'full_suite',JSON.stringify(b.parameters||{}),JSON.stringify(b.assumptions||{})]);
  const [roads,intersections,buildings,facilities,utilities,zones,scenarioChanges]=await Promise.all([
   client.query(`SELECT r.id,r.from_intersection_id,r.to_intersection_id,r.status,r.road_class,r.length_meters,r.speed_limit_kmh,r.capacity_vph,r.is_one_way,r.lanes FROM roads r WHERE r.city_id=$1`,[b.cityId]),
   client.query(`SELECT id FROM intersections WHERE city_id=$1`,[b.cityId]),
   client.query(`SELECT id,zone_id,category,estimated_occupants,energy_profile,ST_Y(centroid) lat,ST_X(centroid) lng FROM buildings WHERE city_id=$1`,[b.cityId]),
   client.query(`SELECT id,facility_type,status,nearest_intersection_id FROM facilities WHERE city_id=$1`,[b.cityId]),
   client.query(`SELECT id,asset_type,capacity_value,capacity_unit FROM utility_assets WHERE city_id=$1`,[b.cityId]),
   client.query(`SELECT id,population_estimate FROM city_zones WHERE city_id=$1`,[b.cityId]),
   b.scenarioId
     ? client.query(`SELECT target_entity_type,target_entity_id,action_type,change_payload FROM scenario_changes WHERE scenario_id=$1 ORDER BY applied_order,created_at`,[b.scenarioId])
     : Promise.resolve({rows:[]}),
  ]);
  const closedRoadIds = new Set<string>(b.closedRoadIds||[]);
  for(const change of scenarioChanges.rows){
    if(change.target_entity_type==='road' && change.action_type==='close' && change.target_entity_id) closedRoadIds.add(change.target_entity_id);
    if(change.target_entity_type==='road' && change.action_type==='reopen' && change.target_entity_id) closedRoadIds.delete(change.target_entity_id);
    if(change.target_entity_type==='road' && change.action_type==='update' && change.target_entity_id){
      const road=roads.rows.find((item:any)=>item.id===change.target_entity_id);
      if(road){
        const payload=change.change_payload||{};
        if(payload.capacityVph!==undefined) road.capacity_vph=Number(payload.capacityVph);
        if(payload.speedLimit!==undefined) road.speed_limit_kmh=Number(payload.speedLimit);
        if(payload.lanes!==undefined) road.lanes=Number(payload.lanes);
        if(payload.status!==undefined) road.status=String(payload.status);
      }
    }
    if(change.target_entity_type==='facility' && change.action_type==='delete' && change.target_entity_id){
      facilities.rows=facilities.rows.filter((item:any)=>item.id!==change.target_entity_id);
    }
    if(change.target_entity_type==='building' && change.action_type==='update' && change.target_entity_id){
      const building=buildings.rows.find((item:any)=>item.id===change.target_entity_id);
      if(building){
        const payload=change.change_payload||{};
        if(payload.energyProfile!==undefined) building.energy_profile=String(payload.energyProfile);
        if(payload.estimatedOccupants!==undefined) building.estimated_occupants=Number(payload.estimatedOccupants);
      }
    }
  }
  for(const change of scenarioChanges.rows){
    if(change.target_entity_type==='facility' && change.action_type==='create'){
      const payload=change.change_payload||{};
      facilities.rows.push({id:`scenario-${facilities.rows.length+1}`,facility_type:payload.facilityType||'hospital',status:payload.status||'planned',nearest_intersection_id:null});
    }
  }
  const traffic=await simulationHttpClient.post('/simulations/traffic',{roads:roads.rows,steps:b.parameters?.steps||30,vehicle_count:b.parameters?.vehicleCount||240,closed_roads:[...closedRoadIds]});
  const energy=await simulationHttpClient.post('/simulations/energy',{buildings:buildings.rows,utility_assets:utilities.rows,hour_of_day:b.parameters?.hourOfDay||18});
  const accessibility=await simulationHttpClient.post('/simulations/accessibility',{roads:roads.rows,facilities:facilities.rows,buildings:buildings.rows,intersections:intersections.rows,zones:zones.rows,threshold_minutes:b.parameters?.thresholdMinutes||15});
  const infrastructure=await simulationHttpClient.post('/simulations/infrastructure',{roads:roads.rows,facilities:facilities.rows,buildings:buildings.rows,intersections:intersections.rows});
  const agentResponse=await simulationHttpClient.post('/simulations/agents',{traffic:traffic.data,energy:energy.data,accessibility:accessibility.data,infrastructure:infrastructure.data});
  const results={traffic:traffic.data,energy:energy.data,accessibility:accessibility.data,infrastructure:infrastructure.data};
  for(const [domain,value] of Object.entries(results)){
   await client.query(`INSERT INTO simulation_results(simulation_run_id,domain,summary_metrics,detailed_metrics,spatial_overlays)
    VALUES($1,$2,$3,$4,$5) ON CONFLICT(simulation_run_id,domain) DO UPDATE SET summary_metrics=EXCLUDED.summary_metrics,detailed_metrics=EXCLUDED.detailed_metrics,spatial_overlays=EXCLUDED.spatial_overlays`,
    [run.rows[0].id,domain,JSON.stringify(value.summary||value),JSON.stringify(value.detailed||value),JSON.stringify(value.spatial_overlays||{})]);
  }
  for(const execution of agentResponse.data.executions){
   const agent=await client.query(`SELECT id FROM ai_agents WHERE agent_key=$1`,[execution.agent_key]);
   if(agent.rows[0]){
    await client.query(`INSERT INTO agent_executions(simulation_run_id,agent_id,status,structured_output,duration_ms,executed_at)
     VALUES($1,$2,'completed',$3,$4,NOW())`,
     [run.rows[0].id,agent.rows[0].id,JSON.stringify(execution.structured_output),execution.duration_ms]);
   }
  }
  for(let i=0;i<agentResponse.data.recommendations.length;i++){
   const recommendation=agentResponse.data.recommendations[i];
   await client.query(`INSERT INTO recommendations(simulation_run_id,city_id,scenario_id,category,title,rationale,priority_rank,confidence_score,expected_impact,proposed_action)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [run.rows[0].id,b.cityId,b.scenarioId||null,recommendation.category,recommendation.title,recommendation.rationale,recommendation.priority_rank||i+1,0.75,JSON.stringify({source:'rule-based-multi-agent'}),JSON.stringify(recommendation.proposed_action||{})]);
  }
  await client.query(`UPDATE simulation_runs SET status='completed',completed_at=NOW(),duration_ms=GREATEST(1,FLOOR(EXTRACT(EPOCH FROM (NOW()-started_at))*1000)::int) WHERE id=$1`,[run.rows[0].id]);
  await client.query('COMMIT');
  res.status(201).json({success:true,data:{run:run.rows[0],results,agents:agentResponse.data}});
 }catch(err){await client.query('ROLLBACK').catch(()=>{});next(err);}finally{client.release();}
});

router.get('/simulations/:cityId', requirePermission('cities:read'), async(req:any,res,next)=>{
 try{await ensureCityOwner(req.params.cityId,req.user.id,req.user.role);const r=await pool.query(`SELECT sr.*,coalesce(json_agg(sres) filter(where sres.id is not null),'[]') AS results
  FROM simulation_runs sr LEFT JOIN simulation_results sres ON sres.simulation_run_id=sr.id
  WHERE sr.city_id=$1 GROUP BY sr.id ORDER BY sr.created_at DESC LIMIT 50`,[req.params.cityId]);res.json({success:true,data:{runs:r.rows}});}catch(err){next(err);}
});

router.get('/recommendations/:cityId', requirePermission('cities:read'), async(req:any,res,next)=>{
 try{await ensureCityOwner(req.params.cityId,req.user.id,req.user.role);const r=await pool.query(`SELECT * FROM recommendations WHERE city_id=$1 ORDER BY priority_rank,created_at DESC LIMIT 100`,[req.params.cityId]);res.json({success:true,data:{recommendations:r.rows}});}catch(err){next(err);}
});

router.patch('/recommendations/:id/approval', requirePermission('scenarios:write'), async(req:any,res,next)=>{
 try{if(!['pending','approved','rejected','applied'].includes(req.body.status))throw new ApiError(400,'Invalid approval status');const recommendation=await pool.query(`SELECT city_id FROM recommendations WHERE id=$1`,[req.params.id]);if(!recommendation.rows[0])throw new ApiError(404,'Recommendation not found');await ensureCityOwner(recommendation.rows[0].city_id,req.user.id,req.user.role);const r=await pool.query(`UPDATE recommendations SET approval_status=$2 WHERE id=$1 RETURNING *`,[req.params.id,req.body.status]);res.json({success:true,data:{recommendation:r.rows[0]}});}catch(err){next(err);}
});

export default router;
