import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bot,
  Building2,
  Car,
  FileBarChart,
  GitBranch,
  HeartPulse,
  Map,
  Network,
  RefreshCw,
  Route,
  Server,
  Zap,
  Box,
  LayoutDashboard,
  Settings,
} from 'lucide-react';
import { StatusCard } from '../components/StatusCard';
import { useAuth } from '../context/AuthContext';
import { useHealthMonitor } from '../hooks/useHealthMonitor';
import { fetchDashboardOverviewApi } from '../services/api';
import type { DashboardOverview } from '../types/auth';

const MODULE_LINKS = [
  { label: 'Dashboard', path: '/', icon: LayoutDashboard, desc: 'Control center overview' },
  { label: 'Cities', path: '/cities', icon: Building2, desc: 'Virtual & OSM cities' },
  { label: '2D City Map', path: '/map-2d', icon: Map, desc: 'Leaflet spatial view' },
  { label: '3D Digital Twin', path: '/twin-3d', icon: Box, desc: 'Local procedural 3D city editor' },
  { label: 'Infrastructure', path: '/infrastructure', icon: Network, desc: 'Roads & utilities' },
  { label: 'Traffic Simulation', path: '/traffic', icon: Car, desc: 'NetworkX traffic flow' },
  { label: 'Energy & Utilities', path: '/energy', icon: Zap, desc: 'Electricity & water' },
  { label: 'Accessibility', path: '/accessibility', icon: HeartPulse, desc: 'Facility coverage' },
  { label: 'Scenario Manager', path: '/scenarios', icon: GitBranch, desc: 'What-if comparisons' },
  { label: 'AI City Manager', path: '/ai-manager', icon: Bot, desc: 'Multi-agent analysis' },
  { label: 'Reports', path: '/reports', icon: FileBarChart, desc: 'PDF export & logs' },
  { label: 'Settings', path: '/settings', icon: Settings, desc: 'Profile & RBAC' },
];

