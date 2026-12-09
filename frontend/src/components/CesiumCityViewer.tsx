import { useEffect, useRef, useState } from 'react';
import * as Cesium from 'cesium';
import 'cesium/Build/Cesium/Widgets/widgets.css';
import type { City } from '../types/city';

const DEFAULT_MAP_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ESRI_IMAGERY_URL =
  'https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const ESRI_IMAGERY_CREDIT =
  '<a href="https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer" target="_blank" rel="noopener noreferrer">Source: Esri, Vantor, Earthstar Geographics, and the GIS User Community</a>';
const OSM_IMAGERY_CREDIT =
  '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>';
const CESIUMJS_CREDIT =
  '<a href="https://cesium.com/platform/cesiumjs/" target="_blank" rel="noopener noreferrer">CesiumJS</a>';
const FLOOR_HEIGHT_METERS = (() => {
  const configured = import.meta.env.VITE_BUILDING_FLOOR_HEIGHT_METERS;
  if (!configured) return 3.4;
  const meters = Number(configured);
  if (!Number.isFinite(meters) || meters <= 0) {
    throw new Error('VITE_BUILDING_FLOOR_HEIGHT_METERS must be a positive number.');
  }
  return meters;
})();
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
  }>;
  intersections?: Array<{
    id: string;
    name: string | null;
    lat: number;
    lng: number;
    intersection_type?: string;
    has_signal?: boolean;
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
  }>;
  utilities?: Array<{
    id: string;
    name: string;
    asset_type: string;
    lat: number;
    lng: number;
    status?: string;
  }>;
  signals?: Array<{
    id: string;
    intersection_id: string;
    status?: 'active' | 'flashing' | 'offline';
    cycle_seconds?: number;
  }>;
}

interface RoadGeometry {
  type: string;
  coordinates: unknown;
}

type CreatedPoint = { lat: number; lng: number };
type BuildingCategory = 'residential' | 'commercial' | 'industrial' | 'public' | 'mixed';
type FacilityType = 'hospital' | 'school' | 'fire_station' | 'police_station' | 'park' | 'parking' | 'transit_stop';
type UtilityType = 'electricity_substation' | 'water_treatment' | 'water_reservoir' | 'solar_plant' | 'pump_station';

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
      roadClass: 'highway' | 'arterial' | 'secondary' | 'residential' | 'service';
      lanes: number;
      speedLimit: number;
      capacity: number;
      length: number;
      oneWay: boolean;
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
      lat: number;
      lng: number;
    };

export type UpdateInfrastructurePayload =
  | { kind: 'building'; id: string; changes: Record<string, unknown> }
  | { kind: 'road'; id: string; changes: Record<string, unknown> }
  | { kind: 'intersection'; id: string; changes: Record<string, unknown> }
  | { kind: 'facility'; id: string; changes: Record<string, unknown> }
  | { kind: 'utility'; id: string; changes: Record<string, unknown> };

type EditableAsset =
  | { kind: 'building'; item: NonNullable<CityInfrastructureData['buildings']>[number] }
  | { kind: 'road'; item: NonNullable<CityInfrastructureData['roads']>[number] }
  | { kind: 'intersection'; item: NonNullable<CityInfrastructureData['intersections']>[number] }
  | { kind: 'facility'; item: NonNullable<CityInfrastructureData['facilities']>[number] }
  | { kind: 'utility'; item: NonNullable<CityInfrastructureData['utilities']>[number] };

type EditorKind = 'building' | 'road' | 'intersection' | `facility:${FacilityType}` | `utility:${UtilityType}`;
type EditorMode = 'place' | 'move' | null;
type PolygonPart = number[][][];

type LayerStatus = 'loading' | 'ready' | 'warning' | 'error';
const FACILITY_TYPES: FacilityType[] = ['hospital', 'school', 'fire_station', 'police_station', 'park', 'parking', 'transit_stop'];
const UTILITY_TYPES: UtilityType[] = ['electricity_substation', 'water_treatment', 'water_reservoir', 'solar_plant', 'pump_station'];

function getIonToken() {
  return import.meta.env.VITE_CESIUM_ION_TOKEN?.trim() || '';
}

function getMapTileUrl() {
  return import.meta.env.VITE_MAP_TILE_URL?.trim() || DEFAULT_MAP_TILE_URL;
}

function getErrorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(/([?&](?:access_token|token|key)=)[^&\s]+/gi, '$1[redacted]');
}

function isPosition(value: unknown): value is number[] {
  return (
    Array.isArray(value) &&
    value.length >= 2 &&
    typeof value[0] === 'number' &&
    Number.isFinite(value[0]) &&
    typeof value[1] === 'number' &&
    Number.isFinite(value[1])
  );
}

function linePaths(geometry: RoadGeometry | null | undefined) {
  if (!geometry || typeof geometry !== 'object') return [];
  const coordinates = geometry.coordinates;
  const paths =
    geometry.type === 'LineString'
      ? [coordinates]
      : geometry.type === 'MultiLineString'
        ? coordinates
        : [];
  if (!Array.isArray(paths)) return [];
  return paths
    .filter((path): path is unknown[] => Array.isArray(path))
    .map((path) => path.filter(isPosition))
    .filter((path) => path.length >= 2);
}

function polygonParts(geometry: BuildingFootprintGeometry | null | undefined): PolygonPart[] {
  if (!geometry || !Array.isArray(geometry.coordinates)) return [];
  const polygons = geometry.type === 'Polygon'
    ? [geometry.coordinates]
    : geometry.type === 'MultiPolygon'
      ? geometry.coordinates
      : [];
  return polygons.flatMap((polygon) => {
    if (!Array.isArray(polygon)) return [];
    const rings = polygon
      .filter((ring): ring is unknown[] => Array.isArray(ring))
      .map((ring) => ring.filter(isPosition).map((position) => [position[0], position[1]]))
      .filter((ring) => ring.length >= 4);
    return rings.length > 0 ? [rings] : [];
  });
}

function estimatedFootprint(building: NonNullable<CityInfrastructureData['buildings']>[number]): BuildingFootprintGeometry {
  const category = building.category || 'residential';
  const sizes: Record<string, [number, number]> = {
    residential: [14, 18],
    commercial: [22, 30],
    industrial: [36, 24],
    public: [28, 22],
    mixed: [20, 26],
  };
  const [baseWidth, baseDepth] = sizes[category] || sizes.residential;
  const stableHash = [...building.id].reduce((hash, character) => (hash * 31 + character.charCodeAt(0)) >>> 0, 7);
  const width = baseWidth * (0.8 + (stableHash % 41) / 100);
  const depth = baseDepth * (0.8 + ((stableHash >>> 5) % 41) / 100);
  const angle = ((stableHash >>> 10) % 180) * Math.PI / 180;
  const lat = building.lat;
  const lng = building.lng;
  const ring = [
    [-width / 2, -depth / 2],
    [width / 2, -depth / 2],
    [width / 2, depth / 2],
    [-width / 2, depth / 2],
    [-width / 2, -depth / 2],
  ].map(([x, y]) => {
    const rotatedX = x * Math.cos(angle) - y * Math.sin(angle);
    const rotatedY = x * Math.sin(angle) + y * Math.cos(angle);
    return [
      lng + rotatedX / (111_320 * Math.cos(lat * Math.PI / 180)),
      lat + rotatedY / 110_540,
    ];
  });
  return { type: 'Polygon', coordinates: [ring] };
}

function buildingFootprint(
  building: NonNullable<CityInfrastructureData['buildings']>[number]
): BuildingFootprintGeometry {
  return polygonParts(building.footprint).length > 0
    ? building.footprint!
    : estimatedFootprint(building);
}

function assetCoordinates(asset: EditableAsset): CreatedPoint | null {
  if (asset.kind === 'building' || asset.kind === 'intersection' || asset.kind === 'facility' || asset.kind === 'utility') {
    return { lat: asset.item.lat, lng: asset.item.lng };
  }
  const firstPath = linePaths(asset.item.geom)[0];
  if (!firstPath?.length) return null;
  const position = firstPath[Math.floor(firstPath.length / 2)];
  return { lat: position[1], lng: position[0] };
}

