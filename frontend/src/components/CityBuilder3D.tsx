import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { Grid, Line, OrbitControls, TransformControls } from '@react-three/drei';
import * as THREE from 'three';
import proj4 from 'proj4';
import { createBuildingModel, createFacilityModel, disposeProceduralModel } from './proceduralCityModels';
import type { City } from '../types/city';

const WGS84_CRS = '+proj=longlat +datum=WGS84 +no_defs';
const FLOOR_HEIGHT_METERS = Number(import.meta.env.VITE_BUILDING_FLOOR_HEIGHT_METERS || 3.4);
const CATEGORY_HEIGHT_METERS: Record<string, number> = {
  residential: 8,
  commercial: 16,
  industrial: 10,
  public: 12,
  mixed: 10,
};
const BUILDING_COLORS: Record<string, string> = {
  residential: '#38bdf8',
  commercial: '#f59e0b',
  industrial: '#a78bfa',
  public: '#34d399',
  mixed: '#fb7185',
};
const FACILITY_TYPES = ['hospital', 'school', 'college', 'fire_station', 'police_station', 'park', 'parking', 'transit_stop', 'bus_station'] as const;
const UTILITY_TYPES = ['electricity_substation', 'water_treatment', 'water_reservoir', 'solar_plant', 'pump_station', 'power_station'] as const;
export const ROAD_TYPES = [
  { value: 'local', roadClass: 'residential', lanes: 2, speedLimit: 30, capacity: 600, oneWay: false, width: 7, sidewalks: true, hasMedian: false, surfaceType: 'asphalt' },
  { value: 'collector', roadClass: 'secondary', lanes: 2, speedLimit: 40, capacity: 1200, oneWay: false, width: 8, sidewalks: true, hasMedian: false, surfaceType: 'asphalt' },
  { value: 'arterial', roadClass: 'arterial', lanes: 4, speedLimit: 60, capacity: 2400, oneWay: false, width: 14, sidewalks: true, hasMedian: true, surfaceType: 'asphalt' },
  { value: 'highway', roadClass: 'highway', lanes: 4, speedLimit: 100, capacity: 3600, oneWay: false, width: 15, sidewalks: false, hasMedian: true, surfaceType: 'asphalt' },
  { value: 'pedestrian', roadClass: 'pedestrian', lanes: 1, speedLimit: 10, capacity: 300, oneWay: false, width: 6, sidewalks: false, hasMedian: false, surfaceType: 'pavers' },
] as const;
type RoadConstructionType = typeof ROAD_TYPES[number]['value'];

function roadConstructionType(roadClass: string | undefined): RoadConstructionType {
  if (roadClass === 'secondary') return 'collector';
  if (roadClass === 'highway' || roadClass === 'arterial' || roadClass === 'pedestrian') return roadClass;
  return 'local';
}

export type BuildingFootprintGeometry = {
  type: 'Polygon' | 'MultiPolygon';
  coordinates: unknown;
};

export interface CityInfrastructureData {
  roads?: Array<{
    id: string;
    name: string | null;
    status: string;
    geom: { type: string; coordinates: unknown } | null;
    road_class?: string;
    lanes?: number;
    speed_limit_kmh?: number;
    capacity_vph?: number;
    length_meters?: number;
    from_intersection_id?: string | null;
    to_intersection_id?: string | null;
    is_one_way?: boolean;
    road_width_meters?: number;
    sidewalks?: boolean;
    has_median?: boolean;
    surface_type?: string;
  }>;
  intersections?: Array<{
    id: string;
    name: string | null;
    lat: number;
    lng: number;
    intersection_type?: string;
    has_signal?: boolean;
    rotation_degrees?: number;
    scale_x?: number;
    scale_y?: number;
    scale_z?: number;
  }>;
  buildings?: Array<{
    id: string;
    name: string | null;
    lat: number;
    lng: number;
    category?: string | null;
    floors?: number | null;
    height_meters?: number | null;
    height_is_estimated?: boolean;
    footprint_is_estimated?: boolean;
    footprint?: BuildingFootprintGeometry | null;
  }>;
  facilities?: Array<{
    id: string;
    name: string;
    facility_type: string;
    lat: number;
    lng: number;
    status?: string;
    capacity?: number;
    rotation_degrees?: number;
    scale_x?: number;
    scale_y?: number;
    scale_z?: number;
  }>;
  utilities?: Array<{
    id: string;
    name: string;
    asset_type: string;
    lat: number;
    lng: number;
    status?: string;
    capacity_value?: number;
    capacity_unit?: string;
    rotation_degrees?: number;
    scale_x?: number;
    scale_y?: number;
    scale_z?: number;
  }>;
  signals?: Array<{
    id: string;
    intersection_id: string;
    status?: 'active' | 'flashing' | 'offline';
    cycle_seconds?: number;
    green_ns_seconds?: number;
    green_ew_seconds?: number;
    yellow_seconds?: number;
    is_adaptive?: boolean;
  }>;
}

type CreatedPoint = { lat: number; lng: number };
type BuildingCategory = 'residential' | 'commercial' | 'industrial' | 'public' | 'mixed';
type FacilityType = typeof FACILITY_TYPES[number];
type UtilityType = typeof UTILITY_TYPES[number];

export type CreateInfrastructurePayload =
  | {
      kind: 'building';
      cityId: string;
      name: string;
      category: BuildingCategory;
      floors?: number;
      heightMeters?: number;
      heightIsEstimated: boolean;
      footprintIsEstimated: boolean;
      estimatedOccupants: number;
      lat: number;
      lng: number;
      footprint: BuildingFootprintGeometry;
    }
  | {
      kind: 'road';
      cityId: string;
      name: string;
      roadClass: 'highway' | 'arterial' | 'secondary' | 'residential' | 'service' | 'pedestrian';
      lanes: number;
      speedLimit: number;
      capacity: number;
      length: number;
      oneWay: boolean;
      roadWidthMeters: number;
      sidewalks: boolean;
      hasMedian: boolean;
      surfaceType: 'asphalt' | 'concrete' | 'pavers' | 'gravel';
      status: 'open' | 'closed' | 'restricted';
      coordinates: number[][];
    }
  | {
      kind: 'intersection';
      cityId: string;
      name: string;
      intersectionType: 'standard' | 'roundabout' | 'signalized' | 'highway_junction';
      hasSignal: boolean;
      lat: number;
      lng: number;
    }
  | {
      kind: 'facility';
      cityId: string;
      name: string;
      facilityType: FacilityType;
      capacity: number;
      radius: number;
      status: 'active' | 'planned' | 'inactive';
      scaleX: number;
      scaleY: number;
      scaleZ: number;
      lat: number;
      lng: number;
    }
  | {
      kind: 'utility';
      cityId: string;
      name: string;
      assetType: UtilityType;
      capacityValue: number;
      capacityUnit: 'MW' | 'kW' | 'MLD' | 'm3_per_day';
      status: 'active' | 'maintenance' | 'overloaded' | 'planned';
      scaleX: number;
      scaleY: number;
      scaleZ: number;
      lat: number;
      lng: number;
    };

export type UpdateInfrastructurePayload =
  | { kind: 'building'; id: string; changes: Record<string, unknown> }
  | { kind: 'road'; id: string; changes: Record<string, unknown> }
  | { kind: 'intersection'; id: string; changes: Record<string, unknown> }
  | { kind: 'facility'; id: string; changes: Record<string, unknown> }
  | { kind: 'utility'; id: string; changes: Record<string, unknown> }
  | { kind: 'trafficSignal'; id: string; changes: Record<string, unknown> };

type AssetKind = 'building' | 'road' | 'intersection' | 'facility' | 'utility' | 'trafficSignal';
type Asset = { kind: AssetKind; item: Record<string, any> };
type EditorKind = 'building' | 'road' | 'intersection' | `facility:${FacilityType}` | `utility:${UtilityType}`;
type TransformMode = 'translate' | 'rotate' | 'scale';
type LocalPoint = { x: number; z: number };
type TransformRecord = { forward: UpdateInfrastructurePayload; backward: UpdateInfrastructurePayload };

const inputClass = 'mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-slate-100';
const buttonClass = 'rounded border border-slate-700 px-2 py-1.5 text-slate-300 disabled:opacity-40';

export function projectToLocal(lng: number, lat: number, originLng: number, originLat: number): LocalPoint {
  const projection = localProjection(originLng, originLat);
  const [originEast, originNorth] = proj4(WGS84_CRS, projection, [originLng, originLat]);
  const [east, north] = proj4(WGS84_CRS, projection, [lng, lat]);
  return {
    x: east - originEast,
    z: -(north - originNorth),
  };
}

export function localToGeographic(x: number, z: number, originLng: number, originLat: number): CreatedPoint {
  const projection = localProjection(originLng, originLat);
  const [originEast, originNorth] = proj4(WGS84_CRS, projection, [originLng, originLat]);
  const [lng, lat] = proj4(projection, WGS84_CRS, [originEast + x, originNorth - z]);
  return {
    lng,
    lat,
  };
}

function localProjection(originLng: number, originLat: number) {
  const zone = Math.max(1, Math.min(60, Math.floor((originLng + 180) / 6) + 1));
  return `+proj=utm +zone=${zone}${originLat < 0 ? ' +south' : ''} +datum=WGS84 +units=m +no_defs`;
}

function isPosition(value: unknown): value is number[] {
  return Array.isArray(value) && value.length >= 2 &&
    typeof value[0] === 'number' && Number.isFinite(value[0]) &&
    typeof value[1] === 'number' && Number.isFinite(value[1]);
}

