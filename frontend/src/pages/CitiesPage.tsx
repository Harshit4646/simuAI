import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Building2, Globe, MapPin, Plus, Search, Sparkles, Trash2 } from 'lucide-react';
import axios from 'axios';
import { useAuth } from '../context/AuthContext';
import {
  deleteCityApi,
  generateVirtualCityApi,
  importOsmCityApi,
  listCitiesApi,
} from '../services/cityApi';
import type { City } from '../types/city';

export function CitiesPage() {
  const { hasPermission } = useAuth();
  const canWrite = hasPermission('cities:write');

  const [cities, setCities] = useState<City[]>([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalMode, setModalMode] = useState<'none' | 'virtual' | 'osm'>('none');
  const [submitting, setSubmitting] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);

  // Virtual generator state
  const [vName, setVName] = useState('');
  const [vDesc, setVDesc] = useState('');
  const [vWidth, setVWidth] = useState(4);
  const [vHeight, setVHeight] = useState(4);
  const [vDensity, setVDensity] = useState(5);
  const [vZones, setVZones] = useState(4);
  const [vBuildings, setVBuildings] = useState(40);
  const [vSeed, setVSeed] = useState('42');

  // OSM import state
  const [oName, setOName] = useState('');
  const [oNorth, setONorth] = useState('28.625');
  const [oSouth, setOSouth] = useState('28.605');
  const [oEast, setOEast] = useState('77.220');
  const [oWest, setOWest] = useState('77.200');

  const loadCities = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await listCitiesApi({ search: search.trim() || undefined });
      setCities(res.cities);
      setTotal(res.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load cities');
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    void loadCities();
  }, [loadCities]);

  const handleGenerateVirtual = async (e: FormEvent) => {
    e.preventDefault();
    setFormErr(null);
    if (vName.trim().length < 2) {
      setFormErr('City name must be at least 2 characters.');
      return;
    }
    setSubmitting(true);
    try {
      await generateVirtualCityApi({
        name: vName.trim(),
        description: vDesc.trim() || undefined,
        centerLat: 28.6139,
        centerLng: 77.209,
        widthKm: vWidth,
        heightKm: vHeight,
        roadDensity: vDensity,
        numZones: vZones,
        numBuildings: vBuildings,
        seed: vSeed.trim() ? Number(vSeed) : undefined,
      });
      setModalMode('none');
      setVName('');
      setVDesc('');
      await loadCities();
    } catch (err) {
      setFormErr(
        axios.isAxiosError(err)
          ? err.response?.data?.error?.message || 'Virtual city generation failed'
          : 'Virtual city generation failed'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleImportOsm = async (e: FormEvent) => {
    e.preventDefault();
    setFormErr(null);
    if (oName.trim().length < 2) {
      setFormErr('City name must be at least 2 characters.');
      return;
    }
    setSubmitting(true);
    try {
      await importOsmCityApi({
        name: oName.trim(),
        north: Number(oNorth),
        south: Number(oSouth),
        east: Number(oEast),
        west: Number(oWest),
      });
      setModalMode('none');
      setOName('');
      await loadCities();
    } catch (err) {
      setFormErr(
        axios.isAxiosError(err)
          ? err.response?.data?.error?.message || 'OSM import failed'
          : 'OSM import failed'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (city: City) => {
    if (!window.confirm(`Delete "${city.name}" and all its roads, buildings, and facilities?`)) {
      return;
    }
    try {
      await deleteCityApi(city.id);
      await loadCities();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete city');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-slate-900/60 p-5">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">Digital Cities ({total})</h2>
          <p className="mt-1 text-sm text-slate-400">
            Generate deterministic virtual cities or import bounded OpenStreetMap regions into PostGIS.
          </p>
        </div>
        {canWrite && (
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => {
                setFormErr(null);
                setModalMode('virtual');
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-cyan-600 px-4 py-2 text-sm font-medium text-white hover:bg-cyan-500"
            >
              <Sparkles className="h-4 w-4" />
              Generate Virtual City
            </button>
            <button
              type="button"
              onClick={() => {
                setFormErr(null);
                setModalMode('osm');
              }}
              className="inline-flex items-center gap-2 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-4 py-2 text-sm font-medium text-cyan-300 hover:bg-cyan-500/20"
            >
              <Globe className="h-4 w-4" />
              Import OpenStreetMap
            </button>
          </div>
        )}
      </div>

      <div className="flex items-center gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search cities by name..."
            className="w-full rounded-lg border border-slate-800 bg-slate-900/80 py-2 pl-9 pr-3 text-sm text-slate-100 placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
          />
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-950/30 p-4 text-sm text-rose-200">{error}</div>
      )}

      {loading ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-8 text-center text-sm text-slate-400">
          Loading cities...
        </div>
      ) : cities.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-800 bg-slate-900/40 p-10 text-center">
          <Building2 className="mx-auto h-8 w-8 text-slate-500" />
          <p className="mt-3 text-sm text-slate-300">No cities found yet.</p>
          <p className="mt-1 text-xs text-slate-500">
            Use "Generate Virtual City" or "Import OpenStreetMap" above to create your first digital twin.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {cities.map((city) => (
            <div key={city.id} className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-base font-semibold text-slate-100">{city.name}</h3>
                  <span className="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-0.5 text-[11px] text-cyan-300">
                    {city.city_type === 'real_osm' ? 'OpenStreetMap' : 'Virtual'}
                  </span>
                </div>
                {city.description && <p className="mt-2 text-xs text-slate-400 line-clamp-2">{city.description}</p>}
                <div className="mt-4 grid grid-cols-2 gap-2 text-xs text-slate-400">
                  <div>Pop: {city.estimated_population.toLocaleString()}</div>
                  <div>Area: {city.area_sq_km} km²</div>
                </div>
              </div>

              <div className="mt-5 flex items-center justify-between gap-2 border-t border-slate-800 pt-3">
                <div className="flex gap-2">
                  <Link
                    to={`/cities/${city.id}`}
                    className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-200 hover:border-cyan-500/40"
                  >
                    Details
                  </Link>
                  <Link
                    to={`/map-2d?cityId=${city.id}`}
                    className="inline-flex items-center gap-1 rounded-lg bg-cyan-600/20 border border-cyan-500/30 px-3 py-1.5 text-xs text-cyan-300 hover:bg-cyan-600/30"
                  >
                    <MapPin className="h-3.5 w-3.5" />
                    2D Map
                  </Link>
                </div>
                {canWrite && (
                  <button
                    type="button"
                    onClick={() => void handleDelete(city)}
                    aria-label={`Delete ${city.name}`}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-300"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Virtual City Modal */}
      {modalMode === 'virtual' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <form onSubmit={handleGenerateVirtual} className="w-full max-w-lg rounded-2xl border border-slate-700 bg-[#0b1326] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-100">Generate Virtual City</h3>
              <button type="button" onClick={() => setModalMode('none')} className="text-xs text-slate-400 hover:text-slate-200">
                Close
              </button>
            </div>
            {formErr && <div className="rounded-lg border border-rose-500/30 bg-rose-950/40 p-3 text-xs text-rose-200">{formErr}</div>}

            <div>
              <label className="block text-xs text-slate-300">City Name</label>
              <input type="text" value={vName} onChange={(e) => setVName(e.target.value)} placeholder="MetroGrid Alpha" className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100" />
            </div>
            <div>
              <label className="block text-xs text-slate-300">Description</label>
              <input type="text" value={vDesc} onChange={(e) => setVDesc(e.target.value)} placeholder="4x4 km smart city testbed" className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100" />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-slate-300">Width (km)</label>
                <input type="number" step="0.5" value={vWidth} onChange={(e) => setVWidth(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-slate-100" />
              </div>
              <div>
                <label className="block text-xs text-slate-300">Height (km)</label>
                <input type="number" step="0.5" value={vHeight} onChange={(e) => setVHeight(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-slate-100" />
              </div>
              <div>
                <label className="block text-xs text-slate-300">Grid Density</label>
                <input type="number" min={3} max={12} value={vDensity} onChange={(e) => setVDensity(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-slate-100" />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-slate-300">Zones</label>
                <input type="number" min={2} max={12} value={vZones} onChange={(e) => setVZones(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-slate-100" />
              </div>
              <div>
                <label className="block text-xs text-slate-300">Buildings</label>
                <input type="number" min={5} max={300} value={vBuildings} onChange={(e) => setVBuildings(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-slate-100" />
              </div>
              <div>
                <label className="block text-xs text-slate-300">Seed (Optional)</label>
                <input type="number" value={vSeed} onChange={(e) => setVSeed(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-slate-100" />
              </div>
            </div>
            <button type="submit" disabled={submitting} className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-cyan-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-cyan-500 disabled:opacity-50">
              <Plus className="h-4 w-4" />
              {submitting ? 'Generating...' : 'Generate & Save City'}
            </button>
          </form>
        </div>
      )}

      {/* OSM Import Modal */}
      {modalMode === 'osm' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <form onSubmit={handleImportOsm} className="w-full max-w-lg rounded-2xl border border-slate-700 bg-[#0b1326] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-100">Import Bounded OpenStreetMap Area</h3>
              <button type="button" onClick={() => setModalMode('none')} className="text-xs text-slate-400 hover:text-slate-200">
                Close
              </button>
            </div>
            <p className="text-xs text-slate-400">
              Max span: 0.05° × 0.05° (~5.5 km). Attribution: © OpenStreetMap contributors (ODbL).
            </p>
            {formErr && <div className="rounded-lg border border-rose-500/30 bg-rose-950/40 p-3 text-xs text-rose-200">{formErr}</div>}

            <div>
              <label className="block text-xs text-slate-300">City Name</label>
              <input type="text" value={oName} onChange={(e) => setOName(e.target.value)} placeholder="Connaught Place Sector" className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-300">North Lat</label>
                <input type="text" value={oNorth} onChange={(e) => setONorth(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-slate-100" />
              </div>
              <div>
                <label className="block text-xs text-slate-300">South Lat</label>
                <input type="text" value={oSouth} onChange={(e) => setOSouth(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-slate-100" />
              </div>
              <div>
                <label className="block text-xs text-slate-300">East Lng</label>
                <input type="text" value={oEast} onChange={(e) => setOEast(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-slate-100" />
              </div>
              <div>
                <label className="block text-xs text-slate-300">West Lng</label>
                <input type="text" value={oWest} onChange={(e) => setOWest(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-slate-100" />
              </div>
            </div>
            <button type="submit" disabled={submitting} className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-cyan-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-cyan-500 disabled:opacity-50">
              <Globe className="h-4 w-4" />
              {submitting ? 'Importing from OSM...' : 'Import Bounded Area'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
