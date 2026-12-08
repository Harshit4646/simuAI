import { useEffect, useMemo, useRef, useState } from 'react';
import { Cpu, Download, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { jsPDF } from 'jspdf';
import * as Cesium from 'cesium';
import 'cesium/Build/Cesium/Widgets/widgets.css';
import { GeoJSON, MapContainer, TileLayer } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, CartesianGrid } from 'recharts';
import { listCitiesApi } from '../services/cityApi';
import {
  addScenarioChange,
  createBuilding,
  createFacility,
  createIntersection,
  createRoad,
  createScenario as createScenarioApi,
  createTrafficSignal,
  createUtility,
  deleteBuilding,
  deleteFacility,
  deleteIntersection,
  deleteRoad,
  deleteTrafficSignal,
  deleteUtility,
  getInfrastructure,
  listRecommendations,
  listRuns,
  listScenarios,
  getTrafficSimulation,
  listTrafficSimulations,
  runSimulation,
  startTrafficSimulation,
  updateRoad,
} from '../services/platformApi';
import type { City } from '../types/city';

type Module = '3d' | 'infrastructure' | 'traffic' | 'energy' | 'accessibility' | 'scenarios' | 'ai' | 'reports';

const titles: Record<Module, string> = {
  '3d': '3D Digital Twin',
  infrastructure: 'Infrastructure Management',
  traffic: 'Traffic Simulation',
  energy: 'Energy & Water Utilities',
  accessibility: 'Facility Accessibility',
  scenarios: 'What-If Scenario Manager',
  ai: 'Multi-Agent AI City Manager',
  reports: 'Analytics & PDF Reports',
};

