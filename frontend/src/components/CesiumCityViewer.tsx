import { useEffect, useRef, useState } from 'react';
import * as Cesium from 'cesium';
import 'cesium/Build/Cesium/Widgets/widgets.css';
import type { City } from '../types/city';

const DEFAULT_MAP_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ESRI_IMAGERY_URL =
  'https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const ESRI_IMAGERY_CREDIT =
  'Source: Esri, Vantor, Earthstar Geographics, and the GIS User Community';
const OSM_IMAGERY_CREDIT = '© OpenStreetMap contributors';

export interface CityInfrastructureData {
  roads?: Array<{
    id: string;
    name: string | null;
    status: string;
    geom: { type: string; coordinates: unknown } | null;
  }>;
  intersections?: Array<{ id: string; name: string | null; lat: number; lng: number }>;
  buildings?: Array<{
    id: string;
    name: string | null;
    lat: number;
    lng: number;
    height_meters: number | null;
    height_is_estimated: boolean;
  }>;
  facilities?: Array<{
    id: string;
    name: string;
    facility_type: string;
    lat: number;
    lng: number;
  }>;
  utilities?: Array<{
    id: string;
    name: string;
    asset_type: string;
    lat: number;
    lng: number;
  }>;
  signals?: Array<{ id: string; intersection_id: string }>;
}

interface RoadGeometry {
  type: string;
  coordinates: unknown;
}

type LayerStatus = 'loading' | 'ready' | 'warning' | 'error';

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

function addPoint(
  viewer: Cesium.Viewer,
  name: string,
  lat: number,
  lng: number,
  color: Cesium.Color,
  pixelSize: number
) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
  viewer.entities.add({
    name,
    position: Cesium.Cartesian3.fromDegrees(lng, lat),
    point: { pixelSize, color, outlineColor: Cesium.Color.BLACK, outlineWidth: 1 },
    label: {
      text: name,
      font: '11px sans-serif',
      fillColor: Cesium.Color.WHITE,
      showBackground: true,
      backgroundColor: Cesium.Color.BLACK.withAlpha(0.65),
      pixelOffset: new Cesium.Cartesian2(0, -14),
      distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 5000),
    },
  });
}

export function CesiumCityViewer({
  city,
  infrastructure,
}: {
  city: City | null;
  infrastructure: CityInfrastructureData | null;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<Cesium.Viewer | null>(null);
  const activeImagerySourceRef = useRef<'ion' | 'osm' | 'esri' | 'none'>('none');
  const [viewer, setViewer] = useState<Cesium.Viewer | null>(null);
  const [viewerError, setViewerError] = useState('');
  const [imagerySource, setImagerySource] = useState<'auto' | 'osm' | 'esri' | 'none'>('auto');
  const [imageryStatus, setImageryStatus] = useState<LayerStatus>('loading');
  const [imageryMessage, setImageryMessage] = useState('');
  const [imageryAttempt, setImageryAttempt] = useState(0);
  const [terrainStatus, setTerrainStatus] = useState<LayerStatus>('loading');
  const [terrainMessage, setTerrainMessage] = useState('');
  const [terrainAttempt, setTerrainAttempt] = useState(0);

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
            credit: new Cesium.Credit(OSM_IMAGERY_CREDIT),
            maximumLevel: 19,
          }),
        });
      }
      if (imagerySource === 'auto' || imagerySource === 'esri') {
        candidates.push({
          source: 'esri',
          create: () => new Cesium.UrlTemplateImageryProvider({
            url: ESRI_IMAGERY_URL,
            credit: new Cesium.Credit(ESRI_IMAGERY_CREDIT),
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
    if (!city || !infrastructure) return;

    for (const building of (infrastructure.buildings || []).slice(0, 300)) {
      if (!Number.isFinite(building.lat) || !Number.isFinite(building.lng)) continue;
      const height = building.height_meters && building.height_meters > 0
        ? building.height_meters
        : 8;
      viewer.entities.add({
        name: building.name || 'Building',
        position: Cesium.Cartesian3.fromDegrees(building.lng, building.lat, height / 2),
        box: {
          dimensions: new Cesium.Cartesian3(18, 18, height),
          material: Cesium.Color.fromCssColorString(
            building.height_is_estimated ? '#38bdf8' : '#64748b'
          ).withAlpha(0.85),
        },
      });
    }

    for (const road of infrastructure.roads || []) {
      for (const path of linePaths(road.geom)) {
        viewer.entities.add({
          name: road.name || 'Road',
          polyline: {
            positions: Cesium.Cartesian3.fromDegreesArray(path.flatMap(([lng, lat]) => [lng, lat])),
            width: 3,
            material: Cesium.Color.fromCssColorString(
              road.status === 'closed' ? '#ef4444' : '#38bdf8'
            ),
          },
        });
      }
    }

    const intersectionsById = new Map(
      (infrastructure.intersections || []).map((intersection) => [intersection.id, intersection])
    );
    for (const intersection of intersectionsById.values()) {
      addPoint(
        viewer,
        intersection.name || 'Intersection',
        intersection.lat,
        intersection.lng,
        Cesium.Color.fromCssColorString('#f59e0b'),
        7
      );
    }
    for (const facility of infrastructure.facilities || []) {
      addPoint(
        viewer,
        `${facility.name} (${facility.facility_type})`,
        facility.lat,
        facility.lng,
        Cesium.Color.fromCssColorString('#f472b6'),
        9
      );
    }
    for (const utility of infrastructure.utilities || []) {
      addPoint(
        viewer,
        `${utility.name} (${utility.asset_type})`,
        utility.lat,
        utility.lng,
        Cesium.Color.fromCssColorString('#a78bfa'),
        8
      );
    }
    for (const signal of infrastructure.signals || []) {
      const intersection = intersectionsById.get(signal.intersection_id);
      if (!intersection) continue;
      addPoint(
        viewer,
        'Traffic signal',
        intersection.lat,
        intersection.lng,
        Cesium.Color.fromCssColorString('#22c55e'),
        6
      );
    }

    const firstBuilding = infrastructure.buildings?.find(
      (building) => Number.isFinite(building.lat) && Number.isFinite(building.lng)
    );
    if (firstBuilding) {
      viewer.camera.flyTo({
        destination: Cesium.Cartesian3.fromDegrees(firstBuilding.lng, firstBuilding.lat, 1200),
        duration: 1,
      });
    } else {
      const firstIntersection = infrastructure.intersections?.[0];
      if (firstIntersection) {
        viewer.camera.flyTo({
          destination: Cesium.Cartesian3.fromDegrees(
            firstIntersection.lng,
            firstIntersection.lat,
            1200
          ),
          duration: 1,
        });
      }
    }
    viewer.scene.requestRender();
  }, [city, infrastructure, viewer]);

  const hasInfrastructure = Boolean(
    infrastructure &&
    ((infrastructure.buildings?.length || 0) +
      (infrastructure.roads?.length || 0) +
      (infrastructure.intersections?.length || 0) +
      (infrastructure.facilities?.length || 0) +
      (infrastructure.utilities?.length || 0) +
      (infrastructure.signals?.length || 0))
  );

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
    </div>
  );
}
