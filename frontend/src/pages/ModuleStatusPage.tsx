import { Link } from 'react-router-dom';
import { Layers } from 'lucide-react';

interface ModuleStatusPageProps {
  title: string;
  phase: string;
  description: string;
}

export function ModuleStatusPage({ title, phase, description }: ModuleStatusPageProps) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/65 p-8">
      <div className="flex items-center gap-3 text-cyan-400">
        <Layers className="h-6 w-6" />
        <span className="text-xs font-semibold uppercase tracking-wider">{phase}</span>
      </div>
      <h2 className="mt-3 text-2xl font-semibold text-slate-100">{title}</h2>
      <p className="mt-2 max-w-2xl text-sm text-slate-400">{description}</p>
      <div className="mt-6">
        <Link
          to="/"
          className="inline-flex items-center rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-4 py-2 text-sm font-medium text-cyan-300 hover:bg-cyan-500/20 transition-colors"
        >
          Return to System Health Dashboard
        </Link>
      </div>
    </div>
  );
}