function translatedFootprint(geometry: BuildingFootprintGeometry, deltaLng: number, deltaLat: number): BuildingFootprintGeometry {
  const translateRing = (ring: unknown) =>
    Array.isArray(ring)
      ? ring.filter(isPosition).map(([lng, lat, ...rest]) => [
          Number((lng + deltaLng).toFixed(8)),
          Number((lat + deltaLat).toFixed(8)),
          ...rest,
        ])
      : [];
  if (geometry.type === 'Polygon') {
    return {
      type: 'Polygon',
      coordinates: Array.isArray(geometry.coordinates) ? geometry.coordinates.map(translateRing) : [],
    };
  }
  return {
    type: 'MultiPolygon',
    coordinates: Array.isArray(geometry.coordinates)
      ? geometry.coordinates.map((polygon) => Array.isArray(polygon) ? polygon.map(translateRing) : [])
      : [],
  };
}

const MARKER_IMAGES: Record<string, string> = {
  hospital: '<circle cx="20" cy="20" r="18" fill="#dc2626" stroke="#fff" stroke-width="2"/><path d="M17 8h6v9h9v6h-9v9h-6v-9H8v-6h9z" fill="#fff"/>',
  school: '<path d="M4 16 20 5l16 11v17H4z" fill="#2563eb" stroke="#fff" stroke-width="2"/><path d="M15 22h10v11H15zM9 19h4v4H9zM27 19h4v4h-4z" fill="#bfdbfe"/>',
  fire_station: '<path d="M20 3C8 14 8 21 10 29a11 11 0 0 0 20 0c2-7-2-14-8-20 1 7-2 9-4 11 1-7-1-12-3-17z" fill="#ea580c" stroke="#fff" stroke-width="2"/><path d="M20 22c-5 5-4 9 0 10 4-1 5-5 0-10z" fill="#fde68a"/>',
  police_station: '<path d="M20 3 35 9v10c0 10-7 16-15 19C12 35 5 29 5 19V9z" fill="#1d4ed8" stroke="#fff" stroke-width="2"/><path d="M20 11v16M12 19h16" stroke="#fff" stroke-width="4"/>',
  park: '<circle cx="20" cy="20" r="18" fill="#15803d" stroke="#fff" stroke-width="2"/><path d="m20 6 9 13h-6l6 8H11l6-8h-6zM18 27h4v8h-4z" fill="#bbf7d0"/>',
  parking: '<circle cx="20" cy="20" r="18" fill="#0891b2" stroke="#fff" stroke-width="2"/><path d="M15 8h7c7 0 10 4 10 9s-3 9-10 9h-2v7h-5zm5 5v8h2c3 0 5-1 5-4s-2-4-5-4z" fill="#fff"/>',
  transit_stop: '<rect x="5" y="5" width="30" height="30" rx="8" fill="#7c3aed" stroke="#fff" stroke-width="2"/><path d="M10 12a3 3 0 0 1 3-3h14a3 3 0 0 1 3 3v15H10z" fill="#fff"/><path d="M13 13h14v8H13zM14 30h2M24 30h2" stroke="#7c3aed" stroke-width="2"/>',
  electricity_substation: '<path d="M24 2 9 22h9l-2 16 15-22h-9z" fill="#eab308" stroke="#fff" stroke-width="2"/>',
  water_treatment: '<path d="M20 3C16 11 7 19 7 26a13 13 0 0 0 26 0C33 19 24 11 20 3z" fill="#0284c7" stroke="#fff" stroke-width="2"/><path d="M13 27h14M16 32h8" stroke="#bae6fd" stroke-width="2"/>',
  water_reservoir: '<path d="M6 14 20 6l14 8v20H6z" fill="#0369a1" stroke="#fff" stroke-width="2"/><path d="M8 23c4-3 7 3 12 0s8 3 12 0" fill="none" stroke="#bae6fd" stroke-width="3"/>',
  solar_plant: '<circle cx="20" cy="12" r="7" fill="#f97316" stroke="#fff" stroke-width="2"/><path d="m5 21 30 0-4 14H9zM10 26h20M8 31h24M15 21l-1 14M25 21l1 14" fill="#1d4ed8" stroke="#fff" stroke-width="2"/>',
  pump_station: '<path d="M5 34V14l15-9 15 9v20z" fill="#6d28d9" stroke="#fff" stroke-width="2"/><path d="M15 34V22h10v12M10 17h4M26 17h4" stroke="#ddd6fe" stroke-width="3"/>',
  intersection: '<circle cx="20" cy="20" r="16" fill="#d97706" stroke="#fff" stroke-width="3"/><path d="M12 20h16M20 12v16" stroke="#fff" stroke-width="4"/>',
  signal_active: '<rect x="10" y="3" width="20" height="34" rx="7" fill="#111827" stroke="#fff" stroke-width="2"/><circle cx="20" cy="11" r="4" fill="#ef4444"/><circle cx="20" cy="20" r="4" fill="#f59e0b"/><circle cx="20" cy="29" r="4" fill="#22c55e"/>',
  signal_flashing: '<rect x="10" y="3" width="20" height="34" rx="7" fill="#111827" stroke="#fff" stroke-width="2"/><circle cx="20" cy="20" r="6" fill="#f59e0b"/>',
  signal_offline: '<rect x="10" y="3" width="20" height="34" rx="7" fill="#374151" stroke="#d1d5db" stroke-width="2"/><circle cx="20" cy="20" r="6" fill="#9ca3af"/>',
};

