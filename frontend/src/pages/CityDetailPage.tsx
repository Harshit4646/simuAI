import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, MapPin, Save } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getCityApi, getCityStatisticsApi, updateCityApi, type CityInfrastructureStatistics } from '../services/cityApi';
import type { City } from '../types/city';

export function CityDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { hasPermission } = useAuth();
  const canWrite = hasPermission('cities:write');

  const [city, setCity] = useState<City | null>(null);
  const [statistics, setStatistics] = useState<CityInfrastructureStatistics | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    void Promise.all([getCityApi(id), getCityStatisticsApi(id)])
      .then(([c, cityStatistics]) => {
        setCity(c);
        setStatistics(cityStatistics);
        setName(c.name);
        setDescription(c.description || '');
      })
      .catch((e) => setErr(e instanceof Error ? e.message : 'Failed to load city'))
      .finally(() => setLoading(false));
  }, [id]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!id) return;
    setSaving(true);
    setMsg(null);
    setErr(null);
    try {
      const updated = await updateCityApi(id, {
        name: name.trim(),
        description: description.trim() || null,
      });
      setCity(updated);
      setMsg('City updated successfully.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to update city');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="text-sm text-slate-400">Loading city details...</div>;
  }
  if (!city) {
    return <div className="text-sm text-rose-300">{err || 'City not found'}</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Link to="/cities" className="inline-flex items-center gap-2 text-xs text-slate-400 hover:text-slate-200">
          <ArrowLeft className="h-4 w-4" />
          Back to Cities
        </Link>
        <Link
          to={`/map-2d?cityId=${city.id}`}
          className="inline-flex items-center gap-2 rounded-lg bg-cyan-600 px-4 py-2 text-sm font-medium text-white hover:bg-cyan-500"
        >
          <MapPin className="h-4 w-4" />
          Open Interactive 2D Map
        </Link>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/65 p-6">
        <h2 className="text-xl font-semibold text-slate-100">{city.name}</h2>
        <div className="mt-2 flex flex-wrap gap-4 text-xs text-slate-400">
          <span>Type: {city.city_type}</span>
          <span>Population: {city.estimated_population.toLocaleString()}</span>
          <span>Area: {city.area_sq_km} km²</span>
          <span>Center: {city.center_lat.toFixed(4)}, {city.center_lng.toFixed(4)}</span>
        </div>
        {city.osm_attribution && (
          <p className="mt-2 text-xs text-cyan-300">{city.osm_attribution}</p>
        )}
        <div
          role="group"
          aria-label="Infrastructure statistics"
          className="mt-4 grid grid-cols-3 gap-3 border-t border-slate-800 pt-4 text-xs"
        >
          <div className="text-slate-400">Buildings: <span className="font-semibold text-slate-100">{statistics?.buildings ?? 0}</span></div>
          <div className="text-slate-400">Roads: <span className="font-semibold text-slate-100">{statistics?.roads ?? 0}</span></div>
          <div className="text-slate-400">Facilities: <span className="font-semibold text-slate-100">{statistics?.facilities ?? 0}</span></div>
        </div>
      </div>

      {canWrite && (
        <form onSubmit={handleSave} className="rounded-xl border border-slate-800 bg-slate-900/65 p-6 space-y-4 max-w-xl">
          <h3 className="text-sm font-semibold text-slate-200">Edit City Information</h3>
          {msg && <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/30 p-3 text-xs text-emerald-200">{msg}</div>}
          {err && <div className="rounded-lg border border-rose-500/30 bg-rose-950/30 p-3 text-xs text-rose-200">{err}</div>}
          <div>
            <label className="block text-xs text-slate-400">City Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400">Description</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-cyan-600 px-4 py-2 text-sm font-medium text-white hover:bg-cyan-500 disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </form>
      )}
    </div>
  );
}