export function DashboardPage() {
  const { user } = useAuth();
  const { health, loading, error, socketConnected, refreshHealth } = useHealthMonitor();
  const [overview, setOverview] = useState<DashboardOverview | null>(null);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  const loadOverview = async () => {
    setOverviewError(null);
    try {
      const data = await fetchDashboardOverviewApi();
      setOverview(data);
    } catch (err) {
      setOverviewError(err instanceof Error ? err.message : 'Unable to load dashboard metrics');
    }
  };

  useEffect(() => {
    void loadOverview();
  }, []);

  const handleRefresh = async () => {
    await Promise.all([refreshHealth(), loadOverview()]);
  };

  const backendStatus = error ? 'offline' : health ? 'online' : 'warning';
  const dbStatus = health?.dependencies.database.connected
    ? health.dependencies.database.postgisInstalled
      ? 'online'
      : 'warning'
    : 'offline';
  const simStatus = health?.dependencies.simulationService.reachable ? 'online' : 'offline';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-slate-900/60 p-5">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">
            Welcome back, {user?.full_name || 'Operator'}
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Role: <span className="text-cyan-300 font-medium capitalize">{user?.role.replace('_', ' ')}</span> · Live PostgreSQL/PostGIS & Python simulation telemetry.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleRefresh()}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg bg-cyan-600 px-4 py-2 text-sm font-medium text-white hover:bg-cyan-500 disabled:opacity-50 transition-colors"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          {loading ? 'Refreshing...' : 'Refresh Telemetry'}
        </button>
      </div>

      {overviewError && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-950/30 p-4 text-sm text-amber-200">
          {overviewError}
        </div>
      )}

      {/* Real PostgreSQL City Overview Counts */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Total Cities</span>
            <Building2 className="h-4 w-4 text-cyan-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-100">{overview?.counts.cities ?? 0}</div>
          <div className="mt-1 text-xs text-slate-500">Stored in PostGIS</div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Total Buildings</span>
            <Box className="h-4 w-4 text-cyan-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-100">{overview?.counts.buildings ?? 0}</div>
          <div className="mt-1 text-xs text-slate-500">Footprints & centroids</div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Total Roads</span>
            <Route className="h-4 w-4 text-cyan-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-100">{overview?.counts.roads ?? 0}</div>
          <div className="mt-1 text-xs text-slate-500">Navigable network edges</div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Total Facilities</span>
            <HeartPulse className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-100">{overview?.counts.facilities ?? 0}</div>
          <div className="mt-1 text-xs text-slate-500">Hospitals, schools & civic</div>
        </div>
      </div>

      {/* System Health Cards */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatusCard
          title="Node.js Express API"
          status={backendStatus}
          detail={error ? 'Backend API unreachable' : `Service: ${health?.service || 'Checking...'}`}
          subdetail={health?.timestamp ? `Last checked: ${new Date(health.timestamp).toLocaleTimeString()}` : undefined}
        />

        <StatusCard
          title="PostgreSQL + PostGIS"
          status={dbStatus}
          detail={
            health?.dependencies.database.connected
              ? health.dependencies.database.postgisInstalled
                ? `Connected (PostGIS ${health.dependencies.database.postgisVersion})`
                : 'PostgreSQL connected, PostGIS extension missing'
              : 'Database disconnected'
          }
          subdetail={health?.dependencies.database.error}
        />

        <StatusCard
          title="Python Simulation Service"
          status={simStatus}
          detail={
            health?.dependencies.simulationService.reachable
              ? `FastAPI status: ${health.dependencies.simulationService.status}`
              : 'Simulation service unreachable'
          }
          subdetail={health?.dependencies.simulationService.error}
        />

        <StatusCard
          title="Socket.IO Real-Time Bus"
          status={socketConnected ? 'online' : 'offline'}
          detail={socketConnected ? 'WebSocket channel open' : 'WebSocket not connected'}
          subdetail="Streams simulation progress and agent events"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Recent Simulation Runs */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-200">Recent Simulation Runs</h3>
            <span className="text-xs text-slate-400">{overview?.counts.simulationRuns ?? 0} total</span>
          </div>
          {overview && overview.recentSimulations.length > 0 ? (
            <div className="mt-4 space-y-2.5">
              {overview.recentSimulations.map((sim) => (
                <div key={sim.id} className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/60 px-3.5 py-2.5 text-xs">
                  <div>
                    <div className="font-medium text-slate-200 capitalize">{sim.simulation_type.replace('_', ' ')}</div>
                    <div className="text-slate-400">{sim.city_name || sim.city_id}</div>
                  </div>
                  <span className="rounded-full border border-slate-700 px-2.5 py-0.5 text-[11px] text-cyan-300">
                    {sim.status}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-4 rounded-lg border border-dashed border-slate-800 p-6 text-center text-xs text-slate-400">
              No simulation runs recorded yet. Create a city in Phase 3 and run a simulation to see results here.
            </div>
          )}
        </div>

        {/* AI Agent Status */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
            <Server className="h-4 w-4 text-cyan-400" />
            <span>Multi-Agent AI Registry ({overview?.aiAgents.length ?? 0} Agents)</span>
          </div>
          <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
            {(overview?.aiAgents ?? []).map((agent) => (
              <div
                key={agent.id}
                className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-200">{agent.name}</span>
                  <span className={agent.is_enabled ? 'text-emerald-400' : 'text-slate-500'}>
                    {agent.is_enabled ? 'Enabled' : 'Disabled'}
                  </span>
                </div>
                <div className="mt-1 text-[11px] text-slate-400">{agent.specialty}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Quick Navigation to All 12 Modules */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
        <h3 className="text-sm font-semibold text-slate-200">Quick Navigation — Platform Modules</h3>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
          {MODULE_LINKS.map((mod) => {
            const Icon = mod.icon;
            return (
              <Link
                key={mod.path}
                to={mod.path}
                className="flex items-start gap-3 rounded-lg border border-slate-800 bg-slate-950/60 p-3 hover:border-cyan-500/40 hover:bg-slate-900 transition-colors"
              >
                <Icon className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
                <div>
                  <div className="text-xs font-semibold text-slate-200">{mod.label}</div>
                  <div className="text-[11px] text-slate-400">{mod.desc}</div>
                </div>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