export function PlatformPage({ module }: { module: Module }) {
  const [cities, setCities] = useState<City[]>([]);
  const [cityId, setCityId] = useState('');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const cesiumContainerRef = useRef<HTMLDivElement>(null);
  const cesiumViewerRef = useRef<Cesium.Viewer | null>(null);
  const [trafficProfile, setTrafficProfile] = useState<'normal' | 'peak_hour' | 'road_closure' | 'increased_demand'>('normal');
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [trafficDemand, setTrafficDemand] = useState(240);
  const [demandMultiplier, setDemandMultiplier] = useState(1);
  const [trafficRun, setTrafficRun] = useState<any>(null);

  useEffect(() => {
    listCitiesApi({ limit: 50 }).then((result) => {
      setCities(result.cities);
      if (result.cities[0]) setCityId(result.cities[0].id);
    }).catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    if (!cityId) return;
    setLoading(true);
    setError('');
    const load = async () => {
      if (module === 'infrastructure' || module === '3d') return getInfrastructure(cityId);
      if (module === 'scenarios') return { scenarios: await listScenarios(cityId) };
      if (module === 'ai') return { recommendations: await listRecommendations(cityId), runs: await listRuns(cityId) };
      if (module === 'reports') return { recommendations: await listRecommendations(cityId), runs: await listRuns(cityId) };
      if (module === 'traffic') {
        return { infrastructure: await getInfrastructure(cityId), runs: await listTrafficSimulations(cityId) };
      }
      if (module === 'energy' || module === 'accessibility') return { runs: await listRuns(cityId) };
      return null;
    };
    load().then(setData).catch((err) => setError(err?.response?.data?.error?.message || err.message)).finally(() => setLoading(false));
  }, [cityId, module]);

  useEffect(() => {
    if (module !== '3d' || !cesiumContainerRef.current || !data) return;
    cesiumViewerRef.current?.destroy();
    const viewer = new Cesium.Viewer(cesiumContainerRef.current, {
      animation: false,
      timeline: false,
      baseLayerPicker: false,
      geocoder: false,
      sceneModePicker: true,
      navigationHelpButton: false,
    });
    cesiumViewerRef.current = viewer;
    const buildings = data.buildings || [];
    if (buildings.length) {
      for (const building of buildings.slice(0, 300)) {
        const height = building.height_meters || 8;
        viewer.entities.add({
          position: Cesium.Cartesian3.fromDegrees(building.lng, building.lat, height / 2),
          box: {
            dimensions: new Cesium.Cartesian3(18, 18, height),
            material: Cesium.Color.fromCssColorString(building.height_is_estimated ? '#38bdf8' : '#64748b').withAlpha(0.85),
          },
        });
      }
      viewer.camera.flyTo({
        destination: Cesium.Cartesian3.fromDegrees(buildings[0].lng, buildings[0].lat, 1200),
        duration: 1,
      });
    }
    return () => {
      viewer.destroy();
      cesiumViewerRef.current = null;
    };
  }, [module, data]);

  const run = async () => {
    if (!cityId) return;
    setLoading(true);
    setError('');
    try {
      const result = await runSimulation({
        cityId,
        type: 'full_suite',
        parameters: { steps: 30, vehicleCount: 240, hourOfDay: 18, thresholdMinutes: 15 },
      });
      setData({ result, runs: await listRuns(cityId), recommendations: await listRecommendations(cityId) });
    } catch (err: any) {
      setError(err?.response?.data?.error?.message || err.message);
    } finally {
      setLoading(false);
    }
  };

  const startTraffic = async () => {
    if (!cityId) return;
    setLoading(true);
    setError('');
    try {
      const queued = await startTrafficSimulation({
        cityId,
        trafficProfile,
        durationMinutes,
        trafficDemand,
        demandMultiplier,
        closedRoadIds: trafficProfile === 'road_closure'
          ? (data?.infrastructure?.roads || []).slice(0, 1).map((road: any) => road.id)
          : [],
      });
      setTrafficRun(queued);
      let latest = queued;
      for (let attempt = 0; attempt < 30 && ['queued', 'running'].includes(latest.status); attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 500));
        latest = await getTrafficSimulation(queued.id);
        setTrafficRun(latest);
      }
      setData({
        ...data,
        runs: await listTrafficSimulations(cityId),
      });
    } catch (err: any) {
      setError(err?.response?.data?.error?.message || err.message);
    } finally {
      setLoading(false);
    }
  };

  const addHospital = async () => {
    if (!cityId) return;
    const city = cities.find((item) => item.id === cityId);
    if (!city) return;
    setLoading(true);
    try {
      await createFacility({ cityId, name: 'New Community Hospital', facilityType: 'hospital',
        capacity: 180, radius: 2500, lat: city.center_lat, lng: city.center_lng });
      setData(await getInfrastructure(cityId));
    } catch (err: any) {
      setError(err?.response?.data?.error?.message || err.message);
    } finally {
      setLoading(false);
    }
  };

  const removeFacility = async (id: string) => {
    await deleteFacility(id);
    setData(await getInfrastructure(cityId));
  };

  const refreshInfrastructure = async () => setData(await getInfrastructure(cityId));

  const addRoad = async () => {
    const city = cities.find((item) => item.id === cityId);
    if (!city) return;
    await createRoad({
      cityId,
      name: 'New Secondary Road',
      roadClass: 'secondary',
      lanes: 2,
      speedLimit: 50,
      capacity: 1200,
      length: 100,
      oneWay: false,
      status: 'open',
      coordinates: [[city.center_lng - 0.002, city.center_lat], [city.center_lng + 0.002, city.center_lat]],
    });
    await refreshInfrastructure();
  };

  const closeRoad = async (id: string) => {
    await updateRoad(id, { status: 'closed' });
    await refreshInfrastructure();
  };

  const addIntersection = async () => {
    const city = cities.find((item) => item.id === cityId);
    if (!city) return;
    await createIntersection({
      cityId, name: 'New Intersection', intersectionType: 'signalized',
      hasSignal: true, lat: city.center_lat, lng: city.center_lng,
    });
    await refreshInfrastructure();
  };

  const addBuilding = async () => {
    const city = cities.find((item) => item.id === cityId);
    if (!city) return;
    await createBuilding({
      cityId, name: 'New Mixed Building', category: 'mixed', floors: 4,
      estimatedOccupants: 80, lat: city.center_lat + 0.001, lng: city.center_lng + 0.001,
    });
    await refreshInfrastructure();
  };

  const addUtility = async () => {
    const city = cities.find((item) => item.id === cityId);
    if (!city) return;
    await createUtility({
      cityId, name: 'New Electricity Substation', assetType: 'electricity_substation',
      capacityValue: 20, capacityUnit: 'MW', status: 'active',
      lat: city.center_lat - 0.001, lng: city.center_lng - 0.001,
    });
    await refreshInfrastructure();
  };

  const addTrafficSignal = async () => {
    if (!data?.intersections?.[0]) return;
    await createTrafficSignal({
      cityId,
      intersectionId: data.intersections[0].id,
      cycleSeconds: 90,
      greenNsSeconds: 40,
      greenEwSeconds: 40,
      yellowSeconds: 5,
      isAdaptive: false,
      status: 'active',
    });
    await refreshInfrastructure();
  };

  const createScenario = async () => {
    if (!cityId) return;
    const scenario = await createScenarioApi({ cityId, name: `What-if ${new Date().toLocaleTimeString()}`,
      description: 'Scenario created from the control center' });
    await addScenarioChange(scenario.id, {
      targetEntityType: 'facility',
      actionType: 'create',
      changePayload: { facilityType: 'hospital', status: 'planned' },
    });
    setData({ scenarios: await listScenarios(cityId) });
  };

  const downloadReport = () => {
    const runs = data?.runs || [];
    const recommendations = data?.recommendations || [];
    const text = [
      'SimuCity AI - City Simulation Report',
      `City ID: ${cityId}`,
      `Generated: ${new Date().toISOString()}`,
      '',
      `Simulation runs: ${runs.length}`,
      `Recommendations: ${recommendations.length}`,
      ...recommendations.map((item: any, index: number) =>
        `${index + 1}. [${item.category}] ${item.title}\n${item.rationale}`),
    ].join('\n');
    const doc = new jsPDF();
    const lines = doc.splitTextToSize(text, 180);
    doc.setFontSize(11);
    doc.text(lines, 15, 20);
    doc.save(`simucity-report-${cityId}.pdf`);
  };

  const infraRows = useMemo(() => data ? [
    ['Roads', data.roads?.length || 0],
    ['Intersections', data.intersections?.length || 0],
    ['Buildings', data.buildings?.length || 0],
    ['Facilities', data.facilities?.length || 0],
    ['Utility assets', data.utilities?.length || 0],
  ] : [], [data]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.22em] text-cyan-400">Operations module</p>
          <h1 className="mt-1 text-2xl font-semibold text-slate-100">{titles[module]}</h1>
        </div>
        <select value={cityId} onChange={(event) => setCityId(event.target.value)} className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100">
          <option value="">Select city</option>
          {cities.map((city) => <option key={city.id} value={city.id}>{city.name}</option>)}
        </select>
      </div>

      {error && <div className="rounded-lg border border-red-800 bg-red-950/40 px-4 py-3 text-sm text-red-200">{error}</div>}

      {module === 'traffic' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-5">
            <div className="grid gap-3 md:grid-cols-5">
              <label className="text-xs text-slate-400">Traffic scenario
                <select value={trafficProfile} onChange={(event) => setTrafficProfile(event.target.value as typeof trafficProfile)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100">
                  <option value="normal">Normal traffic</option>
                  <option value="peak_hour">Peak-hour traffic</option>
                  <option value="road_closure">Road closure</option>
                  <option value="increased_demand">Increased demand</option>
                </select>
              </label>
              <label className="text-xs text-slate-400">Duration (minutes)
                <input type="number" min={1} max={360} value={durationMinutes} onChange={(event) => setDurationMinutes(Number(event.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100" />
              </label>
              <label className="text-xs text-slate-400">Synthetic vehicle demand
                <input type="number" min={0} max={100000} value={trafficDemand} onChange={(event) => setTrafficDemand(Number(event.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100" />
              </label>
              <label className="text-xs text-slate-400">Demand multiplier
                <input type="number" min={0.1} max={10} step={0.1} value={demandMultiplier} onChange={(event) => setDemandMultiplier(Number(event.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100" />
              </label>
              <div className="flex items-end">
                <button onClick={startTraffic} disabled={!cityId || loading} className="flex w-full items-center justify-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-sm font-semibold text-slate-950 disabled:opacity-50">
                  <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Start
                </button>
              </div>
            </div>
          </div>

          {trafficRun && (
            <TrafficResults run={trafficRun} roads={data?.infrastructure?.roads || []} city={cities.find((item) => item.id === cityId)} />
          )}

          {!trafficRun && data?.runs?.[0] && (
            <TrafficResults run={data.runs[0]} roads={data?.infrastructure?.roads || []} city={cities.find((item) => item.id === cityId)} />
          )}

          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-5">
            <h2 className="mb-3 font-semibold text-slate-100">Recent traffic simulations</h2>
            {data?.runs?.length ? data.runs.map((run: any) => (
              <button key={run.id} onClick={async () => setTrafficRun(await getTrafficSimulation(run.id))}
                className="mb-2 flex w-full items-center justify-between rounded-lg border border-slate-800 px-3 py-2 text-left">
                <span className="text-sm text-slate-200">{run.parameters?.trafficProfile || 'normal'} · {run.parameters?.durationMinutes || 30} min</span>
                <span className={`text-xs ${run.status === 'completed' ? 'text-emerald-400' : run.status === 'failed' ? 'text-red-400' : 'text-amber-400'}`}>{run.status}</span>
              </button>
            )) : <p className="text-sm text-slate-500">No traffic simulations have been run for this city.</p>}
          </div>
        </div>
      )}

      {(module === 'energy' || module === 'accessibility') && (
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-5">
          <p className="text-sm text-slate-400">This module is outside Phase 5. Phase 5 traffic results are available in the Traffic Simulation module.</p>
        </div>
      )}

      {module === 'infrastructure' && (
        <div className="space-y-4">
          <h2 className="text-sm font-semibold text-slate-300">Infrastructure inventory</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">{infraRows.map(([label, value]) => <Metric key={String(label)} label={String(label)} value={value as number} />)}
            <Metric label="Traffic signals" value={data?.signals?.length || 0} /></div>
          <div className="flex flex-wrap gap-2">
            <button onClick={addRoad} className="flex items-center gap-2 rounded-lg border border-cyan-700 px-3 py-2 text-sm text-cyan-300"><Plus className="h-4 w-4" /> Road</button>
            <button onClick={addIntersection} className="flex items-center gap-2 rounded-lg border border-cyan-700 px-3 py-2 text-sm text-cyan-300"><Plus className="h-4 w-4" /> Intersection</button>
            <button onClick={addBuilding} className="flex items-center gap-2 rounded-lg border border-cyan-700 px-3 py-2 text-sm text-cyan-300"><Plus className="h-4 w-4" /> Building</button>
            <button onClick={addHospital} className="flex items-center gap-2 rounded-lg border border-cyan-700 px-3 py-2 text-sm text-cyan-300"><Plus className="h-4 w-4" /> Public facility</button>
            <button onClick={addUtility} className="flex items-center gap-2 rounded-lg border border-cyan-700 px-3 py-2 text-sm text-cyan-300"><Plus className="h-4 w-4" /> Utility asset</button>
            <button onClick={addTrafficSignal} disabled={!data?.intersections?.length} className="flex items-center gap-2 rounded-lg border border-cyan-700 px-3 py-2 text-sm text-cyan-300 disabled:opacity-50"><Plus className="h-4 w-4" /> Traffic signal</button>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <InventoryCard title="Roads" items={data?.roads?.map((item: any) => ({ id: item.id, name: item.name, meta: `${item.road_class} · ${item.status}` }))} onDelete={async (id) => { await deleteRoad(id); await refreshInfrastructure(); }} onSecondary={closeRoad} secondaryLabel="Close" />
            <InventoryCard title="Intersections" items={data?.intersections?.map((item: any) => ({ id: item.id, name: item.name || 'Unnamed intersection', meta: item.intersection_type }))} onDelete={async (id) => { await deleteIntersection(id); await refreshInfrastructure(); }} />
            <InventoryCard title="Buildings" items={data?.buildings?.map((item: any) => ({ id: item.id, name: item.name || 'Unnamed building', meta: `${item.category} · ${item.floors} floors` }))} onDelete={async (id) => { await deleteBuilding(id); await refreshInfrastructure(); }} />
            <InventoryCard title="Public facilities" items={data?.facilities?.map((item: any) => ({ id: item.id, name: item.name, meta: `${item.facility_type} · ${item.status}` }))} onDelete={removeFacility} />
            <InventoryCard title="Utility assets" items={data?.utilities?.map((item: any) => ({ id: item.id, name: item.name, meta: `${item.asset_type} · ${item.capacity_value} ${item.capacity_unit}` }))} onDelete={async (id) => { await deleteUtility(id); await refreshInfrastructure(); }} />
            <InventoryCard title="Traffic signals" items={data?.signals?.map((item: any) => ({ id: item.id, name: `Signal ${item.id.slice(0, 8)}`, meta: `${item.cycle_seconds}s · ${item.status}` }))} onDelete={async (id) => { await deleteTrafficSignal(id); await refreshInfrastructure(); }} />
          </div>
        </div>
      )}

      {module === 'scenarios' && (
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-5">
          <button onClick={createScenario} disabled={!cityId} className="flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-sm font-semibold text-slate-950"><Plus className="h-4 w-4" /> Create scenario</button>
          <div className="mt-4 space-y-2">{data?.scenarios?.map((scenario: any) => (
            <div key={scenario.id} className="rounded-lg border border-slate-800 px-4 py-3"><p className="font-medium text-slate-200">{scenario.name}</p><p className="text-xs text-slate-500">{scenario.status}{scenario.is_baseline ? ' · baseline' : ''}</p></div>
          ))}</div>
        </div>
      )}

      {module === 'ai' && (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-5">
            <h2 className="mb-3 flex items-center gap-2 font-semibold text-slate-100"><Cpu className="h-4 w-4 text-cyan-400" /> Specialist findings</h2>
            <button onClick={run} className="mb-4 rounded-lg bg-cyan-500 px-3 py-2 text-sm font-semibold text-slate-950">Run and analyze</button>
            {data?.result?.agents?.executions?.map((execution: any) => (
              <div key={execution.agent_key} className="mb-2 rounded-lg border border-slate-800 p-3">
                <p className="text-sm font-medium text-slate-200">{execution.agent_key}</p>
                <p className="text-xs text-slate-500">{execution.structured_output?.findings?.join('. ')}</p>
              </div>
            ))}
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-5">
            <h2 className="mb-3 font-semibold text-slate-100">Recommendations</h2>
            {data?.recommendations?.map((item: any) => (
              <div key={item.id} className="mb-2 rounded-lg border border-slate-800 p-3"><p className="text-sm font-medium text-slate-200">{item.title}</p><p className="mt-1 text-xs text-slate-500">{item.rationale}</p><p className="mt-2 text-xs text-cyan-400">Rank {item.priority_rank} · {item.approval_status}</p></div>
            ))}
          </div>
        </div>
      )}

      {module === 'reports' && (
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-5">
          <button onClick={downloadReport} disabled={!cityId} className="flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-sm font-semibold text-slate-950"><Download className="h-4 w-4" /> Download report</button>
          <p className="mt-3 text-sm text-slate-400">{data?.runs?.length || 0} persisted simulation runs · {data?.recommendations?.length || 0} recommendations</p>
        </div>
      )}

      {module === '3d' && (
        <div ref={cesiumContainerRef} className="relative h-[520px] overflow-hidden rounded-xl border border-slate-800 bg-slate-950" />
      )}
    </div>
  );
}

function TrafficResults({ run, roads, city }: { run: any; roads: any[]; city?: City }) {
  const trafficResult = (run.results || []).find((result: any) => result.domain === 'traffic');
  const summary = trafficResult?.summary_metrics || {};
  const detailed = trafficResult?.detailed_metrics || {};
  const roadMetrics = detailed.road_metrics || [];
  const timeline = detailed.timeline || [];
  const congestedIds = trafficResult?.spatial_overlays?.congested_road_ids || [];
  const signalOptimization = detailed.signal_optimization || [];
  const center: [number, number] = city ? [city.center_lat, city.center_lng] : [28.6139, 77.209];

  const roadFeatures = roads
    .filter((road) => road.geom)
    .map((road) => ({
      type: 'Feature',
      geometry: road.geom,
      properties: road,
    }));

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Metric label="Synthetic vehicles" value={summary.synthetic_vehicle_demand ?? 0} />
        <Metric label="Processed" value={summary.total_vehicles_processed ?? 0} />
        <Metric label="Avg speed" value={`${summary.average_speed_kmh ?? 0} km/h`} />
        <Metric label="Avg travel" value={`${summary.average_travel_time_s ?? 0} s`} />
        <Metric label="Congestion" value={`${Math.round((summary.congestion_ratio || 0) * 100)}%`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <div className="h-[420px] overflow-hidden rounded-xl border border-slate-800">
          <MapContainer center={center} zoom={13} className="h-full w-full">
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
              url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            {roadFeatures.length > 0 && (
              <GeoJSON
                data={{ type: 'FeatureCollection', features: roadFeatures } as never}
                style={(feature: any) => {
                  const congested = congestedIds.includes(feature.properties.id);
                  return { color: congested ? '#ef4444' : '#22d3ee', weight: congested ? 5 : 3, opacity: 0.9 };
                }}
              />
            )}
          </MapContainer>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
          <h2 className="mb-3 font-semibold text-slate-100">Traffic volume over time</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={timeline}>
                <CartesianGrid stroke="#1e293b" />
                <XAxis dataKey="minute" stroke="#64748b" />
                <YAxis stroke="#64748b" />
                <Tooltip contentStyle={{ background: '#0f172a', border: '1px solid #334155' }} />
                <Line type="monotone" dataKey="vehicle_volume" stroke="#22d3ee" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="utilization" stroke="#f59e0b" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
          <h2 className="mb-3 font-semibold text-slate-100">Road-level traffic</h2>
          <div className="max-h-72 space-y-2 overflow-y-auto">
            {roadMetrics.map((metric: any) => (
              <div key={metric.road_id} className="rounded-lg border border-slate-800 px-3 py-2">
                <div className="flex justify-between text-sm"><span className="text-slate-200">{metric.road_id.slice(0, 8)}</span><span className={metric.congested ? 'text-red-400' : 'text-emerald-400'}>{metric.congested ? 'Congested' : 'Normal'}</span></div>
                <p className="mt-1 text-xs text-slate-500">{metric.volume} vehicles · {metric.average_speed_kmh} km/h · {metric.queue_length_meters} m queue</p>
              </div>
            ))}
            {roadMetrics.length === 0 && <p className="text-sm text-slate-500">No road-level metrics were produced.</p>}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
          <h2 className="mb-3 font-semibold text-slate-100">Baseline vs optimized signals</h2>
          <div className="max-h-72 space-y-2 overflow-y-auto">
            {signalOptimization.map((signal: any) => (
              <div key={signal.intersection_id} className="rounded-lg border border-slate-800 px-3 py-2">
                <p className="text-sm text-slate-200">Intersection {signal.intersection_id.slice(0, 8)}</p>
                <p className="mt-1 text-xs text-slate-500">Baseline: NS {signal.baseline.green_ns_seconds}s / EW {signal.baseline.green_ew_seconds}s</p>
                <p className="text-xs text-cyan-400">Optimized: NS {signal.optimized.green_ns_seconds}s / EW {signal.optimized.green_ew_seconds}s</p>
              </div>
            ))}
            {signalOptimization.length === 0 && <p className="text-sm text-slate-500">No traffic signals were available for optimization.</p>}
          </div>
        </div>
      </div>
    </div>
  );
}

function InventoryCard({
  title,
  items = [],
  onDelete,
  onSecondary,
  secondaryLabel,
}: {
  title: string;
  items?: Array<{ id: string; name: string; meta: string }>;
  onDelete: (id: string) => Promise<void>;
  onSecondary?: (id: string) => Promise<void>;
  secondaryLabel?: string;
}) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-5">
      <h2 className="mb-3 font-semibold text-slate-100">{title}</h2>
      {items.length === 0 ? (
        <p className="text-sm text-slate-500">No assets in this category.</p>
      ) : (
        <div className="space-y-2">
          {items.map((item) => (
            <div key={item.id} className="flex items-center justify-between rounded-lg border border-slate-800 px-3 py-2">
              <div>
                <p className="text-sm font-medium text-slate-200">{item.name}</p>
                <p className="text-xs text-slate-500">{item.meta}</p>
              </div>
              <div className="flex items-center gap-2">
                {onSecondary && (
                  <button onClick={() => void onSecondary(item.id)} className="rounded border border-amber-700 px-2 py-1 text-xs text-amber-300">{secondaryLabel}</button>
                )}
                <button onClick={() => void onDelete(item.id)} className="text-slate-500 hover:text-red-400" aria-label={`Delete ${item.name}`}>
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Metric({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-4">
      <p className="text-xs uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-2 text-2xl font-semibold text-slate-100">{value}</p>
    </div>
  );
}