function linePaths(geometry: { type: string; coordinates: unknown } | null | undefined): number[][][] {
  if (!geometry) return [];
  const coordinates = geometry.type === 'LineString'
    ? [geometry.coordinates]
    : geometry.type === 'MultiLineString'
      ? geometry.coordinates
      : [];
  if (!Array.isArray(coordinates)) return [];
  return coordinates
    .filter((path): path is unknown[] => Array.isArray(path))
    .map((path) => path.filter(isPosition).map((position) => [position[0], position[1]]))
    .filter((path) => path.length >= 2);
}

function estimateFootprint(building: NonNullable<CityInfrastructureData['buildings']>[number]): BuildingFootprintGeometry {
  const dimensions: Record<string, [number, number]> = {
    residential: [14, 18], commercial: [22, 30], industrial: [36, 24], public: [28, 22], mixed: [20, 26],
  };
  const category = building.category || 'residential';
  const [baseWidth, baseDepth] = dimensions[category] || dimensions.residential;
  const hash = [...building.id].reduce((value, character) => (value * 31 + character.charCodeAt(0)) >>> 0, 7);
  const width = baseWidth * (0.8 + (hash % 41) / 100);
  const depth = baseDepth * (0.8 + ((hash >>> 5) % 41) / 100);
  const angle = ((hash >>> 10) % 180) * Math.PI / 180;
  const origin = projectToLocal(building.lng, building.lat, building.lng, building.lat);
  const ring = [
    [-width / 2, -depth / 2], [width / 2, -depth / 2], [width / 2, depth / 2],
    [-width / 2, depth / 2], [-width / 2, -depth / 2],
  ].map(([x, z]) => {
    const rotatedX = x * Math.cos(angle) - z * Math.sin(angle);
    const rotatedZ = x * Math.sin(angle) + z * Math.cos(angle);
    const point = localToGeographic(origin.x + rotatedX, origin.z + rotatedZ, building.lng, building.lat);
    return [point.lng, point.lat];
  });
  return { type: 'Polygon', coordinates: [ring] };
}

function polygonCoordinates(footprint: BuildingFootprintGeometry | null | undefined): number[][][][] {
  if (!footprint || !Array.isArray(footprint.coordinates)) return [];
  const polygons = footprint.type === 'Polygon' ? [footprint.coordinates] : footprint.coordinates;
  if (!Array.isArray(polygons)) return [];
  return polygons.flatMap((polygon) => {
    if (!Array.isArray(polygon)) return [];
    const rings = polygon
      .filter((ring): ring is unknown[] => Array.isArray(ring))
      .map((ring) => ring.filter(isPosition).map((position) => [position[0], position[1]]))
      .filter((ring) => ring.length >= 4);
    return rings.length ? [rings] : [];
  });
}

function buildingHeight(building: NonNullable<CityInfrastructureData['buildings']>[number]) {
  if (building.height_meters && building.height_meters > 0) {
    return { meters: building.height_meters, estimated: building.height_is_estimated !== false };
  }
  if (building.floors && building.floors > 0) {
    return { meters: building.floors * FLOOR_HEIGHT_METERS, estimated: true };
  }
  return { meters: CATEGORY_HEIGHT_METERS[building.category || 'residential'] || 8, estimated: true };
}

function anchorFor(asset: Asset, city: City): LocalPoint {
  const item = asset.item;
  if (asset.kind === 'road') {
    const path = linePaths(item.geom)[0] || [];
    const position = path[Math.floor(path.length / 2)] || [city.center_lng, city.center_lat];
    return projectToLocal(position[0], position[1], city.center_lng, city.center_lat);
  }
  if (asset.kind === 'trafficSignal') {
    const intersection = item.intersection;
    return projectToLocal(intersection.lng, intersection.lat, city.center_lng, city.center_lat);
  }
  return projectToLocal(item.lng, item.lat, city.center_lng, city.center_lat);
}

export function footprintMesh(footprint: BuildingFootprintGeometry, anchor: LocalPoint, city: City, height: number) {
  return polygonCoordinates(footprint).map((polygon) => {
    const outer = polygon[0];
    if (!outer) return null;
    const shape = new THREE.Shape();
    outer.forEach(([lng, lat], index) => {
      const position = projectToLocal(lng, lat, city.center_lng, city.center_lat);
      const x = position.x - anchor.x;
      const y = -(position.z - anchor.z);
      if (index === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    });
    for (const hole of polygon.slice(1)) {
      const path = new THREE.Path();
      hole.forEach(([lng, lat], index) => {
        const position = projectToLocal(lng, lat, city.center_lng, city.center_lat);
        const x = position.x - anchor.x;
        const y = -(position.z - anchor.z);
        if (index === 0) path.moveTo(x, y);
        else path.lineTo(x, y);
      });
      shape.holes.push(path);
    }
    return new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false, curveSegments: 1 });
  }).filter((geometry): geometry is THREE.ExtrudeGeometry => geometry !== null);
}

export function roadWidthMeters(road: NonNullable<CityInfrastructureData['roads']>[number]) {
  return road.road_width_meters || Math.max(3, (road.lanes || 2) * 3.2);
}