function markerImage(kind: string) {
  const content = MARKER_IMAGES[kind] || MARKER_IMAGES.intersection;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40">${content}</svg>`
  )}`;
}

function getBuildingHeight(building: NonNullable<CityInfrastructureData['buildings']>[number]) {
  if (typeof building.height_meters === 'number' && Number.isFinite(building.height_meters) && building.height_meters > 0) {
    return {
      meters: building.height_meters,
      estimated: building.height_is_estimated !== false,
    };
  }
  if (typeof building.floors === 'number' && Number.isFinite(building.floors) && building.floors > 0) {
    return { meters: building.floors * FLOOR_HEIGHT_METERS, estimated: true };
  }
  return {
    meters: CATEGORY_HEIGHT_METERS[building.category || 'residential'] || CATEGORY_HEIGHT_METERS.residential,
    estimated: true,
  };
}

export function CesiumCityViewer({
  city,
  infrastructure,
  canEdit = false,
  onCreate,
  onUpdate,
}: {
  city: City | null;
  infrastructure: CityInfrastructureData | null;
  canEdit?: boolean;
  onCreate?: (payload: CreateInfrastructurePayload) => Promise<void>;
  onUpdate?: (payload: UpdateInfrastructurePayload) => Promise<void>;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<Cesium.Viewer | null>(null);
  const activeImagerySourceRef = useRef<'ion' | 'osm' | 'esri' | 'none'>('none');
  const assetRegistryRef = useRef(new Map<string, EditableAsset>());
  const previewEntitiesRef = useRef<Cesium.Entity[]>([]);
  const cameraInitializedCityRef = useRef<string | null>(null);
  const [viewer, setViewer] = useState<Cesium.Viewer | null>(null);
  const [viewerError, setViewerError] = useState('');
  const [imagerySource, setImagerySource] = useState<'auto' | 'osm' | 'esri' | 'none'>('auto');
  const [imageryStatus, setImageryStatus] = useState<LayerStatus>('loading');
  const [imageryMessage, setImageryMessage] = useState('');
  const [imageryAttempt, setImageryAttempt] = useState(0);
  const [terrainStatus, setTerrainStatus] = useState<LayerStatus>('loading');
  const [terrainMessage, setTerrainMessage] = useState('');
  const [terrainAttempt, setTerrainAttempt] = useState(0);
  const [editorKind, setEditorKind] = useState<EditorKind>('building');
  const [editorMode, setEditorMode] = useState<EditorMode>(null);
  const [placementPoints, setPlacementPoints] = useState<CreatedPoint[]>([]);
  const [previewPoint, setPreviewPoint] = useState<CreatedPoint | null>(null);
  const [selectedAsset, setSelectedAsset] = useState<EditableAsset | null>(null);
  const [editing, setEditing] = useState(false);
  const [editorBusy, setEditorBusy] = useState(false);
  const [editorError, setEditorError] = useState('');
  const [assetName, setAssetName] = useState('');
  const [assetCategory, setAssetCategory] = useState<string>('residential');
  const [buildingFloors, setBuildingFloors] = useState('4');
  const [buildingHeight, setBuildingHeight] = useState('');
  const [heightIsEstimated, setHeightIsEstimated] = useState(true);
  const [buildingFootprintIsEstimated, setBuildingFootprintIsEstimated] = useState(true);
  const [facilityType, setFacilityType] = useState<FacilityType>('hospital');
  const [utilityType, setUtilityType] = useState<UtilityType>('electricity_substation');
  const [intersectionType, setIntersectionType] = useState<'standard' | 'roundabout' | 'signalized' | 'highway_junction'>('standard');
  const [roadClass, setRoadClass] = useState<'highway' | 'arterial' | 'secondary' | 'residential' | 'service'>('secondary');
  const [facilityStatus, setFacilityStatus] = useState<'active' | 'planned' | 'inactive'>('active');
  const [utilityStatus, setUtilityStatus] = useState<'active' | 'maintenance' | 'overloaded' | 'planned'>('active');
  const [intersectionHasSignal, setIntersectionHasSignal] = useState(false);
  const [layersVisible, setLayersVisible] = useState({
    buildings: true,
    roads: true,
    intersections: true,
    facilities: true,
    utilities: true,
    signals: true,
  });
  const mayEditCity = Boolean(canEdit && city?.city_type === 'virtual');

  const populateAssetForm = (asset: EditableAsset) => {
    setAssetName(asset.item.name || '');
    if (asset.kind === 'building') {
      setAssetCategory(asset.item.category || 'residential');
      setBuildingFloors(asset.item.floors == null ? '' : String(asset.item.floors));
      setBuildingHeight(asset.item.height_meters == null ? '' : String(asset.item.height_meters));
      setHeightIsEstimated(asset.item.height_is_estimated !== false);
      setBuildingFootprintIsEstimated(asset.item.footprint_is_estimated !== false || !asset.item.footprint);
    } else if (asset.kind === 'facility') {
      setFacilityType(asset.item.facility_type as FacilityType);
      setFacilityStatus((asset.item.status || 'active') as typeof facilityStatus);
    } else if (asset.kind === 'utility') {
      setUtilityType(asset.item.asset_type as UtilityType);
      setUtilityStatus((asset.item.status || 'active') as typeof utilityStatus);
    } else if (asset.kind === 'intersection') {
      setIntersectionType((asset.item.intersection_type || 'standard') as typeof intersectionType);
      setIntersectionHasSignal(Boolean(asset.item.has_signal));
    } else {
      setRoadClass((asset.item.road_class || 'secondary') as typeof roadClass);
    }
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let active = true;
    let instance: Cesium.Viewer | null = null;
    const hasSize = () => {
      const { width, height } = container.getBoundingClientRect();
      return width > 0 && height > 0;
    };
    const initialize = () => {
      if (!active || instance || !hasSize()) return;
      try {
        if (!getIonToken()) {
          Cesium.CreditDisplay.cesiumCredit = new Cesium.Credit(CESIUMJS_CREDIT, true);
        }
        instance = new Cesium.Viewer(container, {
          animation: false,
          timeline: false,
          baseLayerPicker: false,
          baseLayer: false,
          terrainProvider: new Cesium.EllipsoidTerrainProvider(),
          showRenderLoopErrors: false,
          geocoder: false,
          sceneModePicker: true,
          navigationHelpButton: false,
        });
        viewerRef.current = instance;
        setViewer(instance);
      } catch (error) {
        const detail = getErrorMessage(error);
        console.error('[3D Digital Twin] Viewer initialization failed:', detail);
        setViewerError(`The 3D viewer could not be initialized: ${detail}`);
      }
    };

    let resizeObserver: ResizeObserver | undefined;
    const resize = () => {
      if (!instance || instance.isDestroyed() || !hasSize()) {
        initialize();
        return;
      }
      instance.resize();
      instance.scene.requestRender();
    };

    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(resize);
      resizeObserver.observe(container);
    } else {
      window.addEventListener('resize', resize);
    }
    initialize();

    return () => {
      active = false;
      resizeObserver?.disconnect();
      window.removeEventListener('resize', resize);
      if (instance && !instance.isDestroyed()) instance.destroy();
      if (viewerRef.current === instance) viewerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return;
    const removeRenderErrorListener = viewer.scene.renderError.addEventListener(
      (_scene: Cesium.Scene, error: unknown) => {
        const detail = getErrorMessage(error);
        console.error('[3D Digital Twin] Scene rendering failed:', detail);
        if (/InvalidStateError|could not be decoded|decode/i.test(detail)) {
          const currentSource = activeImagerySourceRef.current;
          if (currentSource !== 'none') {
            const nextSource = currentSource === 'ion' ? 'osm' : currentSource === 'osm' ? 'esri' : 'none';
            setImageryMessage(
              nextSource === 'none'
                ? `Imagery failed to decode and has been disabled. The 3D city data remains available. ${detail}`
                : `Imagery failed to decode; switching to ${nextSource === 'osm' ? 'OpenStreetMap' : 'Esri'} imagery. ${detail}`
            );
            setImageryStatus(nextSource === 'none' ? 'error' : 'warning');
            setImagerySource(nextSource);
            return;
          }
        }
        setViewerError(`The 3D scene could not be rendered: ${detail}`);
      }
    );
    return () => removeRenderErrorListener();
  }, [viewer]);

  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return;
    let active = true;
    let imageryLayer: Cesium.ImageryLayer | undefined;
    let removeProviderErrorListener: (() => void) | undefined;
    let providerErrorReported = false;
    const ionToken = getIonToken();

    const reportProviderError = (source: 'ion' | 'osm' | 'esri', error: unknown) => {
      if (!active || providerErrorReported) return;
      providerErrorReported = true;
      const detail = getErrorMessage(error);
      console.error('[3D Digital Twin] Imagery tile failed:', detail);
      if (imageryLayer && !viewer.isDestroyed()) {
        viewer.imageryLayers.remove(imageryLayer, true);
        imageryLayer = undefined;
      }
      activeImagerySourceRef.current = 'none';
      const nextSource = source === 'ion' ? 'osm' : source === 'osm' ? 'esri' : 'none';
      setImageryStatus(nextSource === 'none' ? 'error' : 'warning');
      setImageryMessage(
        nextSource === 'none'
          ? `Imagery tiles failed to load and imagery has been disabled. The 3D city data remains available. ${detail}`
          : `Imagery tiles failed to load; switching to ${nextSource === 'osm' ? 'OpenStreetMap' : 'Esri'} imagery. ${detail}`
      );
      setImagerySource(nextSource);
    };

    const verifyProviderImage = async (provider: Cesium.ImageryProvider) => {
      const image = await provider.requestImage(0, 0, 0);
      if (!image) throw new Error('The imagery provider did not return a tile image.');
    };

    const loadImagery = async () => {
      if (imagerySource === 'none') {
        activeImagerySourceRef.current = 'none';
        viewer.useDefaultRenderLoop = true;
        viewer.scene.requestRender();
        return;
      }
      setImageryStatus('loading');
      setImageryMessage('');
      const candidates: Array<{
        source: 'ion' | 'osm' | 'esri';
        create: () => Promise<Cesium.ImageryProvider> | Cesium.ImageryProvider;
      }> = [];

      if (imagerySource === 'auto' && ionToken) {
        candidates.push({
          source: 'ion',
          create: () => Cesium.IonImageryProvider.fromAssetId(2, { accessToken: ionToken }),
        });
      }
      if (imagerySource === 'auto' || imagerySource === 'osm') {
        candidates.push({
          source: 'osm',
          create: () => new Cesium.UrlTemplateImageryProvider({
            url: getMapTileUrl(),
            credit: new Cesium.Credit(OSM_IMAGERY_CREDIT, true),
            maximumLevel: 19,
          }),
        });
      }
      if (imagerySource === 'auto' || imagerySource === 'esri') {
        candidates.push({
          source: 'esri',
          create: () => new Cesium.UrlTemplateImageryProvider({
            url: ESRI_IMAGERY_URL,
            credit: new Cesium.Credit(ESRI_IMAGERY_CREDIT, true),
            maximumLevel: 19,
          }),
        });
      }

      let provider: Cesium.ImageryProvider | undefined;
      let providerSource: 'ion' | 'osm' | 'esri' | undefined;
      let previousFailure: unknown;
      for (const candidate of candidates) {
        try {
          const candidateProvider = await candidate.create();
          await verifyProviderImage(candidateProvider);
          provider = candidateProvider;
          providerSource = candidate.source;
          break;
        } catch (error) {
          previousFailure = error;
          console.warn(
            `[3D Digital Twin] ${candidate.source} imagery unavailable; trying the next provider:`,
            getErrorMessage(error)
          );
        }
      }

      if (!active || viewer.isDestroyed()) return;
      if (!provider || !providerSource) {
        activeImagerySourceRef.current = 'none';
        const detail = previousFailure ? getErrorMessage(previousFailure) : 'No imagery provider is configured.';
        console.error('[3D Digital Twin] All imagery providers failed:', detail);
        setImageryStatus('error');
        setImageryMessage(`Imagery could not be loaded. The 3D city data remains available. ${detail}`);
        viewer.useDefaultRenderLoop = true;
        viewer.scene.requestRender();
        return;
      }
      imageryLayer = viewer.imageryLayers.addImageryProvider(provider);
      activeImagerySourceRef.current = providerSource;
      removeProviderErrorListener = provider.errorEvent.addEventListener((error: unknown) =>
        reportProviderError(providerSource, error)
      );
      viewer.scene.requestRender();
      viewer.useDefaultRenderLoop = true;

      if (providerSource !== 'ion') {
        setImageryStatus('warning');
        setImageryMessage(providerSource === 'osm' && !ionToken
          ? 'VITE_CESIUM_ION_TOKEN is not configured; the configured OpenStreetMap tiles are being used.'
          : `${providerSource === 'osm' ? 'Cesium Ion imagery failed; the configured OpenStreetMap tiles are being used.' : 'OpenStreetMap imagery failed; Esri World Imagery is being used.'}`);
      } else {
        setImageryStatus('ready');
      }
    };

    void loadImagery();
    return () => {
      active = false;
      removeProviderErrorListener?.();
      if (imageryLayer && !viewer.isDestroyed()) viewer.imageryLayers.remove(imageryLayer, true);
      if (activeImagerySourceRef.current === imagerySource) activeImagerySourceRef.current = 'none';
    };
  }, [viewer, imageryAttempt, imagerySource]);

  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return;
    let active = true;
    let removeTerrainErrorListener: (() => void) | undefined;
    const ionToken = getIonToken();
    const ellipsoid = new Cesium.EllipsoidTerrainProvider();
    viewer.terrainProvider = ellipsoid;

    if (!ionToken) {
      setTerrainStatus('warning');
      setTerrainMessage(
        'VITE_CESIUM_ION_TOKEN is not configured; the globe is using ellipsoid terrain.'
      );
      return;
    }

    setTerrainStatus('loading');
    setTerrainMessage('');
    Cesium.Ion.defaultAccessToken = ionToken;
    void Cesium.CesiumTerrainProvider.fromIonAssetId(1)
      .then((provider) => {
        if (!active || viewer.isDestroyed()) {
          return;
        }
        viewer.terrainProvider = provider;
        removeTerrainErrorListener = provider.errorEvent.addEventListener((error) => {
          if (!active) return;
          const detail = getErrorMessage(error);
          console.error('[3D Digital Twin] Terrain tile failed; using ellipsoid terrain:', detail);
          viewer.terrainProvider = ellipsoid;
          setTerrainStatus('warning');
          setTerrainMessage(`Cesium World Terrain failed; the globe is using ellipsoid terrain. ${detail}`);
        });
        setTerrainStatus('ready');
      })
      .catch((error: unknown) => {
        if (!active) return;
        const detail = getErrorMessage(error);
        console.error('[3D Digital Twin] Terrain unavailable; using ellipsoid terrain:', detail);
        setTerrainStatus('warning');
        setTerrainMessage(`Cesium World Terrain failed; the globe is using ellipsoid terrain. ${detail}`);
      });

    return () => {
      active = false;
      removeTerrainErrorListener?.();
      if (viewer.terrainProvider !== ellipsoid && !viewer.isDestroyed()) {
        viewer.terrainProvider = ellipsoid;
      }
    };
  }, [viewer, terrainAttempt]);

  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return;
    viewer.entities.removeAll();
    assetRegistryRef.current.clear();
    if (!city || !infrastructure) return;

    const addRegisteredEntity = (entity: Cesium.Entity, asset: EditableAsset) => {
      const id = typeof entity.id === 'string' ? entity.id : String(entity.id);
      assetRegistryRef.current.set(id, asset);
    };

    for (const building of infrastructure.buildings || []) {
      if (!Number.isFinite(building.lat) || !Number.isFinite(building.lng)) continue;
      const asset: EditableAsset = { kind: 'building', item: building };
      const geometry = buildingFootprint(building);
      const height = getBuildingHeight(building);
      const category = building.category || 'residential';
      for (const [partIndex, rings] of polygonParts(geometry).entries()) {
        const outer = rings[0].map(([lng, lat]) => Cesium.Cartesian3.fromDegrees(lng, lat));
        const holes = rings.slice(1).map((ring) =>
          ring.map(([lng, lat]) => Cesium.Cartesian3.fromDegrees(lng, lat))
        );
        const entity = viewer.entities.add({
          id: `building:${building.id}:${partIndex}`,
          name: building.name || `Building (${category})`,
          polygon: {
            hierarchy: new Cesium.PolygonHierarchy(
              outer,
              holes.map((positions) => new Cesium.PolygonHierarchy(positions))
            ),
            height: 0,
            heightReference: Cesium.HeightReference.RELATIVE_TO_GROUND,
            extrudedHeight: height.meters,
            extrudedHeightReference: Cesium.HeightReference.RELATIVE_TO_GROUND,
            material: Cesium.Color.fromCssColorString(BUILDING_COLORS[category] || BUILDING_COLORS.residential).withAlpha(0.78),
            outline: true,
            outlineColor: Cesium.Color.fromCssColorString('#e2e8f0'),
          },
        });
        addRegisteredEntity(entity, asset);
      }
    }

    for (const road of infrastructure.roads || []) {
      for (const [pathIndex, path] of linePaths(road.geom).entries()) {
        const entity = viewer.entities.add({
          id: `road:${road.id}:${pathIndex}`,
          name: road.name || 'Road',
          polyline: {
            positions: Cesium.Cartesian3.fromDegreesArray(path.flatMap(([lng, lat]) => [lng, lat])),
            width: Math.min(8, Math.max(2, (road.lanes || 2) * 1.2)),
            clampToGround: true,
            material: Cesium.Color.fromCssColorString(
              road.status === 'closed' ? '#ef4444' : road.road_class === 'highway' || road.road_class === 'arterial' ? '#38bdf8' : '#94a3b8'
            ),
          },
        });
        addRegisteredEntity(entity, { kind: 'road', item: road });
      }
    }

    const intersectionsById = new Map(
      (infrastructure.intersections || []).map((intersection) => [intersection.id, intersection])
    );
    for (const intersection of intersectionsById.values()) {
      const asset: EditableAsset = { kind: 'intersection', item: intersection };
      const entity = viewer.entities.add({
        id: `intersection:${intersection.id}`,
        name: intersection.name || `Intersection (${intersection.intersection_type || 'standard'})`,
        position: Cesium.Cartesian3.fromDegrees(intersection.lng, intersection.lat),
        billboard: {
          image: markerImage('intersection'),
          width: 28,
          height: 28,
          heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
        },
        label: {
          text: intersection.name || 'Intersection',
          font: '11px sans-serif',
          fillColor: Cesium.Color.WHITE,
          showBackground: true,
          backgroundColor: Cesium.Color.BLACK.withAlpha(0.65),
          pixelOffset: new Cesium.Cartesian2(0, -18),
          distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 5000),
          heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
        },
      });
      addRegisteredEntity(entity, asset);
      if (intersection.has_signal) {
        const signal = viewer.entities.add({
          id: `intersection-signal:${intersection.id}`,
          name: `Traffic signal at ${intersection.name || 'intersection'} (active)`,
          position: Cesium.Cartesian3.fromDegrees(intersection.lng, intersection.lat),
          billboard: {
            image: markerImage('signal_active'),
            width: 22,
            height: 34,
            heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
          },
        });
        addRegisteredEntity(signal, asset);
      }
    }
    for (const facility of infrastructure.facilities || []) {
      if (!Number.isFinite(facility.lat) || !Number.isFinite(facility.lng)) continue;
      const entity = viewer.entities.add({
        id: `facility:${facility.id}`,
        name: `${facility.name} (${facility.facility_type})`,
        position: Cesium.Cartesian3.fromDegrees(facility.lng, facility.lat),
        billboard: {
          image: markerImage(facility.facility_type),
          width: 32,
          height: 32,
          heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
        },
        label: {
          text: facility.name,
          font: '11px sans-serif',
          fillColor: Cesium.Color.WHITE,
          showBackground: true,
          backgroundColor: Cesium.Color.BLACK.withAlpha(0.65),
          pixelOffset: new Cesium.Cartesian2(0, -20),
          distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 5000),
          heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
        },
      });
      addRegisteredEntity(entity, { kind: 'facility', item: facility });
    }
    for (const utility of infrastructure.utilities || []) {
      if (!Number.isFinite(utility.lat) || !Number.isFinite(utility.lng)) continue;
      const entity = viewer.entities.add({
        id: `utility:${utility.id}`,
        name: `${utility.name} (${utility.asset_type})`,
        position: Cesium.Cartesian3.fromDegrees(utility.lng, utility.lat),
        billboard: {
          image: markerImage(utility.asset_type),
          width: 32,
          height: 32,
          heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
        },
        label: {
          text: utility.name,
          font: '11px sans-serif',
          fillColor: Cesium.Color.WHITE,
          showBackground: true,
          backgroundColor: Cesium.Color.BLACK.withAlpha(0.65),
          pixelOffset: new Cesium.Cartesian2(0, -20),
          distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 5000),
          heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
        },
      });
      addRegisteredEntity(entity, { kind: 'utility', item: utility });
    }
    const signalsByIntersection = new Map((infrastructure.signals || []).map((signal) => [signal.intersection_id, signal]));
    for (const signal of infrastructure.signals || []) {
      const intersection = intersectionsById.get(signal.intersection_id);
      if (!intersection) continue;
      const signalIcon = signal.status === 'flashing' ? 'signal_flashing' : signal.status === 'offline' ? 'signal_offline' : 'signal_active';
      const entity = viewer.entities.add({
        id: `signal:${signal.id}`,
        name: `Traffic signal (${signal.status || 'active'})`,
        position: Cesium.Cartesian3.fromDegrees(intersection.lng, intersection.lat),
        billboard: {
          image: markerImage(signalIcon),
          width: 22,
          height: 34,
          heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
        },
      });
      addRegisteredEntity(entity, { kind: 'intersection', item: intersection });
    }
    for (const intersection of intersectionsById.values()) {
      if (!intersection.has_signal || signalsByIntersection.has(intersection.id)) continue;
      const signal = viewer.entities.add({
        id: `signal:${intersection.id}`,
        name: `Traffic signal at ${intersection.name || 'intersection'} (active)`,
        position: Cesium.Cartesian3.fromDegrees(intersection.lng, intersection.lat),
        billboard: {
          image: markerImage('signal_active'),
          width: 22,
          height: 34,
          heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
        },
      });
      addRegisteredEntity(signal, { kind: 'intersection', item: intersection });
    }

    if (cameraInitializedCityRef.current !== city.id) {
      const firstBuilding = infrastructure.buildings?.find(
        (building) => Number.isFinite(building.lat) && Number.isFinite(building.lng)
      );
      const firstIntersection = infrastructure.intersections?.[0];
      const focus = firstBuilding || firstIntersection;
      if (focus) {
        viewer.camera.flyTo({
          destination: Cesium.Cartesian3.fromDegrees(focus.lng, focus.lat, 1200),
          duration: 1,
        });
      }
      cameraInitializedCityRef.current = city.id;
    }
    viewer.scene.requestRender();
  }, [city?.id, infrastructure, viewer]);

  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return;
    const layerByEntityPrefix: Record<string, keyof typeof layersVisible> = {
      building: 'buildings',
      road: 'roads',
      intersection: 'intersections',
      facility: 'facilities',
      utility: 'utilities',
    };
    for (const entity of viewer.entities.values) {
      const id = String(entity.id);
      const layer = id.startsWith('intersection-signal:') || id.startsWith('signal:')
        ? 'signals'
        : layerByEntityPrefix[id.slice(0, id.indexOf(':'))];
      if (layer) entity.show = layersVisible[layer];
    }
    viewer.scene.requestRender();
  }, [viewer, layersVisible, infrastructure]);

  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return;
    const handler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
    const pickCoordinate = (screenPosition: Cesium.Cartesian2) => {
      const ray = viewer.camera.getPickRay(screenPosition);
      const cartesian = (ray && viewer.scene.globe.pick(ray, viewer.scene)) ||
        viewer.camera.pickEllipsoid(screenPosition, viewer.scene.globe.ellipsoid);
      if (!cartesian) return null;
      const cartographic = Cesium.Cartographic.fromCartesian(cartesian);
      const lat = Cesium.Math.toDegrees(cartographic.latitude);
      const lng = Cesium.Math.toDegrees(cartographic.longitude);
      return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
    };

    handler.setInputAction((movement: { position: Cesium.Cartesian2 }) => {
      if (editorMode) {
        const point = pickCoordinate(movement.position);
        if (!point) return;
        setPreviewPoint(point);
        if (editorMode === 'move') {
          setPlacementPoints([point]);
        } else if (editorKind === 'building' || editorKind === 'road') {
          setPlacementPoints((points) => [...points, point]);
        } else {
          setPlacementPoints([point]);
        }
        return;
      }

      const picked = viewer.scene.pick(movement.position);
      const pickedValue = picked?.id;
      const pickedId = typeof pickedValue === 'string'
        ? pickedValue
        : pickedValue && typeof pickedValue === 'object' && 'id' in pickedValue
          ? String(pickedValue.id)
          : '';
      const asset = assetRegistryRef.current.get(pickedId) || null;
      setSelectedAsset(asset);
      setEditing(false);
      setEditorError('');
      if (asset) populateAssetForm(asset);
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK);
    handler.setInputAction((movement: { endPosition: Cesium.Cartesian2 }) => {
      if (editorMode) setPreviewPoint(pickCoordinate(movement.endPosition));
    }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);
    return () => handler.destroy();
  }, [viewer, editorMode, editorKind]);

  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return;
    for (const entity of previewEntitiesRef.current) viewer.entities.remove(entity);
    previewEntitiesRef.current = [];
    if (!editorMode) return;
    const addPreview = (entity: Cesium.Entity) => previewEntitiesRef.current.push(entity);
    const points = [...placementPoints, ...(previewPoint ? [previewPoint] : [])];
    const placementBuildingHeight = getBuildingHeight({
      id: 'placement-preview',
      name: null,
      lat: 0,
      lng: 0,
      category: assetCategory,
      floors: buildingFloors.trim() ? Number(buildingFloors) : null,
      height_meters: buildingHeight.trim() ? Number(buildingHeight) : null,
    });
    for (const point of placementPoints) {
      addPreview(viewer.entities.add({
        position: Cesium.Cartesian3.fromDegrees(point.lng, point.lat),
        point: {
          pixelSize: 10,
          color: Cesium.Color.CYAN,
          outlineColor: Cesium.Color.WHITE,
          outlineWidth: 2,
          heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
        },
      }));
    }

    if (editorMode === 'move' && selectedAsset?.kind === 'building' && points.length > 0) {
      const original = assetCoordinates(selectedAsset);
      const target = points[0];
      if (original) {
        const footprint = translatedFootprint(
          buildingFootprint(selectedAsset.item),
          target.lng - original.lng,
          target.lat - original.lat
        );
        for (const rings of polygonParts(footprint)) {
          addPreview(viewer.entities.add({
            polygon: {
              hierarchy: new Cesium.PolygonHierarchy(
                rings[0].map(([lng, lat]) => Cesium.Cartesian3.fromDegrees(lng, lat)),
                rings.slice(1).map((ring) => new Cesium.PolygonHierarchy(
                  ring.map(([lng, lat]) => Cesium.Cartesian3.fromDegrees(lng, lat))
                ))
              ),
              height: 0,
              heightReference: Cesium.HeightReference.RELATIVE_TO_GROUND,
              extrudedHeight: getBuildingHeight(selectedAsset.item).meters,
              extrudedHeightReference: Cesium.HeightReference.RELATIVE_TO_GROUND,
              material: Cesium.Color.CYAN.withAlpha(0.35),
              outline: true,
              outlineColor: Cesium.Color.WHITE,
            },
          }));
        }
      }
    } else if (editorKind === 'building' && points.length >= 3) {
      const ring = [...points, points[0]].map(({ lng, lat }) => [lng, lat]);
      addPreview(viewer.entities.add({
        polygon: {
          hierarchy: new Cesium.PolygonHierarchy(ring.map(([lng, lat]) => Cesium.Cartesian3.fromDegrees(lng, lat))),
          height: 0,
          heightReference: Cesium.HeightReference.RELATIVE_TO_GROUND,
          extrudedHeight: placementBuildingHeight.meters,
          extrudedHeightReference: Cesium.HeightReference.RELATIVE_TO_GROUND,
          material: Cesium.Color.CYAN.withAlpha(0.35),
          outline: true,
          outlineColor: Cesium.Color.WHITE,
        },
      }));
    } else if (editorKind === 'road' && points.length >= 2) {
      addPreview(viewer.entities.add({
        polyline: {
          positions: Cesium.Cartesian3.fromDegreesArray(points.flatMap(({ lng, lat }) => [lng, lat])),
          width: 5,
          clampToGround: true,
          material: Cesium.Color.CYAN,
        },
      }));
    } else if (previewPoint) {
      addPreview(viewer.entities.add({
        position: Cesium.Cartesian3.fromDegrees(previewPoint.lng, previewPoint.lat),
        billboard: {
          image: markerImage(editorKind.split(':')[1] || 'intersection'),
          width: 36,
          height: 36,
          heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
        },
      }));
    }
    viewer.scene.requestRender();
  }, [viewer, editorMode, editorKind, placementPoints, previewPoint, selectedAsset, assetCategory, buildingFloors, buildingHeight]);

  const resetEditor = () => {
    setEditorMode(null);
    setPlacementPoints([]);
    setPreviewPoint(null);
    setSelectedAsset(null);
    setEditing(false);
    setEditorBusy(false);
    setEditorError('');
  };

  const startPlacement = () => {
    setSelectedAsset(null);
    setEditing(false);
    setPlacementPoints([]);
    setPreviewPoint(null);
    setEditorError('');
    setAssetName('');
    setEditorMode('place');
  };

  const savePlacement = async () => {
    if (!city || !onCreate) return;
    const required = editorKind === 'building' ? 3 : editorKind === 'road' ? 2 : 1;
    if (placementPoints.length < required) {
      setEditorError(editorKind === 'building'
        ? 'Select at least three points to finish the building footprint.'
        : editorKind === 'road'
          ? 'Select at least two points to finish the road.'
          : 'Select a location on the map first.');
      return;
    }
    const points = placementPoints;
    const center = points.reduce(
      (result, point) => ({ lat: result.lat + point.lat / points.length, lng: result.lng + point.lng / points.length }),
      { lat: 0, lng: 0 }
    );
    const name = assetName.trim() || `New ${editorKind.split(':')[0]}`;
    let payload: CreateInfrastructurePayload;
    if (editorKind === 'building') {
      const ring = [...points, points[0]].map(({ lng, lat }) => [lng, lat]);
      payload = {
        kind: 'building',
        cityId: city.id,
        name,
        category: assetCategory as BuildingCategory,
        ...(buildingFloors.trim() ? { floors: Number(buildingFloors) } : {}),
        ...(buildingHeight.trim() ? { heightMeters: Number(buildingHeight) } : {}),
        heightIsEstimated: !buildingHeight.trim() || heightIsEstimated,
        footprintIsEstimated: true,
        estimatedOccupants: 20,
        lat: center.lat,
        lng: center.lng,
        footprint: { type: 'Polygon', coordinates: [ring] },
      };
    } else if (editorKind === 'road') {
      const coordinates = points.map(({ lng, lat }) => [lng, lat]);
      let length = 0;
      for (let index = 1; index < points.length; index += 1) {
        const first = points[index - 1];
        const second = points[index];
        const radians = Math.PI / 180;
        const deltaLat = (second.lat - first.lat) * radians;
        const deltaLng = (second.lng - first.lng) * radians;
        const a = Math.sin(deltaLat / 2) ** 2 +
          Math.cos(first.lat * radians) * Math.cos(second.lat * radians) * Math.sin(deltaLng / 2) ** 2;
        length += 6_371_000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      }
      payload = {
        kind: 'road', cityId: city.id, name, roadClass, lanes: 2, speedLimit: 50,
        capacity: 1200, length: Math.max(1, length), oneWay: false, status: 'open', coordinates,
      };
    } else if (editorKind === 'intersection') {
      payload = {
        kind: 'intersection', cityId: city.id, name, intersectionType, hasSignal: intersectionHasSignal,
        lat: center.lat, lng: center.lng,
      };
    } else if (editorKind.startsWith('facility:')) {
      payload = {
        kind: 'facility', cityId: city.id, name, facilityType, capacity: 100, radius: 2000,
        status: facilityStatus, lat: center.lat, lng: center.lng,
      };
    } else {
      payload = {
        kind: 'utility', cityId: city.id, name, assetType: utilityType, capacityValue: 1,
        capacityUnit: utilityType.startsWith('water_') || utilityType === 'pump_station' ? 'MLD' : 'MW',
        status: utilityStatus, lat: center.lat, lng: center.lng,
      };
    }
    setEditorBusy(true);
    setEditorError('');
    try {
      await onCreate(payload);
      resetEditor();
    } catch (error) {
      setEditorError(getErrorMessage(error));
    } finally {
      setEditorBusy(false);
    }
  };

  const saveChanges = async () => {
    if (!selectedAsset || !onUpdate) return;
    const { kind, item } = selectedAsset;
    const updatedName = assetName.trim();
    let changes: Record<string, unknown> = updatedName
      ? { name: updatedName }
      : kind === 'building' || kind === 'intersection'
        ? { name: null }
        : {};
    if (kind === 'building') {
      changes = {
        ...changes,
        category: assetCategory,
        floors: buildingFloors.trim() ? Number(buildingFloors) : undefined,
        heightMeters: buildingHeight.trim() ? Number(buildingHeight) : undefined,
        heightIsEstimated: !buildingHeight.trim() || heightIsEstimated,
      };
    } else if (kind === 'road') {
      changes = { ...changes, roadClass };
    } else if (kind === 'intersection') {
      changes = { ...changes, intersectionType, hasSignal: intersectionHasSignal };
    } else if (kind === 'facility') {
      changes = { ...changes, facilityType, status: facilityStatus };
    } else {
      changes = { ...changes, assetType: utilityType, status: utilityStatus };
    }
    setEditorBusy(true);
    setEditorError('');
    try {
      await onUpdate({ kind, id: item.id, changes } as UpdateInfrastructurePayload);
      resetEditor();
    } catch (error) {
      setEditorError(getErrorMessage(error));
    } finally {
      setEditorBusy(false);
    }
  };

  const saveMove = async () => {
    if (!selectedAsset || !onUpdate || selectedAsset.kind === 'road' || placementPoints.length !== 1) return;
    const point = placementPoints[0];
    const { kind, item } = selectedAsset;
    let changes: Record<string, unknown> = { lat: point.lat, lng: point.lng };
    if (kind === 'building') {
      const original = assetCoordinates(selectedAsset);
      if (!original) return;
      changes = {
        ...changes,
        footprint: translatedFootprint(
          buildingFootprint(item),
          point.lng - original.lng,
          point.lat - original.lat
        ),
        footprintIsEstimated: item.footprint_is_estimated !== false || !item.footprint,
      };

    }
    setEditorBusy(true);
    setEditorError('');
    try {
      await onUpdate({ kind, id: item.id, changes } as UpdateInfrastructurePayload);
      resetEditor();
    } catch (error) {
      setEditorError(getErrorMessage(error));
    } finally {
      setEditorBusy(false);
    }
  };

  const cancelEditing = () => {
    if (!selectedAsset) return;
    populateAssetForm(selectedAsset);
    setEditing(false);
    setEditorError('');
  };

  const hasInfrastructure = Boolean(
    infrastructure &&
    ((infrastructure.buildings?.length || 0) +
      (infrastructure.roads?.length || 0) +
      (infrastructure.intersections?.length || 0) +
      (infrastructure.facilities?.length || 0) +
      (infrastructure.utilities?.length || 0) +
      (infrastructure.signals?.length || 0))
  );
  const selectedCoordinates = selectedAsset ? assetCoordinates(selectedAsset) : null;
  const requiredPlacementPoints = editorKind === 'building' ? 3 : editorKind === 'road' ? 2 : 1;
  const canSavePlacement = placementPoints.length >= requiredPlacementPoints;

  return (
    <div className="relative h-[520px] overflow-hidden rounded-xl border border-slate-800 bg-slate-950">
      <div ref={containerRef} className="absolute inset-0" />
      {!viewer && !viewerError && (
        <div role="status" className="absolute left-3 top-3 z-10 rounded-md bg-slate-950/90 px-3 py-2 text-sm text-slate-200">
          Initializing 3D viewer…
        </div>
      )}
      {viewerError && (
        <div role="alert" className="absolute left-3 right-3 top-3 z-10 rounded-md border border-red-700 bg-slate-950/95 px-3 py-2 text-sm text-red-200">
          {viewerError}
        </div>
      )}
      {(imageryMessage || terrainMessage) && (
        <div className="absolute bottom-3 left-3 right-3 z-10 space-y-2">
          {imageryMessage && (
            <div
              role={imageryStatus === 'error' ? 'alert' : 'status'}
              className="flex items-center justify-between gap-3 rounded-md border border-amber-700/60 bg-slate-950/95 px-3 py-2 text-xs text-amber-200"
            >
              <span>{imageryMessage}</span>
              {(imageryStatus === 'error' || imageryStatus === 'warning') && (
                <button
                  type="button"
                  onClick={() => {
                    if (imagerySource === 'none') setImagerySource('auto');
                    setImageryAttempt((attempt) => attempt + 1);
                  }}
                  className="shrink-0 rounded border border-amber-600/70 px-2 py-1 hover:bg-amber-950 disabled:opacity-50"
                >
                  Retry imagery
                </button>
              )}
            </div>
          )}
          {terrainMessage && (
            <div
              role={terrainStatus === 'warning' ? 'status' : 'alert'}
              className="flex items-center justify-between gap-3 rounded-md border border-amber-700/60 bg-slate-950/95 px-3 py-2 text-xs text-amber-200"
            >
              <span>{terrainMessage}</span>
              {getIonToken() && terrainStatus === 'warning' && (
                <button
                  type="button"
                  onClick={() => setTerrainAttempt((attempt) => attempt + 1)}
                  className="shrink-0 rounded border border-amber-600/70 px-2 py-1 hover:bg-amber-950"
                >
                  Retry terrain
                </button>
              )}
            </div>
          )}
        </div>
      )}
      {viewer && city && !hasInfrastructure && (
        <div className="pointer-events-none absolute left-3 top-3 z-10 rounded-md bg-slate-950/90 px-3 py-2 text-xs text-slate-300">
          No persisted infrastructure is available for this {city.city_type === 'real_osm' ? 'OpenStreetMap' : 'virtual'} city.
        </div>
      )}
      {city && (
        <div className="pointer-events-none absolute right-3 top-3 z-10 rounded-md bg-slate-950/90 px-3 py-2 text-xs text-slate-300">
          Data source: {city.city_type === 'real_osm' ? 'Imported OpenStreetMap' : 'Virtual city'}
        </div>
      )}
      {mayEditCity && (
        <div className="absolute left-3 top-14 z-20 max-h-[430px] w-[min(340px,calc(100%-24px))] space-y-3 overflow-y-auto rounded-lg border border-slate-700 bg-slate-950/95 p-3 text-xs text-slate-200 shadow-xl">
          {!editorMode && !selectedAsset && (
            <button type="button" onClick={startPlacement} className="w-full rounded-md bg-cyan-400 px-3 py-2 font-semibold text-slate-950">
              Add object
            </button>
          )}
          {editorMode === 'place' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-cyan-300">Placement mode active</h3>
                <button type="button" onClick={resetEditor} className="text-slate-400 hover:text-white">Cancel</button>
              </div>
              <label className="block text-slate-400">Object category
                <select
                  aria-label="Object category"
                  value={editorKind}
                  onChange={(event) => {
                    const value = event.target.value as EditorKind;
                    setEditorKind(value);
                    if (value.startsWith('facility:')) setFacilityType(value.slice(9) as FacilityType);
                    if (value.startsWith('utility:')) setUtilityType(value.slice(8) as UtilityType);
                  }}
                  className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-2 text-slate-100"
                >
                  <option value="building">Building footprint</option>
                  <option value="road">Road</option>
                  <option value="intersection">Intersection</option>
                  {FACILITY_TYPES.map((type) => <option key={type} value={`facility:${type}`}>{type.replaceAll('_', ' ')}</option>)}
                  {UTILITY_TYPES.map((type) => <option key={type} value={`utility:${type}`}>{type.replaceAll('_', ' ')}</option>)}
                </select>
              </label>
              <label className="block text-slate-400">Name
                <input value={assetName} onChange={(event) => setAssetName(event.target.value)} placeholder="Optional name"
                  className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-2 text-slate-100" />
              </label>
              {editorKind === 'building' && (
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-slate-400">Building category
                    <select value={assetCategory} onChange={(event) => setAssetCategory(event.target.value)}
                      className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-2 text-slate-100">
                      {Object.keys(BUILDING_COLORS).map((category) => <option key={category} value={category}>{category}</option>)}
                    </select>
                  </label>
                  <label className="text-slate-400">Floors
                    <input type="number" min="1" max="200" value={buildingFloors} onChange={(event) => setBuildingFloors(event.target.value)}
                      className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-2 text-slate-100" />
                  </label>
                  <label className="col-span-2 text-slate-400">Height (m, optional)
                    <input type="number" min="0.1" max="1000" step="0.1" value={buildingHeight} onChange={(event) => setBuildingHeight(event.target.value)}
                      placeholder="Estimated from floors when blank"
                      className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-2 text-slate-100" />
                  </label>
                  <label className="col-span-2 flex items-center gap-2 text-slate-400">
                    <input type="checkbox" checked={!heightIsEstimated} onChange={(event) => setHeightIsEstimated(!event.target.checked)} />
                    Height is a measured value
                  </label>
                </div>
              )}
              {editorKind === 'road' && (
                <label className="block text-slate-400">Road class
                  <select value={roadClass} onChange={(event) => setRoadClass(event.target.value as typeof roadClass)}
                    className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-2 text-slate-100">
                    {['highway', 'arterial', 'secondary', 'residential', 'service'].map((value) => <option key={value}>{value}</option>)}
                  </select>
                </label>
              )}
              {(editorKind === 'intersection' || editorKind.startsWith('facility:') || editorKind.startsWith('utility:')) && (
                <p className="text-slate-400">Click the globe to place a category-specific marker.</p>
              )}
              <p className="text-cyan-200">
                {editorKind === 'building'
                  ? `Click ${requiredPlacementPoints} or more points to draw the building footprint.`
                  : editorKind === 'road'
                    ? 'Click two or more points to draw the road.'
                    : 'Click once to choose the exact map location.'}
              </p>
              <p className="text-slate-400">
                {placementPoints.length
                  ? `Selected: ${placementPoints.at(-1)?.lat.toFixed(6)}, ${placementPoints.at(-1)?.lng.toFixed(6)}`
                  : previewPoint
                    ? `Cursor: ${previewPoint.lat.toFixed(6)}, ${previewPoint.lng.toFixed(6)}`
                    : 'No coordinates selected.'}
              </p>
              {editorKind === 'building' && <p className="text-slate-500">Height assumption: {FLOOR_HEIGHT_METERS} m per floor; footprint drawn here is marked estimated.</p>}
              <div className="flex gap-2">
                <button type="button" disabled={!canSavePlacement || editorBusy} onClick={() => void savePlacement()}
                  className="flex-1 rounded bg-cyan-400 px-3 py-2 font-semibold text-slate-950 disabled:opacity-40">
                  {editorBusy ? 'Saving…' : 'Save placement'}
                </button>
                <button type="button" onClick={resetEditor} disabled={editorBusy}
                  className="rounded border border-slate-700 px-3 py-2 text-slate-300">Cancel</button>
              </div>
            </div>
          )}
          {editorMode === 'move' && selectedAsset && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-cyan-300">Move mode active</h3>
                <button type="button" onClick={() => { setEditorMode(null); setPlacementPoints([]); setPreviewPoint(null); }}
                  className="text-slate-400 hover:text-white">Cancel</button>
              </div>
              <p>Click a new location to reposition {selectedAsset.kind === 'building' ? 'the building footprint' : 'this point asset'}.</p>
              {placementPoints[0] && <p className="text-cyan-200">Target: {placementPoints[0].lat.toFixed(6)}, {placementPoints[0].lng.toFixed(6)}</p>}
              <div className="flex gap-2">
                <button type="button" disabled={placementPoints.length !== 1 || editorBusy} onClick={() => void saveMove()}
                  className="flex-1 rounded bg-cyan-400 px-3 py-2 font-semibold text-slate-950 disabled:opacity-40">
                  {editorBusy ? 'Saving…' : 'Save move'}
                </button>
                <button type="button" onClick={() => { setEditorMode(null); setPlacementPoints([]); setPreviewPoint(null); }}
                  className="rounded border border-slate-700 px-3 py-2">Cancel</button>
              </div>
            </div>
          )}
          {selectedAsset && !editorMode && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-cyan-300">Selected {selectedAsset.kind}</h3>
                <button type="button" onClick={resetEditor} className="text-slate-400 hover:text-white">Clear</button>
              </div>
              <p className="font-medium">{selectedAsset.item.name || `Unnamed ${selectedAsset.kind}`}</p>
              <p className="text-slate-400">
                {selectedCoordinates
                  ? `Latitude ${selectedCoordinates.lat.toFixed(6)} · Longitude ${selectedCoordinates.lng.toFixed(6)}`
                  : 'Road geometry selected'}
              </p>
              {selectedAsset.kind === 'building' && (
                <p className="text-slate-400">
                  {selectedAsset.item.height_is_estimated === false ? 'Height: measured/imported' : 'Height: estimated'}
                  {' · '}
                  {selectedAsset.item.footprint_is_estimated === false ? 'Footprint: imported' : 'Footprint: estimated'}
                </p>
              )}
              <div className="flex gap-2">
                <button type="button" disabled={!onUpdate} onClick={() => setEditing(true)}
                  className="rounded border border-cyan-700 px-3 py-2 text-cyan-200">Edit</button>
                {selectedAsset.kind !== 'road' && (
                  <button type="button" disabled={!onUpdate} onClick={() => {
                    setEditorMode('move');
                    setPlacementPoints([]);
                    setPreviewPoint(null);
                    setEditorError('');
                  }} className="rounded border border-cyan-700 px-3 py-2 text-cyan-200">Move</button>
                )}
              </div>
            </div>
          )}
          {selectedAsset && editing && !editorMode && (
            <div className="space-y-2 border-t border-slate-800 pt-3">
              <h3 className="font-semibold text-cyan-300">Edit properties</h3>
              <label className="block text-slate-400">Name
                <input value={assetName} onChange={(event) => setAssetName(event.target.value)}
                  className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-2 text-slate-100" />
              </label>
              {selectedAsset.kind === 'building' && (
                <>
                  <label className="block text-slate-400">Building category
                    <select value={assetCategory} onChange={(event) => setAssetCategory(event.target.value)}
                      className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-2 text-slate-100">
                      {Object.keys(BUILDING_COLORS).map((category) => <option key={category}>{category}</option>)}
                    </select>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-slate-400">Floors
                      <input type="number" min="1" max="200" value={buildingFloors} onChange={(event) => setBuildingFloors(event.target.value)}
                        className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-2 text-slate-100" />
                    </label>
                    <label className="text-slate-400">Height (m)
                      <input type="number" min="0.1" max="1000" step="0.1" value={buildingHeight} onChange={(event) => setBuildingHeight(event.target.value)}
                        className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-2 text-slate-100" />
                    </label>
                  </div>
                  <label className="flex items-center gap-2 text-slate-400">
                    <input type="checkbox" checked={!heightIsEstimated} onChange={(event) => setHeightIsEstimated(!event.target.checked)} />
                    Height is measured
                  </label>
                  <p className="text-slate-500">Footprint dimensions are {buildingFootprintIsEstimated ? 'estimated' : 'imported'}.</p>
                </>
              )}
              {selectedAsset.kind === 'road' && (
                <label className="block text-slate-400">Road class
                  <select value={roadClass} onChange={(event) => setRoadClass(event.target.value as typeof roadClass)}
                    className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-2 text-slate-100">
                    {['highway', 'arterial', 'secondary', 'residential', 'service'].map((value) => <option key={value}>{value}</option>)}
                  </select>
                </label>
              )}
              {selectedAsset.kind === 'intersection' && (
                <>
                  <select aria-label="Intersection type" value={intersectionType} onChange={(event) => setIntersectionType(event.target.value as typeof intersectionType)}
                    className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-2 text-slate-100">
                    {['standard', 'roundabout', 'signalized', 'highway_junction'].map((value) => <option key={value}>{value}</option>)}
                  </select>
                  <label className="flex items-center gap-2"><input type="checkbox" checked={intersectionHasSignal} onChange={(event) => setIntersectionHasSignal(event.target.checked)} /> Signalized</label>
                </>
              )}
              {selectedAsset.kind === 'facility' && (
                <>
                  <select aria-label="Facility type" value={facilityType} onChange={(event) => setFacilityType(event.target.value as FacilityType)}
                    className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-2 text-slate-100">
                    {FACILITY_TYPES.map((value) => <option key={value}>{value}</option>)}
                  </select>
                  <select aria-label="Facility status" value={facilityStatus} onChange={(event) => setFacilityStatus(event.target.value as typeof facilityStatus)}
                    className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-2 text-slate-100">
                    {['active', 'planned', 'inactive'].map((value) => <option key={value}>{value}</option>)}
                  </select>
                </>
              )}
              {selectedAsset.kind === 'utility' && (
                <>
                  <select aria-label="Utility type" value={utilityType} onChange={(event) => setUtilityType(event.target.value as UtilityType)}
                    className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-2 text-slate-100">
                    {UTILITY_TYPES.map((value) => <option key={value}>{value}</option>)}
                  </select>
                  <select aria-label="Utility status" value={utilityStatus} onChange={(event) => setUtilityStatus(event.target.value as typeof utilityStatus)}
                    className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-2 text-slate-100">
                    {['active', 'maintenance', 'overloaded', 'planned'].map((value) => <option key={value}>{value}</option>)}
                  </select>
                </>
              )}
              <div className="flex gap-2">
                <button type="button" disabled={editorBusy} onClick={() => void saveChanges()}
                  className="flex-1 rounded bg-cyan-400 px-3 py-2 font-semibold text-slate-950 disabled:opacity-40">
                  {editorBusy ? 'Saving…' : 'Save'}
                </button>
                <button type="button" disabled={editorBusy} onClick={cancelEditing}
                  className="rounded border border-slate-700 px-3 py-2">Cancel</button>
              </div>
            </div>
          )}
          {editorError && <p role="alert" className="rounded border border-red-800 bg-red-950/50 p-2 text-red-200">{editorError}</p>}
        </div>
      )}
      {viewer && (
        <div className="absolute right-3 top-14 z-20 rounded-lg border border-slate-700 bg-slate-950/95 p-3 text-xs text-slate-300 shadow-xl">
          <p className="mb-2 font-semibold text-slate-100">3D layer legend</p>
          {([
            ['buildings', 'Buildings', '#38bdf8'],
            ['roads', 'Roads', '#94a3b8'],
            ['intersections', 'Intersections', '#d97706'],
            ['facilities', 'Public facilities', '#dc2626'],
            ['utilities', 'Utility assets', '#eab308'],
            ['signals', 'Traffic signals', '#22c55e'],
          ] as const).map(([layer, label, color]) => (
            <label key={layer} className="flex items-center gap-2 py-1">
              <input type="checkbox" checked={layersVisible[layer]}
                onChange={(event) => setLayersVisible((visible) => ({ ...visible, [layer]: event.target.checked }))} />
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: color }} />
              {label}
            </label>
          ))}
          <p className="mt-2 border-t border-slate-800 pt-2 text-slate-500">Facility and utility markers use category-specific icons.</p>
        </div>
      )}
    </div>
  );
}
