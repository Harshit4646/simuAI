import { useState, type ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Building2,
  Map,
  Box,
  Network,
  Car,
  Zap,
  HeartPulse,
  GitBranch,
  Bot,
  FileBarChart,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  Radio,
  LogOut,
  User,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useHealthMonitor } from '../hooks/useHealthMonitor';

const NAV_ITEMS = [
  { label: 'Dashboard', path: '/', icon: LayoutDashboard },
  { label: 'Cities', path: '/cities', icon: Building2 },
  { label: '2D City Map', path: '/map-2d', icon: Map },
  { label: '3D Digital Twin', path: '/twin-3d', icon: Box },
  { label: 'Infrastructure', path: '/infrastructure', icon: Network },
  { label: 'Traffic Simulation', path: '/traffic', icon: Car },
  { label: 'Energy & Utilities', path: '/energy', icon: Zap },
  { label: 'Accessibility', path: '/accessibility', icon: HeartPulse },
  { label: 'Scenario Manager', path: '/scenarios', icon: GitBranch },
  { label: 'AI City Manager', path: '/ai-manager', icon: Bot },
  { label: 'Reports', path: '/reports', icon: FileBarChart },
  { label: 'Settings', path: '/settings', icon: Settings },
];

export function ControlCenterLayout({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const { health, socketConnected } = useHealthMonitor();
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="flex min-h-screen bg-[#060b16] text-slate-100">
      <aside
        className={`flex flex-col border-r border-slate-800/80 bg-[#0a1122] transition-all duration-200 ${
          collapsed ? 'w-20' : 'w-64'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-800/80 px-4">
          {!collapsed && (
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500/15 border border-cyan-400/40 text-cyan-300 font-bold text-sm">
                SC
              </div>
              <div>
                <div className="text-sm font-semibold tracking-wide text-slate-100">SimuCity AI</div>
                <div className="text-[11px] text-cyan-400/80">Urban Digital Twin</div>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((prev) => !prev)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-800/70 hover:text-slate-100 transition-colors"
          >
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-3" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.path === '/'}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                      : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200 border border-transparent'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-slate-800/80 p-3 text-xs text-slate-400">
          <div className="flex items-center gap-2">
            <Radio className={`h-3.5 w-3.5 ${socketConnected ? 'text-emerald-400' : 'text-slate-500'}`} />
            {!collapsed && <span>{socketConnected ? 'Gateway Connected' : 'Gateway Offline'}</span>}
          </div>
          {!collapsed && (
            <div className="mt-1 text-[11px] text-slate-500">
              Platform Status: {health?.status === 'ok' ? 'Healthy' : health ? 'Degraded' : 'Checking...'}
            </div>
          )}
        </div>
      </aside>

      <div className="flex flex-1 flex-col min-w-0">
        <header className="flex h-16 items-center justify-between border-b border-slate-800/80 bg-[#09101f]/90 px-6 backdrop-blur">
          <div>
            <h1 className="text-base font-semibold text-slate-100">Smart City Control Center</h1>
            <p className="text-xs text-slate-400">Digital Twin & Multi-Agent Simulation Platform</p>
          </div>
          <div className="flex items-center gap-3 text-xs">
            {user && (
              <>
                <Link
                  to="/profile"
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-slate-200 hover:border-cyan-500/40"
                >
                  <User className="h-3.5 w-3.5 text-cyan-400" />
                  <span>{user.username}</span>
                  <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 text-[10px] uppercase text-cyan-300">
                    {user.role.replace('_', ' ')}
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-rose-200 hover:bg-rose-500/20 transition-colors"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Logout</span>
                </button>
              </>
            )}
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-6">{children}</main>
      </div>
    </div>
  );
}