export function roadMesh(road: NonNullable<CityInfrastructureData['roads']>[number], anchor: LocalPoint, city: City) {
  const paths = linePaths(road.geom);
  const width = roadWidthMeters(road);
  const vertices: number[] = [];
  const indices: number[] = [];
  for (const path of paths) {
    const projected = path.map(([lng, lat]) => projectToLocal(lng, lat, city.center_lng, city.center_lat));
    if (projected.length < 2) continue;
    const left: LocalPoint[] = [];
    const right: LocalPoint[] = [];
    for (let index = 0; index < projected.length; index += 1) {
      const current = projected[index];
      const previous = projected[Math.max(0, index - 1)];
      const next = projected[Math.min(projected.length - 1, index + 1)];
      const previousLength = Math.hypot(current.x - previous.x, current.z - previous.z) || 1;
      const nextLength = Math.hypot(next.x - current.x, next.z - current.z) || 1;
      const previousNormal = { x: -(current.z - previous.z) / previousLength, z: (current.x - previous.x) / previousLength };
      const nextNormal = { x: -(next.z - current.z) / nextLength, z: (next.x - current.x) / nextLength };
      const sum = { x: previousNormal.x + nextNormal.x, z: previousNormal.z + nextNormal.z };
      const normalLength = Math.hypot(sum.x, sum.z) || 1;
      const normal = index === 0 ? nextNormal : index === projected.length - 1 ? previousNormal : { x: sum.x / normalLength, z: sum.z / normalLength };
      const denominator = Math.max(0.35, Math.abs(normal.x * nextNormal.x + normal.z * nextNormal.z));
      const halfWidth = Math.min(width * 1.8, width / (2 * denominator));
      left.push({ x: current.x + normal.x * halfWidth - anchor.x, z: current.z + normal.z * halfWidth - anchor.z });
      right.push({ x: current.x - normal.x * halfWidth - anchor.x, z: current.z - normal.z * halfWidth - anchor.z });
    }
    const base = vertices.length / 3;
    for (let index = 0; index < projected.length; index += 1) {
      vertices.push(left[index].x, 0.06, left[index].z, right[index].x, 0.06, right[index].z);
      if (index > 0) {
        const segment = base + (index - 1) * 2;
        indices.push(segment, segment + 1, segment + 2, segment + 1, segment + 3, segment + 2);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function roadRibbon(
  road: NonNullable<CityInfrastructureData['roads']>[number],
  anchor: LocalPoint,
  city: City,
  width: number,
  offset: number,
  y: number,
  dashed = false
) {
  const vertices: number[] = [];
  const indices: number[] = [];
  const paths = linePaths(road.geom).map((path) => path.map(([lng, lat]) => projectToLocal(lng, lat, city.center_lng, city.center_lat)));
  const addSegment = (first: LocalPoint, second: LocalPoint) => {
    const dx = second.x - first.x;
    const dz = second.z - first.z;
    const length = Math.hypot(dx, dz);
    if (length < 0.01) return;
    const nx = -dz / length;
    const nz = dx / length;
    const base = vertices.length / 3;
    vertices.push(
      first.x + nx * offset + nx * width / 2 - anchor.x, y, first.z + nz * offset + nz * width / 2 - anchor.z,
      first.x + nx * offset - nx * width / 2 - anchor.x, y, first.z + nz * offset - nz * width / 2 - anchor.z,
      second.x + nx * offset + nx * width / 2 - anchor.x, y, second.z + nz * offset + nz * width / 2 - anchor.z,
      second.x + nx * offset - nx * width / 2 - anchor.x, y, second.z + nz * offset - nz * width / 2 - anchor.z,
    );
    indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  };
  for (const path of paths) {
    for (let index = 1; index < path.length; index += 1) {
      const first = path[index - 1];
      const second = path[index];
      if (!dashed) {
        addSegment(first, second);
        continue;
      }
      const length = Math.hypot(second.x - first.x, second.z - first.z);
      const steps = Math.ceil(length / 12);
      for (let step = 0; step < steps; step += 2) {
        const start = step / steps;
        const end = Math.min(1, (step + 1) / steps);
        addSegment(
          { x: first.x + (second.x - first.x) * start, z: first.z + (second.z - first.z) * start },
          { x: first.x + (second.x - first.x) * end, z: first.z + (second.z - first.z) * end }
        );
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function roadDecorationMeshes(road: NonNullable<CityInfrastructureData['roads']>[number], anchor: LocalPoint, city: City) {
  const width = roadWidthMeters(road);
  const decorations: Array<{ geometry: THREE.BufferGeometry; color: string }> = [];
  if (road.sidewalks) {
    decorations.push(
      { geometry: roadRibbon(road, anchor, city, 1.6, -(width / 2 + 0.8), 0.09), color: '#a6a69c' },
      { geometry: roadRibbon(road, anchor, city, 1.6, width / 2 + 0.8, 0.09), color: '#a6a69c' }
    );
  }
  if (road.has_median) {
    decorations.push({ geometry: roadRibbon(road, anchor, city, 1.2, 0, 0.11), color: '#87916e' });
  }
  const lanes = Math.max(1, road.lanes || 2);
  if (road.is_one_way) {
    for (let lane = 1; lane < lanes; lane += 1) {
      const offset = -width / 2 + width * lane / lanes;
      decorations.push({ geometry: roadRibbon(road, anchor, city, 0.12, offset, 0.13, true), color: '#e8e3cc' });
    }
  } else {
    decorations.push({ geometry: roadRibbon(road, anchor, city, 0.18, 0, 0.13, true), color: '#edc65c' });
    for (let lane = 1; lane < Math.floor(lanes / 2); lane += 1) {
      const offset = width * lane / lanes;
      decorations.push(
        { geometry: roadRibbon(road, anchor, city, 0.12, offset, 0.13, true), color: '#e8e3cc' },
        { geometry: roadRibbon(road, anchor, city, 0.12, -offset, 0.13, true), color: '#e8e3cc' }
      );
    }
  }
  return decorations;
}

export function collectAssets(data: CityInfrastructureData, city: City): Asset[] {
  const assets: Asset[] = [];
  for (const building of data.buildings || []) assets.push({ kind: 'building', item: building });
  for (const road of data.roads || []) assets.push({ kind: 'road', item: road });
  for (const intersection of data.intersections || []) assets.push({ kind: 'intersection', item: intersection });
  for (const facility of data.facilities || []) assets.push({ kind: 'facility', item: facility });
  for (const utility of data.utilities || []) assets.push({ kind: 'utility', item: utility });
  const intersections = new Map((data.intersections || []).map((intersection) => [intersection.id, intersection]));
  for (const signal of data.signals || []) {
    const intersection = intersections.get(signal.intersection_id);
    if (intersection) assets.push({ kind: 'trafficSignal', item: { ...signal, intersection } });
  }
  return assets.filter((asset) => {
    if (asset.kind === 'road') return linePaths(asset.item.geom).length > 0;
    const point = anchorFor(asset, city);
    return Number.isFinite(point.x) && Number.isFinite(point.z);
  });
}

function localFootprintRings(footprint: BuildingFootprintGeometry, anchor: LocalPoint, city: City) {
  return polygonCoordinates(footprint).map((polygon) => polygon.map((ring) => ring.map(([lng, lat]) => {
    const position = projectToLocal(lng, lat, city.center_lng, city.center_lat);
    return [position.x - anchor.x, -(position.z - anchor.z)] as [number, number];
  })));
}

function LocalBuilding({
  asset, city, selected, transformMode, onSelect, onTransform,
}: {
  asset: Asset;
  city: City;
  selected: boolean;
  transformMode: TransformMode;
  onSelect: () => void;
  onTransform: (group: THREE.Group) => void;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const building = asset.item as NonNullable<CityInfrastructureData['buildings']>[number];
  const footprint = building.footprint || estimateFootprint(building);
  const anchor = anchorFor(asset, city);
  const height = buildingHeight(building).meters;
  const geometries = useMemo(() => footprintMesh(footprint, anchor, city, height), [footprint, anchor.x, anchor.z, city, height]);
  const rings = useMemo(() => localFootprintRings(footprint, anchor, city), [footprint, anchor.x, anchor.z, city]);
  const seed = useMemo(() => [...building.id].reduce((value, character) => (value * 31 + character.charCodeAt(0)) >>> 0, 7), [building.id]);
  const model = useMemo(
    () => createBuildingModel(geometries, rings, height, building.category || 'residential', seed),
    [geometries, rings, height, building.category, seed]
  );
  useEffect(() => () => disposeProceduralModel(model), [model]);
  useEffect(() => {
    model.traverse((object) => {
      if (object.userData.selectionOutline) {
        object.visible = selected;
        return;
      }
      if (!(object instanceof THREE.Mesh)) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach((material) => {
        if (!(material instanceof THREE.MeshStandardMaterial)) return;
        material.emissive.set(selected ? '#facc15' : '#000000');
        material.emissiveIntensity = selected ? 0.18 : 0;
      });
    });
  }, [model, selected]);
  const object = (
    <group
      ref={groupRef}
      position={[anchor.x, 0, anchor.z]}
      onClick={(event) => { event.stopPropagation(); onSelect(); }}
      userData={{ selectable: true }}
    >
      <primitive object={model} />
    </group>
  );
  return selected
    ? <TransformControls mode={transformMode} onMouseUp={() => groupRef.current && onTransform(groupRef.current)}>{object}</TransformControls>
    : object;
}

function LocalRoad({
  asset, city, selected, transformMode, onSelect, onTransform,
}: {
  asset: Asset;
  city: City;
  selected: boolean;
  transformMode: TransformMode;
  onSelect: () => void;
  onTransform: (group: THREE.Group) => void;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const road = asset.item as NonNullable<CityInfrastructureData['roads']>[number];
  const anchor = anchorFor(asset, city);
  const geometry = useMemo(() => roadMesh(road, anchor, city), [road.geom, road.lanes, anchor.x, anchor.z, city]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const surfaceColors: Record<string, string> = {
    asphalt: '#424b52',
    concrete: '#777d7d',
    pavers: '#8a8172',
    gravel: '#77715f',
  };
  const object = (
    <group ref={groupRef} position={[anchor.x, 0, anchor.z]} onClick={(event) => { event.stopPropagation(); onSelect(); }}>
      <mesh geometry={geometry} receiveShadow>
        <meshStandardMaterial
          color={selected ? '#67e8f9' : road.status === 'closed' ? '#9a3636' : surfaceColors[road.surface_type || 'asphalt']}
          roughness={0.94}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  );
  return selected
    ? <TransformControls mode={transformMode} onMouseUp={() => groupRef.current && onTransform(groupRef.current)}>{object}</TransformControls>
    : object;
}

function mergeRoadDetails(geometries: THREE.BufferGeometry[]) {
  const positions: number[] = [];
  const indices: number[] = [];
  let vertexOffset = 0;
  for (const geometry of geometries) {
    const position = geometry.getAttribute('position');
    const index = geometry.getIndex();
    for (let vertex = 0; vertex < position.count; vertex += 1) {
      positions.push(position.getX(vertex), position.getY(vertex), position.getZ(vertex));
    }
    if (index) {
      for (let item = 0; item < index.count; item += 1) indices.push(index.getX(item) + vertexOffset);
    }
    vertexOffset += position.count;
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setIndex(indices);
  merged.computeVertexNormals();
  return merged;
}

function RoadSurfaceDetails({ roads, city }: { roads: NonNullable<CityInfrastructureData['roads']>; city: City }) {
  const grouped = useMemo(() => {
    const batches = new Map<string, THREE.BufferGeometry[]>();
    for (const road of roads) {
      for (const detail of roadDecorationMeshes(road, { x: 0, z: 0 }, city)) {
        const geometries = batches.get(detail.color) || [];
        geometries.push(detail.geometry);
        batches.set(detail.color, geometries);
      }
    }
    return [...batches.entries()].map(([color, geometries]) => {
      const merged = mergeRoadDetails(geometries);
      geometries.forEach((geometry) => geometry.dispose());
      return { color, geometry: merged };
    });
  }, [roads, city]);
  useEffect(() => () => grouped.forEach(({ geometry }) => geometry.dispose()), [grouped]);
  return (
    <group>
      {grouped.map(({ color, geometry }) => (
        <mesh key={color} geometry={geometry} receiveShadow>
          <meshStandardMaterial color={color} roughness={0.9} side={THREE.DoubleSide} />
        </mesh>
      ))}
    </group>
  );
}

function InfrastructureObject({
  asset, city, selected, transformMode, onSelect, onTransform,
}: {
  asset: Asset;
  city: City;
  selected: boolean;
  transformMode: TransformMode;
  onSelect: () => void;
  onTransform: (group: THREE.Group) => void;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const anchor = anchorFor(asset, city);
  const signal = asset.kind === 'trafficSignal';
  const object = (
    <group
      ref={groupRef}
      position={[anchor.x, 0, anchor.z]}
      rotation={[0, THREE.MathUtils.degToRad(asset.item.rotation_degrees || 0), 0]}
      scale={[asset.item.scale_x || 1, asset.item.scale_y || 1, asset.item.scale_z || 1]}
      onClick={(event) => { event.stopPropagation(); onSelect(); }}
    >
      {asset.kind === 'intersection' && (
        <>
          <mesh position={[0, 0.1, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <circleGeometry args={[5, 16]} />
            <meshStandardMaterial color={selected ? '#f8fafc' : '#d97706'} />
          </mesh>
          {asset.item.has_signal && <TrafficLight x={0} z={0} />}
        </>
      )}
      {asset.kind === 'facility' && (
        <FacilityModel type={asset.item.facility_type} selected={selected} />
      )}
      {asset.kind === 'utility' && (
        <UtilityModel type={asset.item.asset_type} selected={selected} />
      )}
      {signal && <TrafficLight x={0} z={0} status={asset.item.status} selected={selected} />}
    </group>
  );
  return signal
    ? object
    : selected
      ? <TransformControls mode={transformMode} onMouseUp={() => groupRef.current && onTransform(groupRef.current)}>{object}</TransformControls>
      : object;
}

function TrafficLight({ x, z, status = 'active', selected = false }: { x: number; z: number; status?: string; selected?: boolean }) {
  const lampColor = status === 'offline' ? '#64748b' : status === 'flashing' ? '#fbbf24' : '#22c55e';
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 2.2, 0]} castShadow><cylinderGeometry args={[0.1, 0.13, 4.4, 6]} /><meshStandardMaterial color="#334155" /></mesh>
      <mesh position={[0.32, 4.2, 0]} castShadow><boxGeometry args={[0.5, 1.4, 0.48]} /><meshStandardMaterial color="#111827" /></mesh>
      {[3.75, 4.2, 4.65].map((height, index) => (
        <mesh key={height} position={[0.32, height, 0.25]}>
          <sphereGeometry args={[0.14, 8, 8]} />
          <meshStandardMaterial color={selected ? '#fff' : index === 2 ? lampColor : index === 0 ? '#ef4444' : '#f59e0b'} emissive={index === 2 ? lampColor : '#000'} emissiveIntensity={0.25} />
        </mesh>
      ))}
    </group>
  );
}

function FacilityModel({ type, selected }: { type: string; selected: boolean }) {
  const model = useMemo(() => createFacilityModel(type, selected), [type, selected]);
  useEffect(() => () => disposeProceduralModel(model), [model]);
  return <primitive object={model} />;
}

function UtilityModel({ type, selected }: { type: string; selected: boolean }) {
  return <FacilityModel type={type} selected={selected} />;
}

function Ground({ onClick, size }: { onClick: (point: THREE.Vector3) => void; size: number }) {
  return (
    <group>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.18, 0]}
        receiveShadow
        onClick={(event) => { event.stopPropagation(); onClick(event.point); }}
      >
        <planeGeometry args={[size, size]} />
        <meshStandardMaterial color="#384c3b" roughness={1} />
      </mesh>
      <Grid
        position={[0, -0.12, 0]}
        args={[size, size]}
        cellSize={10}
        cellThickness={0.35}
        cellColor="#51675b"
        sectionSize={100}
        sectionThickness={0.7}
        sectionColor="#8da18f"
        fadeDistance={size * 0.8}
        fadeStrength={1}
        infiniteGrid={false}
      />
    </group>
  );
}

function StreetLights({ roads, city }: { roads: NonNullable<CityInfrastructureData['roads']>; city: City }) {
  const poleRef = useRef<THREE.InstancedMesh>(null);
  const lampRef = useRef<THREE.InstancedMesh>(null);
  const fixtures = useMemo(() => {
    const result: Array<{ x: number; z: number; rotation: number }> = [];
    for (const road of roads) {
      if (road.road_class === 'highway' || road.road_class === 'pedestrian') continue;
      for (const path of linePaths(road.geom)) {
        const projected = path.map(([lng, lat]) => projectToLocal(lng, lat, city.center_lng, city.center_lat));
        let distanceUntilNext = 45;
        for (let index = 1; index < projected.length; index += 1) {
          const first = projected[index - 1];
          const second = projected[index];
          const dx = second.x - first.x;
          const dz = second.z - first.z;
          const length = Math.hypot(dx, dz);
          if (length < 1) continue;
          let travelled = distanceUntilNext;
          while (travelled <= length && result.length < 2400) {
            const ratio = travelled / length;
            const sign = result.length % 2 ? 1 : -1;
            const offset = roadWidthMeters(road) / 2 + 1.8;
            result.push({
              x: first.x + dx * ratio - (dz / length) * offset * sign,
              z: first.z + dz * ratio + (dx / length) * offset * sign,
              rotation: Math.atan2(dx, dz),
            });
            travelled += 90;
          }
          distanceUntilNext = Math.max(0, travelled - length);
        }
      }
    }
    return result;
  }, [roads, city]);
  const poleGeometry = useMemo(() => new THREE.CylinderGeometry(0.07, 0.1, 5, 6), []);
  const lampGeometry = useMemo(() => new THREE.BoxGeometry(0.9, 0.12, 0.25), []);
  const poleMaterial = useMemo(() => new THREE.MeshStandardMaterial({ color: '#39464a', roughness: 0.7 }), []);
  const lampMaterial = useMemo(() => new THREE.MeshStandardMaterial({ color: '#e5d7a2', emissive: '#b8a469', emissiveIntensity: 0.2 }), []);
  useEffect(() => {
    if (!poleRef.current || !lampRef.current) return;
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const rotation = new THREE.Quaternion();
    const scale = new THREE.Vector3(1, 1, 1);
    fixtures.forEach((fixture, index) => {
      position.set(fixture.x, 2.5, fixture.z);
      matrix.compose(position, rotation, scale);
      poleRef.current?.setMatrixAt(index, matrix);
      position.set(fixture.x, 5.05, fixture.z);
      rotation.setFromAxisAngle(new THREE.Vector3(0, 1, 0), fixture.rotation);
      matrix.compose(position, rotation, scale);
      lampRef.current?.setMatrixAt(index, matrix);
    });
    poleRef.current.instanceMatrix.needsUpdate = true;
    lampRef.current.instanceMatrix.needsUpdate = true;
  }, [fixtures]);
  if (!fixtures.length) return null;
  return (
    <>
      <instancedMesh ref={poleRef} args={[poleGeometry, poleMaterial, fixtures.length]} castShadow />
      <instancedMesh ref={lampRef} args={[lampGeometry, lampMaterial, fixtures.length]} castShadow />
    </>
  );
}

function Crosswalks({ roads, city }: { roads: NonNullable<CityInfrastructureData['roads']>; city: City }) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const matrices = useMemo(() => {
    const endpoints = new Map<string, number>();
    for (const road of roads) {
      for (const id of [road.from_intersection_id, road.to_intersection_id]) {
        if (id) endpoints.set(id, (endpoints.get(id) || 0) + 1);
      }
    }
    const result: THREE.Matrix4[] = [];
    const rotation = new THREE.Quaternion();
    for (const road of roads) {
      const path = linePaths(road.geom)[0];
      if (!path || path.length < 2) continue;
      const width = Math.max(1, roadWidthMeters(road) - 1.4);
      const ends = [
        { id: road.from_intersection_id, point: path[0], adjacent: path[1] },
        { id: road.to_intersection_id, point: path[path.length - 1], adjacent: path[path.length - 2] },
      ];
      for (const end of ends) {
        if (!end.id || (endpoints.get(end.id) || 0) < 2) continue;
        const location = projectToLocal(end.point[0], end.point[1], city.center_lng, city.center_lat);
        const next = projectToLocal(end.adjacent[0], end.adjacent[1], city.center_lng, city.center_lat);
        const dx = next.x - location.x;
        const dz = next.z - location.z;
        const length = Math.hypot(dx, dz) || 1;
        const angle = Math.atan2(dx, dz);
        rotation.setFromAxisAngle(new THREE.Vector3(0, 1, 0), angle);
        for (let stripe = -2; stripe <= 2; stripe += 1) {
          const position = new THREE.Vector3(
            location.x + (dx / length) * (4 + stripe * 0.8),
            0.17,
            location.z + (dz / length) * (4 + stripe * 0.8)
          );
          result.push(new THREE.Matrix4().compose(position, rotation, new THREE.Vector3(width, 1, 0.35)));
        }
      }
    }
    return result;
  }, [roads, city]);
  const geometry = useMemo(() => new THREE.BoxGeometry(1, 0.04, 1), []);
  const material = useMemo(() => new THREE.MeshStandardMaterial({ color: '#e9e3ce', roughness: 0.86 }), []);
  useEffect(() => {
    if (!meshRef.current) return;
    matrices.forEach((matrix, index) => meshRef.current?.setMatrixAt(index, matrix));
    meshRef.current.instanceMatrix.needsUpdate = true;
  }, [matrices]);
  return matrices.length
    ? <instancedMesh ref={meshRef} args={[geometry, material, matrices.length]} receiveShadow />
    : null;
}

function CityScene({
  city, infrastructure,   selectedId, constructionMode, placementPoints, transformMode,
  onSelect,   onGroundClick, onTransform, groundSize,
}: {
  city: City;
  infrastructure: CityInfrastructureData;
  selectedId: string;
  constructionMode: boolean;
  placementPoints: LocalPoint[];
  transformMode: TransformMode;
  onSelect: (asset: Asset) => void;
  onGroundClick: (point: THREE.Vector3) => void;
  onTransform: (asset: Asset, group: THREE.Group) => void;
  groundSize: number;
}) {
  const assets = useMemo(() => collectAssets(infrastructure, city), [infrastructure, city]);
  return (
    <>
      <color attach="background" args={['#101923']} />
      <fog attach="fog" args={['#101923', Math.max(groundSize * 0.35, 900), groundSize * 1.1]} />
      <ambientLight intensity={0.8} />
      <hemisphereLight args={['#dbeafe', '#263a31', 0.65]} />
      <directionalLight position={[300, 450, -250]} intensity={2.2} castShadow shadow-mapSize-width={2048} shadow-mapSize-height={2048} />
      <Ground size={groundSize} onClick={(point) => constructionMode && onGroundClick(point)} />
      <RoadSurfaceDetails roads={infrastructure.roads || []} city={city} />
      <StreetLights roads={infrastructure.roads || []} city={city} />
      <Crosswalks roads={infrastructure.roads || []} city={city} />
      {assets.map((asset) => {
        const selected = `${asset.kind}:${asset.item.id}` === selectedId;
        const onTransformDone = (group: THREE.Group) => onTransform(asset, group);
        if (asset.kind === 'building') {
          return <LocalBuilding key={selectedIdFor(asset)} asset={asset} city={city} selected={selected} transformMode={transformMode} onSelect={() => onSelect(asset)} onTransform={onTransformDone} />;
        }
        if (asset.kind === 'road') {
          return <LocalRoad key={selectedIdFor(asset)} asset={asset} city={city} selected={selected} transformMode={transformMode} onSelect={() => onSelect(asset)} onTransform={onTransformDone} />;
        }
        return <InfrastructureObject key={selectedIdFor(asset)} asset={asset} city={city} selected={selected} transformMode={transformMode} onSelect={() => onSelect(asset)} onTransform={onTransformDone} />;
      })}
      {placementPoints.length > 1 && <Line points={placementPoints.map((point) => [point.x, 0.3, point.z])} color="#22d3ee" lineWidth={2} />}
      {placementPoints.map((point, index) => (
        <mesh key={`placement-${index}`} position={[point.x, 0.45, point.z]}>
          <sphereGeometry args={[0.65, 8, 6]} />
          <meshStandardMaterial color="#facc15" emissive="#a16207" emissiveIntensity={0.25} />
        </mesh>
      ))}
      <OrbitControls makeDefault enableDamping dampingFactor={0.08} maxPolarAngle={Math.PI / 2.05} minDistance={8} maxDistance={groundSize * 0.8} target={[0, 0, 0]} />
    </>
  );
}

function selectedIdFor(asset: Asset) {
  return `${asset.kind}:${asset.item.id}`;
}

function formValues(asset: Asset) {
  const item = asset.item;
  return {
    name: item.name || '',
    category: item.category || 'residential',
    floors: item.floors == null ? '' : String(item.floors),
    height: item.height_meters == null ? '' : String(item.height_meters),
    roadType: roadConstructionType(item.road_class),
    roadClass: item.road_class || 'residential',
    lanes: String(item.lanes ?? 2),
    speedLimit: String(item.speed_limit_kmh ?? 50),
    roadCapacity: String(item.capacity_vph ?? 1200),
    roadWidth: String(item.road_width_meters ?? Math.max(3, (item.lanes ?? 2) * 3.2)),
    oneWay: Boolean(item.is_one_way),
    sidewalks: item.sidewalks !== false,
    hasMedian: Boolean(item.has_median),
    surfaceType: item.surface_type || 'asphalt',
    facilityType: item.facility_type || 'hospital',
    facilityScale: String(item.scale_x ?? 1),
    utilityType: item.asset_type || 'electricity_substation',
    status: item.status || 'active',
    capacity: item.capacity == null ? '' : String(item.capacity),
    signalCycle: item.cycle_seconds == null ? '90' : String(item.cycle_seconds),
    intersectionType: item.intersection_type || 'standard',
    hasSignal: Boolean(item.has_signal),
    utilityCapacityValue: String(item.capacity_value ?? 1),
    utilityCapacityUnit: item.capacity_unit || 'MW',
  };
}

function lengthMeters(points: CreatedPoint[]) {
  let length = 0;
  for (let index = 1; index < points.length; index += 1) {
    const first = points[index - 1];
    const second = points[index];
    const a = projectToLocal(first.lng, first.lat, first.lng, first.lat);
    const b = projectToLocal(second.lng, second.lat, first.lng, first.lat);
    length += Math.hypot(a.x - b.x, a.z - b.z);
  }
  return Math.max(1, length);
}

export function CityBuilder3D({
  city,
  infrastructure,
  canEdit = false,
  onCreate,
  onUpdate,
  onDelete,
}: {
  city: City | null;
  infrastructure: CityInfrastructureData | null;
  canEdit?: boolean;
  onCreate?: (payload: CreateInfrastructurePayload) => Promise<void>;
  onUpdate?: (payload: UpdateInfrastructurePayload) => Promise<void>;
  onDelete?: (kind: AssetKind, id: string) => Promise<void>;
}) {
  const [selectedId, setSelectedId] = useState('');
  const [selected, setSelected] = useState<Asset | null>(null);
  const [constructing, setConstructing] = useState(false);
  const [redrawing, setRedrawing] = useState(false);
  const [editorKind, setEditorKind] = useState<EditorKind>('building');
  const [placementPoints, setPlacementPoints] = useState<LocalPoint[]>([]);
  const [form, setForm] = useState({
    name: '', category: 'residential', floors: '4', height: '', roadType: 'local', roadClass: 'residential', lanes: '2',
    speedLimit: '30', roadCapacity: '600', roadWidth: '7', oneWay: false, sidewalks: true, hasMedian: false,
    surfaceType: 'asphalt', facilityType: 'hospital', facilityScale: '1', utilityType: 'electricity_substation',
    status: 'active', capacity: '100', signalCycle: '90', intersectionType: 'standard',
    hasSignal: false, utilityCapacityValue: '1', utilityCapacityUnit: 'MW',
  });
  const [transformMode, setTransformMode] = useState<TransformMode>('translate');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [undoStack, setUndoStack] = useState<TransformRecord[]>([]);
  const [redoStack, setRedoStack] = useState<TransformRecord[]>([]);

  const origin = useMemo(() => city ? { lng: city.center_lng, lat: city.center_lat } : { lng: 0, lat: 0 }, [city]);
  const assets = useMemo(() => city && infrastructure ? collectAssets(infrastructure, city) : [], [city, infrastructure]);
  const sceneSize = useMemo(() => {
    let extent = 100;
    if (city && infrastructure) {
      for (const asset of collectAssets(infrastructure, city)) {
        const point = anchorFor(asset, city);
        extent = Math.max(extent, Math.abs(point.x), Math.abs(point.z));
      }
    }
    return Math.max(300, Math.min(20_000, extent * 2.5));
  }, [city, infrastructure]);
  useEffect(() => {
    if (!selectedId) return;
    const updated = assets.find((asset) => selectedIdFor(asset) === selectedId);
    if (updated) setSelected(updated);
    else {
      setSelected(null);
      setSelectedId('');
    }
  }, [assets, selectedId]);

  const selectAsset = (asset: Asset) => {
    setSelected(asset);
    setSelectedId(selectedIdFor(asset));
    setForm(formValues(asset));
    setConstructing(false);
    setRedrawing(false);
    setPlacementPoints([]);
    setError('');
  };

  const resetEditor = () => {
    setSelected(null);
    setSelectedId('');
    setConstructing(false);
    setRedrawing(false);
    setPlacementPoints([]);
    setError('');
  };

  const handleGroundClick = (point: THREE.Vector3) => {
    if (!constructing && !redrawing) return;
    let local = { x: point.x, z: point.z };
    if (editorKind === 'road' || (redrawing && selected?.kind === 'road')) {
      let nearest = 12;
      for (const asset of assets) {
        if (asset.kind !== 'intersection') continue;
        const intersection = asset.item as NonNullable<CityInfrastructureData['intersections']>[number];
        const candidate = projectToLocal(intersection.lng, intersection.lat, origin.lng, origin.lat);
        const distance = Math.hypot(candidate.x - local.x, candidate.z - local.z);
        if (distance < nearest) {
          nearest = distance;
          local = candidate;
        }
      }
    }
    const minimum = redrawing || editorKind === 'building' || editorKind === 'road' ? 2 : 1;
    setPlacementPoints((points) => {
      if (minimum === 1) return [local];
      return [...points, local];
    });
  };

  const savePlacement = async () => {
    if (!city || !onCreate) return;
    const required = editorKind === 'building' ? 3 : editorKind === 'road' ? 2 : 1;
    if (placementPoints.length < required) {
      setError(editorKind === 'building' ? 'Click at least three points to draw a footprint.' : editorKind === 'road' ? 'Click at least two points to draw a road.' : 'Click the ground to select a location.');
      return;
    }
    const points = placementPoints.map((point) => localToGeographic(point.x, point.z, origin.lng, origin.lat));
    const center = points.reduce((result, point) => ({ lat: result.lat + point.lat / points.length, lng: result.lng + point.lng / points.length }), { lat: 0, lng: 0 });
    const name = form.name.trim() || `New ${editorKind.split(':')[0]}`;
    let payload: CreateInfrastructurePayload;
    if (editorKind === 'building') {
      const ring = [...points, points[0]].map((point) => [point.lng, point.lat]);
      payload = {
        kind: 'building', cityId: city.id, name, category: form.category as BuildingCategory,
        ...(form.floors ? { floors: Number(form.floors) } : {}),
        ...(form.height ? { heightMeters: Number(form.height) } : {}),
        heightIsEstimated: !form.height, footprintIsEstimated: false, estimatedOccupants: 20,
        lat: center.lat, lng: center.lng, footprint: { type: 'Polygon', coordinates: [ring] },
      };
    } else if (editorKind === 'road') {
      payload = {
        kind: 'road', cityId: city.id, name, roadClass: form.roadClass as 'highway' | 'arterial' | 'secondary' | 'residential' | 'service' | 'pedestrian',
        lanes: Number(form.lanes) || 2, speedLimit: Number(form.speedLimit) || 50,
        capacity: Number(form.roadCapacity) || 1200, length: lengthMeters(points), oneWay: form.oneWay, status: 'open',
        roadWidthMeters: Number(form.roadWidth), sidewalks: form.sidewalks, hasMedian: form.hasMedian,
        surfaceType: form.surfaceType as 'asphalt' | 'concrete' | 'pavers' | 'gravel',
        coordinates: points.map((point) => [point.lng, point.lat]),
      };
    } else if (editorKind === 'intersection') {
      payload = { kind: 'intersection', cityId: city.id, name, intersectionType: form.intersectionType as 'standard' | 'roundabout' | 'signalized' | 'highway_junction', hasSignal: form.hasSignal, lat: center.lat, lng: center.lng };
    } else if (editorKind.startsWith('facility:')) {
      const scale = Number(form.facilityScale) || 1;
      payload = { kind: 'facility', cityId: city.id, name, facilityType: form.facilityType as FacilityType, capacity: Number(form.capacity) || 100, radius: 2000, status: 'active', scaleX: scale, scaleY: scale, scaleZ: scale, lat: center.lat, lng: center.lng };
    } else {
      payload = {
        kind: 'utility', cityId: city.id, name, assetType: form.utilityType as UtilityType,
        capacityValue: Number(form.utilityCapacityValue) || 1,
        capacityUnit: form.utilityCapacityUnit as 'MW' | 'kW' | 'MLD' | 'm3_per_day',
        status: 'active', scaleX: Number(form.facilityScale) || 1, scaleY: Number(form.facilityScale) || 1,
        scaleZ: Number(form.facilityScale) || 1, lat: center.lat, lng: center.lng,
      };
    }
    setBusy(true);
    setError('');
    try {
      await onCreate(payload);
      resetEditor();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
    }
  };

  const transformAsset = async (asset: Asset, group: THREE.Group) => {
    if (!city || !onUpdate) return;
    const item = asset.item;
    const rotation = group.rotation.y;
    const scaleX = THREE.MathUtils.clamp(group.scale.x, 0.1, 10);
    const scaleY = THREE.MathUtils.clamp(group.scale.y, 0.1, 10);
    const scaleZ = THREE.MathUtils.clamp(group.scale.z, 0.1, 10);
    const rotationDegrees = ((THREE.MathUtils.radToDeg(rotation) % 360) + 360) % 360;
    const transformPoint = (lng: number, lat: number) => {
      const absolute = projectToLocal(lng, lat, origin.lng, origin.lat);
      const localX = absolute.x - group.position.x;
      const localZ = absolute.z - group.position.z;
      const scaledX = localX * scaleX;
      const scaledZ = localZ * scaleZ;
      const transformedX = scaledX * Math.cos(rotation) + scaledZ * Math.sin(rotation) + group.position.x;
      const transformedZ = -scaledX * Math.sin(rotation) + scaledZ * Math.cos(rotation) + group.position.z;
      return localToGeographic(transformedX, transformedZ, origin.lng, origin.lat);
    };

    let changes: Record<string, unknown>;
    if (asset.kind === 'building') {
      const building = item as NonNullable<CityInfrastructureData['buildings']>[number];
      const footprint = building.footprint || estimateFootprint(building);
      const transformedPolygons = polygonCoordinates(footprint).map((polygon) => polygon.map((ring) => ring.map(([lng, lat]) => {
        const position = transformPoint(lng, lat);
        return [position.lng, position.lat];
      })));
      const geometry: BuildingFootprintGeometry = footprint.type === 'Polygon'
        ? { type: 'Polygon', coordinates: transformedPolygons[0] || [] }
        : { type: 'MultiPolygon', coordinates: transformedPolygons };
      const center = transformPoint(building.lng, building.lat);
      changes = {
        lat: center.lat,
        lng: center.lng,
        footprint: geometry,
        footprintIsEstimated: building.footprint_is_estimated !== false || !building.footprint,
        ...(scaleY !== 1 ? { heightMeters: Math.min(1000, buildingHeight(building).meters * scaleY), heightIsEstimated: true } : {}),
      };
    } else if (asset.kind === 'road') {
      const road = item as NonNullable<CityInfrastructureData['roads']>[number];
      const points = linePaths(road.geom).flatMap((path) => path.map(([lng, lat]) => transformPoint(lng, lat)));
      const coords = points.map((point) => [point.lng, point.lat]);
      changes = { coordinates: coords, length: lengthMeters(points) };
    } else if (asset.kind === 'trafficSignal') {
      setError('Traffic signals are attached to intersections; move the linked intersection instead.');
      return;
    } else {
      const point = localToGeographic(group.position.x, group.position.z, origin.lng, origin.lat);
      changes = {
        lat: point.lat,
        lng: point.lng,
        rotationDegrees,
        scaleX,
        scaleY,
        scaleZ,
      };
    }
    const forward = { kind: asset.kind, id: item.id, changes } as UpdateInfrastructurePayload;
    const anchor = anchorFor(asset, city);
    const prior: Record<string, unknown> = asset.kind === 'building'
      ? {
          lat: item.lat,
          lng: item.lng,
          footprint: item.footprint || estimateFootprint(item as NonNullable<CityInfrastructureData['buildings']>[number]),
          footprintIsEstimated: item.footprint_is_estimated,
          heightMeters: item.height_meters,
          heightIsEstimated: item.height_is_estimated,
        }
      : asset.kind === 'road'
        ? { coordinates: linePaths(item.geom).flatMap((path) => path.map(([lng, lat]) => [lng, lat])), length: item.length_meters }
        : {
            lat: localToGeographic(anchor.x, anchor.z, origin.lng, origin.lat).lat,
            lng: localToGeographic(anchor.x, anchor.z, origin.lng, origin.lat).lng,
            rotationDegrees: item.rotation_degrees || 0,
            scaleX: item.scale_x || 1,
            scaleY: item.scale_y || 1,
            scaleZ: item.scale_z || 1,
          };
    const backward = { kind: asset.kind, id: item.id, changes: prior } as UpdateInfrastructurePayload;
    setBusy(true);
    setError('');
    try {
      await onUpdate(forward);
      group.rotation.set(0, 0, 0);
      group.scale.set(1, 1, 1);
      setUndoStack((stack) => [...stack, { forward, backward }]);
      setRedoStack([]);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
    }
  };

  const saveRoadGeometry = async () => {
    if (!selected || selected.kind !== 'road' || !city || !onUpdate || placementPoints.length < 2) return;
    const road = selected.item as NonNullable<CityInfrastructureData['roads']>[number];
    const points = placementPoints.map((point) => localToGeographic(point.x, point.z, origin.lng, origin.lat));
    const forward: UpdateInfrastructurePayload = {
      kind: 'road',
      id: road.id,
      changes: {
        coordinates: points.map((point) => [point.lng, point.lat]),
        length: lengthMeters(points),
      },
    };
    const originalCoordinates = linePaths(road.geom).flatMap((path) => path.map(([lng, lat]) => [lng, lat]));
    const backward: UpdateInfrastructurePayload = {
      kind: 'road',
      id: road.id,
      changes: { coordinates: originalCoordinates, length: road.length_meters },
    };
    setBusy(true);
    setError('');
    try {
      await onUpdate(forward);
      setUndoStack((stack) => [...stack, { forward, backward }]);
      setRedoStack([]);
      setRedrawing(false);
      setPlacementPoints([]);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
    }
  };

  const saveProperties = async () => {
    if (!selected || !onUpdate) return;
    const item = selected.item;
    const updatedName = form.name.trim();
    let changes: Record<string, unknown> = updatedName
      ? { name: updatedName }
      : selected.kind === 'building' || selected.kind === 'intersection'
        ? { name: null }
        : {};
    if (selected.kind === 'building') {
      changes = { ...changes, category: form.category, floors: form.floors ? Number(form.floors) : undefined, heightMeters: form.height ? Number(form.height) : undefined, heightIsEstimated: !form.height };
    } else if (selected.kind === 'road') {
      changes = {
        ...changes,
        roadClass: form.roadClass,
        lanes: Number(form.lanes),
        speedLimit: Number(form.speedLimit),
        capacity: Number(form.roadCapacity),
        oneWay: form.oneWay,
        roadWidthMeters: Number(form.roadWidth),
        sidewalks: form.sidewalks,
        hasMedian: form.hasMedian,
        surfaceType: form.surfaceType,
      };
    } else if (selected.kind === 'facility') {
      const scale = Number(form.facilityScale) || 1;
      changes = { ...changes, facilityType: form.facilityType, status: form.status, capacity: Number(form.capacity), scaleX: scale, scaleY: scale, scaleZ: scale };
    } else if (selected.kind === 'utility') {
      const scale = Number(form.facilityScale) || 1;
      changes = { ...changes, assetType: form.utilityType, status: form.status, capacityValue: Number(form.utilityCapacityValue), capacityUnit: form.utilityCapacityUnit, scaleX: scale, scaleY: scale, scaleZ: scale };
    } else if (selected.kind === 'intersection') {
      changes = { ...changes, intersectionType: form.intersectionType, hasSignal: form.hasSignal };
    } else if (selected.kind === 'trafficSignal') {
      changes = { cycleSeconds: Number(form.signalCycle), status: form.status };
    }
    const backwardChanges = selected.kind === 'trafficSignal'
      ? { cycleSeconds: item.cycle_seconds, status: item.status }
      : selected.kind === 'building'
        ? { name: item.name, category: item.category, floors: item.floors, heightMeters: item.height_meters, heightIsEstimated: item.height_is_estimated }
        : selected.kind === 'road'
          ? {
              name: item.name, roadClass: item.road_class, lanes: item.lanes, speedLimit: item.speed_limit_kmh,
              capacity: item.capacity_vph, oneWay: item.is_one_way, roadWidthMeters: item.road_width_meters,
              sidewalks: item.sidewalks, hasMedian: item.has_median, surfaceType: item.surface_type,
            }
          : selected.kind === 'facility'
            ? {
                name: item.name, facilityType: item.facility_type, status: item.status, capacity: item.capacity,
                scaleX: item.scale_x, scaleY: item.scale_y, scaleZ: item.scale_z,
              }
            : selected.kind === 'utility'
              ? {
                  name: item.name, assetType: item.asset_type, status: item.status, capacityValue: item.capacity_value,
                  capacityUnit: item.capacity_unit, scaleX: item.scale_x, scaleY: item.scale_y, scaleZ: item.scale_z,
                }
              : { name: item.name, intersectionType: item.intersection_type, hasSignal: item.has_signal };
    const forward = { kind: selected.kind, id: item.id, changes } as UpdateInfrastructurePayload;
    const backward = { kind: selected.kind, id: item.id, changes: backwardChanges } as UpdateInfrastructurePayload;
    setBusy(true);
    setError('');
    try {
      await onUpdate(forward);
      setUndoStack((stack) => [...stack, { forward, backward }]);
      setRedoStack([]);
      setSelected(null);
      setSelectedId('');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
    }
  };

  const runHistory = async (direction: 'undo' | 'redo') => {
    if (!onUpdate) return;
    const source = direction === 'undo' ? undoStack : redoStack;
    if (source.length === 0) return;
    const record = source[source.length - 1];
    setBusy(true);
    setError('');
    try {
      await onUpdate(direction === 'undo' ? record.backward : record.forward);
      if (direction === 'undo') {
        setUndoStack((stack) => stack.slice(0, -1));
        setRedoStack((stack) => [...stack, record]);
      } else {
        setRedoStack((stack) => stack.slice(0, -1));
        setUndoStack((stack) => [...stack, record]);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
    }
  };

  const deleteSelected = async () => {
    if (!selected || !onDelete) return;
    const name = selected.item.name || `this ${selected.kind}`;
    if (!window.confirm(`Delete ${name}? This action cannot be undone.`)) return;
    setBusy(true);
    setError('');
    try {
      await onDelete(selected.kind, selected.item.id);
      resetEditor();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
    }
  };

  if (!city) return <div className="grid h-[min(82vh,900px)] min-h-[560px] place-items-center rounded-xl border border-slate-800 bg-slate-950 text-slate-300">Select a city to open the local 3D editor.</div>;
  const totalAssets = assets.length;
  const canEditCity = canEdit && Boolean(infrastructure);

  return (
    <div className="relative h-[min(82vh,900px)] min-h-[560px] overflow-hidden rounded-xl border border-slate-800 bg-slate-950">
      {infrastructure && (
        <Canvas shadows dpr={[1, 1.75]} frameloop="demand" camera={{ position: [sceneSize * 0.32, sceneSize * 0.36, sceneSize * 0.4], fov: 48, near: 0.1, far: sceneSize * 2.5 }}>
          <CityScene
            city={city}
            infrastructure={infrastructure}
            selectedId={selectedId}
            constructionMode={constructing || redrawing}
            placementPoints={placementPoints}
            transformMode={transformMode}
            onSelect={selectAsset}
            onGroundClick={handleGroundClick}
            onTransform={(asset, group) => void transformAsset(asset, group)}
            groundSize={sceneSize}
          />
        </Canvas>
      )}
      <div className="pointer-events-none absolute left-3 top-3 z-10 rounded-lg border border-slate-700 bg-slate-950/85 px-3 py-2 text-xs text-slate-200">
        <div className="font-semibold">{city.name} · Local 3D city</div>
        <div className="mt-1 text-slate-400">{totalAssets} saved objects · flat ground (elevation unavailable) · local meter coordinates · no map/terrain service</div>
      </div>
      {infrastructure && totalAssets === 0 && (
        <div className="pointer-events-none absolute left-1/2 top-1/2 z-10 -translate-x-1/2 rounded-lg bg-slate-950/85 px-4 py-3 text-sm text-slate-300">
          Ground plane ready · no saved infrastructure is available for this city.
        </div>
      )}
      {infrastructure && (
        <div className="absolute right-3 top-3 z-20 flex flex-col gap-2 rounded-lg border border-slate-700 bg-slate-950/90 p-2 text-xs text-slate-200">
          <span className="px-1 font-semibold">Editor tools</span>
          {(['translate', 'rotate', 'scale'] as const).map((mode) => (
            <button key={mode} type="button" onClick={() => setTransformMode(mode)} aria-pressed={transformMode === mode}
              className={`rounded px-2 py-1 text-left capitalize ${transformMode === mode ? 'bg-cyan-500 text-slate-950' : 'hover:bg-slate-800'}`}>{mode}</button>
          ))}
          <div className="my-1 border-t border-slate-700" />
          <button type="button" onClick={() => void runHistory('undo')} disabled={!canEditCity || !undoStack.length || busy} className={buttonClass}>Undo</button>
          <button type="button" onClick={() => void runHistory('redo')} disabled={!canEditCity || !redoStack.length || busy} className={buttonClass}>Redo</button>
          {canEditCity && !constructing && !selected && (
            <button type="button" onClick={() => { setConstructing(true); setError(''); setPlacementPoints([]); setForm({ ...form, name: '' }); }}
              className="rounded bg-cyan-400 px-2 py-1.5 font-semibold text-slate-950">Build object</button>
          )}
        </div>
      )}
      {canEditCity && constructing && (
        <div className="absolute bottom-3 left-3 z-20 w-[min(350px,calc(100%-24px))] space-y-2 rounded-lg border border-slate-700 bg-slate-950/95 p-3 text-xs text-slate-200 shadow-xl">
          <div className="flex items-center justify-between"><strong className="text-cyan-300">Construction mode</strong><button type="button" onClick={resetEditor} className="text-slate-400">Cancel</button></div>
          <label className="block text-slate-400">Object type
            <select className={inputClass} value={editorKind} onChange={(event) => {
              const value = event.target.value as EditorKind;
              setEditorKind(value);
              if (value.startsWith('facility:')) setForm({ ...form, facilityType: value.slice(9) });
              if (value.startsWith('utility:')) setForm({ ...form, utilityType: value.slice(8) });
              setPlacementPoints([]);
            }}>
              <option value="building">Building footprint</option><option value="road">Road path</option><option value="intersection">Intersection</option>
              {FACILITY_TYPES.map((type) => <option key={type} value={`facility:${type}`}>{type.replaceAll('_', ' ')}</option>)}
              {UTILITY_TYPES.map((type) => <option key={type} value={`utility:${type}`}>{type.replaceAll('_', ' ')}</option>)}
            </select>
          </label>
          <label className="block text-slate-400">Name<input className={inputClass} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
          {editorKind === 'building' && (
            <div className="grid grid-cols-2 gap-2">
              <label>Category<select className={inputClass} value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>{Object.keys(BUILDING_COLORS).map((category) => <option key={category}>{category}</option>)}</select></label>
              <label>Floors<input className={inputClass} type="number" min="1" value={form.floors} onChange={(event) => setForm({ ...form, floors: event.target.value })} /></label>
              <label className="col-span-2">Height in meters, optional<input className={inputClass} type="number" step="0.1" value={form.height} onChange={(event) => setForm({ ...form, height: event.target.value })} placeholder={`Estimated at ${FLOOR_HEIGHT_METERS} m per floor`} /></label>
            </div>
          )}
          {editorKind === 'road' && <>
            <label>Road type<select className={inputClass} value={form.roadType} onChange={(event) => {
              const defaults = ROAD_TYPES.find((type) => type.value === event.target.value) || ROAD_TYPES[0];
              setForm({
                ...form, roadType: defaults.value, roadClass: defaults.roadClass, lanes: String(defaults.lanes),
                speedLimit: String(defaults.speedLimit), roadCapacity: String(defaults.capacity),
                roadWidth: String(defaults.width), oneWay: defaults.oneWay, sidewalks: defaults.sidewalks,
                hasMedian: defaults.hasMedian, surfaceType: defaults.surfaceType,
              });
            }}>{ROAD_TYPES.map((type) => <option key={type.value} value={type.value}>{type.value.replaceAll('_', ' ')}</option>)}</select></label>
            <div className="grid grid-cols-2 gap-2">
              <label>Lanes<input className={inputClass} type="number" min="1" max="12" value={form.lanes} onChange={(event) => setForm({ ...form, lanes: event.target.value })} /></label>
              <label>Width (m)<input className={inputClass} type="number" min="2" max="80" step="0.5" value={form.roadWidth} onChange={(event) => setForm({ ...form, roadWidth: event.target.value })} /></label>
              <label>Speed (km/h)<input className={inputClass} type="number" min="1" max="160" value={form.speedLimit} onChange={(event) => setForm({ ...form, speedLimit: event.target.value })} /></label>
              <label>Capacity/hour<input className={inputClass} type="number" min="1" value={form.roadCapacity} onChange={(event) => setForm({ ...form, roadCapacity: event.target.value })} /></label>
            </div>
            <label className="flex items-center gap-2"><input type="checkbox" checked={form.oneWay} onChange={(event) => setForm({ ...form, oneWay: event.target.checked })} /> One-way</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={form.sidewalks} onChange={(event) => setForm({ ...form, sidewalks: event.target.checked })} /> Sidewalks</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={form.hasMedian} onChange={(event) => setForm({ ...form, hasMedian: event.target.checked })} /> Median</label>
            <label>Surface<select className={inputClass} value={form.surfaceType} onChange={(event) => setForm({ ...form, surfaceType: event.target.value })}>{['asphalt', 'concrete', 'pavers', 'gravel'].map((type) => <option key={type}>{type}</option>)}</select></label>
          </>}
          {editorKind === 'intersection' && <>
            <label>Intersection type<select className={inputClass} value={form.intersectionType} onChange={(event) => setForm({ ...form, intersectionType: event.target.value })}>{['standard', 'roundabout', 'signalized', 'highway_junction'].map((type) => <option key={type}>{type}</option>)}</select></label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={form.hasSignal} onChange={(event) => setForm({ ...form, hasSignal: event.target.checked })} /> Include traffic signal</label>
          </>}
          {(editorKind.startsWith('facility:') || editorKind.startsWith('utility:')) && <label>Model size multiplier<input className={inputClass} type="number" min="0.1" max="10" step="0.1" value={form.facilityScale} onChange={(event) => setForm({ ...form, facilityScale: event.target.value })} /></label>}
          {editorKind.startsWith('facility:') && <label>Capacity<input className={inputClass} type="number" min="0" value={form.capacity} onChange={(event) => setForm({ ...form, capacity: event.target.value })} /></label>}
          {editorKind.startsWith('utility:') && <div className="grid grid-cols-2 gap-2"><label>Capacity<input className={inputClass} type="number" min="0.1" step="0.1" value={form.utilityCapacityValue} onChange={(event) => setForm({ ...form, utilityCapacityValue: event.target.value })} /></label><label>Unit<select className={inputClass} value={form.utilityCapacityUnit} onChange={(event) => setForm({ ...form, utilityCapacityUnit: event.target.value })}>{['MW', 'kW', 'MLD', 'm3_per_day'].map((unit) => <option key={unit}>{unit}</option>)}</select></label></div>}
          <p className="text-cyan-200">{editorKind === 'building' ? 'Click the ground at least 3 times to draw a footprint.' : editorKind === 'road' ? 'Click at least 2 points along the road.' : 'Click the ground to place this object.'}</p>
          <p className="text-slate-400">Placed points: {placementPoints.length}</p>
          <button type="button" disabled={busy || placementPoints.length < (editorKind === 'building' ? 3 : editorKind === 'road' ? 2 : 1)} onClick={() => void savePlacement()}
            className="w-full rounded bg-cyan-400 px-3 py-2 font-semibold text-slate-950 disabled:opacity-40">{busy ? 'Saving…' : 'Save object'}</button>
        </div>
      )}
      {canEditCity && selected && !constructing && (
        <div className="absolute bottom-3 left-3 z-20 max-h-[72%] w-[min(350px,calc(100%-24px))] space-y-2 overflow-y-auto rounded-lg border border-slate-700 bg-slate-950/95 p-3 text-xs text-slate-200 shadow-xl">
          <div className="flex items-center justify-between"><strong className="capitalize text-cyan-300">Inspector · {selected.kind}</strong><button type="button" onClick={resetEditor} className="text-slate-400">Clear</button></div>
          <div className="text-slate-400">Database ID: <span className="break-all text-slate-300">{selected.item.id}</span></div>
          {selected.kind === 'building' && (
            <p className="text-slate-400">Height {buildingHeight(selected.item as NonNullable<CityInfrastructureData['buildings']>[number]).meters.toFixed(1)} m · {buildingHeight(selected.item as NonNullable<CityInfrastructureData['buildings']>[number]).estimated ? 'estimated' : 'recorded'}; footprint {selected.item.footprint_is_estimated === false ? 'imported' : 'estimated'}</p>
          )}
          <label className="block text-slate-400">Name<input className={inputClass} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
          {selected.kind === 'building' && <>
            <label>Category<select className={inputClass} value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>{Object.keys(BUILDING_COLORS).map((category) => <option key={category}>{category}</option>)}</select></label>
            <div className="grid grid-cols-2 gap-2"><label>Floors<input className={inputClass} type="number" min="1" value={form.floors} onChange={(event) => setForm({ ...form, floors: event.target.value })} /></label><label>Height (m)<input className={inputClass} type="number" min="0.1" step="0.1" value={form.height} onChange={(event) => setForm({ ...form, height: event.target.value })} /></label></div>
          </>}
          {selected.kind === 'road' && <>
            <label>Road type<select className={inputClass} value={form.roadType} onChange={(event) => {
              const defaults = ROAD_TYPES.find((type) => type.value === event.target.value) || ROAD_TYPES[0];
              setForm({
                ...form, roadType: defaults.value, roadClass: defaults.roadClass, lanes: String(defaults.lanes),
                speedLimit: String(defaults.speedLimit), roadCapacity: String(defaults.capacity),
                roadWidth: String(defaults.width), oneWay: defaults.oneWay, sidewalks: defaults.sidewalks,
                hasMedian: defaults.hasMedian, surfaceType: defaults.surfaceType,
              });
            }}>{ROAD_TYPES.map((type) => <option key={type.value} value={type.value}>{type.value.replaceAll('_', ' ')}</option>)}</select></label>
            <div className="grid grid-cols-2 gap-2">
              <label>Lanes<input className={inputClass} type="number" min="1" max="12" value={form.lanes} onChange={(event) => setForm({ ...form, lanes: event.target.value })} /></label>
              <label>Width (m)<input className={inputClass} type="number" min="2" max="80" step="0.5" value={form.roadWidth} onChange={(event) => setForm({ ...form, roadWidth: event.target.value })} /></label>
              <label>Speed km/h<input className={inputClass} type="number" min="1" max="160" value={form.speedLimit} onChange={(event) => setForm({ ...form, speedLimit: event.target.value })} /></label>
              <label>Capacity/hour<input className={inputClass} type="number" min="1" value={form.roadCapacity} onChange={(event) => setForm({ ...form, roadCapacity: event.target.value })} /></label>
            </div>
            <label className="flex items-center gap-2"><input type="checkbox" checked={form.oneWay} onChange={(event) => setForm({ ...form, oneWay: event.target.checked })} /> One-way</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={form.sidewalks} onChange={(event) => setForm({ ...form, sidewalks: event.target.checked })} /> Sidewalks</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={form.hasMedian} onChange={(event) => setForm({ ...form, hasMedian: event.target.checked })} /> Median</label>
            <label>Surface<select className={inputClass} value={form.surfaceType} onChange={(event) => setForm({ ...form, surfaceType: event.target.value })}>{['asphalt', 'concrete', 'pavers', 'gravel'].map((type) => <option key={type}>{type}</option>)}</select></label>
            {!redrawing ? (
              <button type="button" onClick={() => { setRedrawing(true); setPlacementPoints([]); setError(''); }}
                className="w-full rounded border border-cyan-700 px-2 py-1.5 text-cyan-200">Reshape road path</button>
            ) : (
              <div className="space-y-2 rounded border border-cyan-900 p-2">
                <p>Click ground points for the new path ({placementPoints.length} selected).</p>
                <div className="flex gap-2">
                  <button type="button" disabled={busy || placementPoints.length < 2} onClick={() => void saveRoadGeometry()} className="flex-1 rounded bg-cyan-400 px-2 py-1.5 font-semibold text-slate-950 disabled:opacity-40">Save road path</button>
                  <button type="button" onClick={() => { setRedrawing(false); setPlacementPoints([]); }} className={buttonClass}>Cancel</button>
                </div>
              </div>
            )}
          </>}
          {selected.kind === 'intersection' && <>
            <label>Type<select className={inputClass} value={form.intersectionType} onChange={(event) => setForm({ ...form, intersectionType: event.target.value })}>{['standard', 'roundabout', 'signalized', 'highway_junction'].map((type) => <option key={type}>{type}</option>)}</select></label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={form.hasSignal} onChange={(event) => setForm({ ...form, hasSignal: event.target.checked })} /> Has traffic signal</label>
          </>}
          {selected.kind === 'facility' && <>
            <label>Facility type<select className={inputClass} value={form.facilityType} onChange={(event) => setForm({ ...form, facilityType: event.target.value })}>{FACILITY_TYPES.map((type) => <option key={type}>{type}</option>)}</select></label>
            <label>Status<select className={inputClass} value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}>{['active', 'planned', 'inactive'].map((status) => <option key={status}>{status}</option>)}</select></label>
            <label>Capacity<input className={inputClass} type="number" value={form.capacity} onChange={(event) => setForm({ ...form, capacity: event.target.value })} /></label>
            <label>Model size multiplier<input className={inputClass} type="number" min="0.1" max="10" step="0.1" value={form.facilityScale} onChange={(event) => setForm({ ...form, facilityScale: event.target.value })} /></label>
          </>}
          {selected.kind === 'utility' && <>
            <label>Asset type<select className={inputClass} value={form.utilityType} onChange={(event) => setForm({ ...form, utilityType: event.target.value })}>{UTILITY_TYPES.map((type) => <option key={type}>{type}</option>)}</select></label>
            <label>Status<select className={inputClass} value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}>{['active', 'maintenance', 'overloaded', 'planned'].map((status) => <option key={status}>{status}</option>)}</select></label>
            <div className="grid grid-cols-2 gap-2"><label>Capacity<input className={inputClass} type="number" min="0.1" step="0.1" value={form.utilityCapacityValue} onChange={(event) => setForm({ ...form, utilityCapacityValue: event.target.value })} /></label><label>Unit<select className={inputClass} value={form.utilityCapacityUnit} onChange={(event) => setForm({ ...form, utilityCapacityUnit: event.target.value })}>{['MW', 'kW', 'MLD', 'm3_per_day'].map((unit) => <option key={unit}>{unit}</option>)}</select></label></div>
            <label>Model size multiplier<input className={inputClass} type="number" min="0.1" max="10" step="0.1" value={form.facilityScale} onChange={(event) => setForm({ ...form, facilityScale: event.target.value })} /></label>
          </>}
          {selected.kind === 'trafficSignal' && <>
            <label>Status<select className={inputClass} value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}>{['active', 'flashing', 'offline'].map((status) => <option key={status}>{status}</option>)}</select></label>
            <label>Cycle seconds<input className={inputClass} type="number" min="20" max="300" value={form.signalCycle} onChange={(event) => setForm({ ...form, signalCycle: event.target.value })} /></label>
            <p className="text-slate-400">Signal location is attached to its intersection; move that intersection to reposition it.</p>
          </>}
          {selected.kind !== 'intersection' && selected.kind !== 'trafficSignal' && (
            <div className="flex gap-2">
              {(['translate', 'rotate', 'scale'] as const).map((mode) => <button key={mode} type="button" onClick={() => setTransformMode(mode)} aria-pressed={transformMode === mode} className={`flex-1 rounded px-2 py-1 capitalize ${transformMode === mode ? 'bg-cyan-500 text-slate-950' : 'border border-slate-700'}`}>{mode}</button>)}
            </div>
          )}
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={() => void saveProperties()} className="flex-1 rounded bg-cyan-400 px-2 py-1.5 font-semibold text-slate-950">Save properties</button>
            {onDelete && <button type="button" disabled={busy} onClick={() => void deleteSelected()} className="rounded border border-red-800 px-2 py-1.5 text-red-300">Delete</button>}
          </div>
        </div>
      )}
      {!canEdit && infrastructure && <div className="absolute bottom-3 left-3 z-10 rounded bg-slate-950/85 px-3 py-2 text-xs text-slate-300">Read-only city · city write permission is required to edit.</div>}
      {error && <div role="alert" className="absolute bottom-3 right-3 z-30 max-w-sm rounded border border-red-800 bg-slate-950 p-3 text-sm text-red-200">{error}</div>}
      {!infrastructure && <div role="status" className="absolute inset-0 z-30 grid place-items-center bg-slate-950/80 text-slate-200">Loading saved city geometry…</div>}
    </div>
  );
}
