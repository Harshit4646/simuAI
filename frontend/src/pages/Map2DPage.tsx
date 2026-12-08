import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { GeoJSON, MapContainer, TileLayer, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Layers, PlusCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { addCityFeatureApi, getCityMapApi, listCitiesApi } from '../services/cityApi';
import type { City, CityMapData } from '../types/city';

function MapClickHandler({
  enabled,
  onPick,
}: {
  enabled: boolean;
  onPick: (lat: number, lng: number) => void;
}) {
  useMapEvents({
    click(e) {
      if (enabled) {
        onPick(e.latlng.lat, e.latlng.lng);
      }
    },
  });
  return null;
}

const MAP_TILE_URL =
  import.meta.env.VITE_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const MAP_TILE_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const MAP_TILE_ERROR_IMAGE = 'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=';

export function Map2DPage() {
  const { hasPermission } = useAuth();
  const canWrite = hasPermission('cities:write');
  const [searchParams, setSearchParams] = useSearchParams();

  const [cities, setCities] = useState<City[]>([]);
  const [selectedCityId, setSelectedCityId] = useState<string>(searchParams.get('cityId') || '');
  const [mapData, setMapData] = useState<CityMapData | null>(null);
  const [selectedFeature, setSelectedFeature] = useState<Record<string, unknown> | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [addMode, setAddMode] = useState(false);
  const [cityLoading, setCityLoading] = useState(true);
  const [cityError, setCityError] = useState<string | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);
  const [tileError, setTileError] = useState(false);

  const [layersVisible, setLayersVisible] = useState({
    zones: true,
    roads: true,
    intersections: true,
    buildings: true,
    facilities: true,
    utilities: true,
    signals: true,
  });

  useEffect(() => {
    setCityLoading(true);
    setCityError(null);
    void listCitiesApi({ limit: 50 })
      .then((res) => {
        setCities(res.cities);
        if (!selectedCityId && res.cities.length > 0) {
          setSelectedCityId(res.cities[0].id);
        }
      })
      .catch((error) => {
        setCityError(error?.response?.data?.error?.message || error.message || 'Unable to load cities');
      })
      .finally(() => setCityLoading(false));
  }, []);

  const loadMap = async (cityId: string) => {
    if (!cityId) return;
    setMapError(null);
    try {
      const data = await getCityMapApi(cityId);
      setMapData(data);
    } catch (error: any) {
      setMapError(error?.response?.data?.error?.message || error.message || 'Unable to load map infrastructure');
    }
  };

  useEffect(() => {
    if (selectedCityId) {
      setSearchParams({ cityId: selectedCityId });
      void loadMap(selectedCityId);
    }
  }, [selectedCityId, setSearchParams]);

  const handleAddOnClick = async (lat: number, lng: number) => {
    if (!selectedCityId) return;
    await addCityFeatureApi(selectedCityId, {
      featureType: 'facility',
      name: `New Hospital (${lat.toFixed(3)}, ${lng.toFixed(3)})`,
      facilityType: 'hospital',
      capacity: 250,
      lat,
      lng,
    });
    setAddMode(false);
    await loadMap(selectedCityId);
  };

  const filterFeatures = (fc: CityMapData['layers']['roads']) => {
    if (!searchTerm.trim()) return fc;
    const q = searchTerm.toLowerCase();
    return {
      ...fc,
      features: fc.features.filter((f) =>
        String(f.properties?.name || '').toLowerCase().includes(q)
      ),
    };
  };

  const center: [number, number] = useMemo(
    () => (mapData ? [mapData.city.centerLat, mapData.city.centerLng] : [28.6139, 77.209]),
    [mapData]
  );
  const selectedCity = cities.find((city) => city.id === selectedCityId);
  const canEditSelectedCity = canWrite && selectedCity?.city_type === 'virtual';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/65 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedCityId}
            onChange={(e) => setSelectedCityId(e.target.value)}
            aria-label="Select city"
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
          >
            {cityLoading && <option value="">Loading cities...</option>}
            {!cityLoading && cities.length === 0 && <option value="">No cities available</option>}
            {cities.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          {cityError && <span className="text-xs text-red-400">{cityError}</span>}
          {mapError && <span className="text-xs text-red-400">{mapError}</span>}

          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Filter features by name..."
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="inline-flex items-center gap-1 text-slate-400">
            <Layers className="h-4 w-4 text-cyan-400" />
            Layers:
          </span>
          {(['zones', 'roads', 'intersections', 'buildings', 'facilities', 'utilities', 'signals'] as const).map((key) => (
            <label key={key} className="inline-flex items-center gap-1.5 text-slate-300 capitalize cursor-pointer">
              <input
                type="checkbox"
                checked={layersVisible[key]}
                onChange={(e) => setLayersVisible((prev) => ({ ...prev, [key]: e.target.checked }))}
              />
              {key}
            </label>
          ))}
          {canEditSelectedCity && selectedCityId && (
            <button
              type="button"
              onClick={() => setAddMode((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium ${
                addMode
                  ? 'bg-emerald-600 text-white'
                  : 'border border-cyan-500/40 bg-cyan-500/10 text-cyan-300'
              }`}
            >
              <PlusCircle className="h-4 w-4" />
              {addMode ? 'Click Map to Place Hospital' : 'Add Hospital'}
            </button>
          )}
          {canWrite && selectedCity?.city_type === 'real_osm' && (
            <span className="text-amber-300">Imported OpenStreetMap features are read-only.</span>
          )}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-4">
        <div className="relative lg:col-span-3 h-[560px] overflow-hidden rounded-xl border border-slate-800">
          <MapContainer key={selectedCityId || 'default'} center={center} zoom={13} className="h-full w-full">
            <TileLayer
              attribution={MAP_TILE_ATTRIBUTION}
              url={MAP_TILE_URL}
              errorTileUrl={MAP_TILE_ERROR_IMAGE}
              eventHandlers={{
                tileerror: () => {
                  setTileError(true);
                },
              }}
            />
            <MapClickHandler enabled={addMode} onPick={(lat, lng) => void handleAddOnClick(lat, lng)} />

            {mapData && layersVisible.zones && (
              <GeoJSON
                key={`zones-${mapData.layers.zones.features.length}-${searchTerm}`}
                data={filterFeatures(mapData.layers.zones) as never}
                style={{ color: '#06b6d4', weight: 1, fillOpacity: 0.12 }}
                onEachFeature={(feature, layer) => {
                  layer.on('click', () => setSelectedFeature(feature.properties || null));
                }}
              />
            )}
            {mapData && layersVisible.roads && (
              <GeoJSON
                key={`roads-${mapData.layers.roads.features.length}-${searchTerm}`}
                data={filterFeatures(mapData.layers.roads) as never}
                style={{ color: '#38bdf8', weight: 2.5 }}
                onEachFeature={(feature, layer) => {
                  layer.on('click', () => setSelectedFeature(feature.properties || null));
                }}
              />
            )}
            {mapData && layersVisible.buildings && (
              <GeoJSON
                key={`buildings-${mapData.layers.buildings.features.length}-${searchTerm}`}
                data={filterFeatures(mapData.layers.buildings) as never}
                style={{ color: '#94a3b8', weight: 1, fillOpacity: 0.45 }}
                onEachFeature={(feature, layer) => {
                  layer.on('click', () => setSelectedFeature(feature.properties || null));
                }}
              />
            )}
            {mapData && layersVisible.intersections && (
              <GeoJSON
                key={`intersections-${mapData.layers.intersections.features.length}-${searchTerm}`}
                data={filterFeatures(mapData.layers.intersections) as never}
                style={{ color: '#f59e0b', weight: 2, fillOpacity: 0.7 }}
                pointToLayer={(_feature, latlng) =>
                  new L.CircleMarker(latlng, { radius: 5, color: '#f59e0b', fillOpacity: 0.9 })
                }
                onEachFeature={(feature, layer) => {
                  layer.on('click', () => setSelectedFeature(feature.properties || null));
                }}
              />
            )}
            {mapData && layersVisible.facilities && (
              <GeoJSON
                key={`facilities-${mapData.layers.facilities.features.length}-${searchTerm}`}
                data={filterFeatures(mapData.layers.facilities) as never}
                onEachFeature={(feature, layer) => {
                  layer.on('click', () => setSelectedFeature(feature.properties || null));
                }}
              />
            )}
            {mapData && layersVisible.utilities && (
              <GeoJSON
                key={`utilities-${mapData.layers.utilities.features.length}-${searchTerm}`}
                data={filterFeatures(mapData.layers.utilities) as never}
                style={{ color: '#a78bfa', weight: 2, fillOpacity: 0.7 }}
                pointToLayer={(_feature, latlng) =>
                  new L.CircleMarker(latlng, { radius: 6, color: '#a78bfa', fillOpacity: 0.9 })
                }
                onEachFeature={(feature, layer) => {
                  layer.on('click', () => setSelectedFeature(feature.properties || null));
                }}
              />
            )}
            {mapData && layersVisible.signals && (
              <GeoJSON
                key={`signals-${mapData.layers.signals.features.length}-${searchTerm}`}
                data={filterFeatures(mapData.layers.signals) as never}
                style={{ color: '#22c55e', weight: 2, fillOpacity: 0.9 }}
                pointToLayer={(_feature, latlng) =>
                  new L.CircleMarker(latlng, { radius: 4, color: '#22c55e', fillOpacity: 1 })
                }
                onEachFeature={(feature, layer) => {
                  layer.on('click', () => setSelectedFeature(feature.properties || null));
                }}
              />
            )}
          </MapContainer>
          {tileError && (
            <div className="pointer-events-none absolute bottom-3 left-3 z-[1000] rounded-md border border-amber-700/60 bg-slate-950/90 px-3 py-2 text-xs text-amber-300">
              Basemap tiles could not load. Infrastructure data remains available.
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/65 p-4">
          <h3 className="text-sm font-semibold text-slate-200">Feature Inspector</h3>
          {selectedFeature ? (
            <div className="mt-3 space-y-2 text-xs">
              {Object.entries(selectedFeature).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-2 border-b border-slate-800/70 pb-1">
                  <span className="text-slate-400">{k}</span>
                  <span className="text-slate-200 font-medium">{String(v)}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-3 text-xs text-slate-400">
              Click any zone, road, building, or facility on the map to inspect its PostGIS attributes.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
