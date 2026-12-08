import { Activity, CheckCircle2, XCircle, AlertTriangle } from 'lucide-react';

interface StatusCardProps {
  title: string;
  status: 'online' | 'offline' | 'warning';
  detail: string;
  subdetail?: string;
}

export function StatusCard({ title, status, detail, subdetail }: StatusCardProps) {
  const styles = {
    online: {
      border: 'border-emerald-500/30',
      badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
      icon: <CheckCircle2 className="h-5 w-5 text-emerald-400" />,
      label: 'Operational',
    },
    warning: {
      border: 'border-amber-500/30',
      badge: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
      icon: <AlertTriangle className="h-5 w-5 text-amber-400" />,
      label: 'Attention',
    },
    offline: {
      border: 'border-rose-500/30',
      badge: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
      icon: <XCircle className="h-5 w-5 text-rose-400" />,
      label: 'Offline',
    },
  }[status];

  return (
    <div className={`rounded-xl border ${styles.border} bg-slate-900/75 p-5 shadow-lg shadow-slate-950/50`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Activity className="h-4 w-4 text-cyan-400" />
          <h3 className="text-sm font-semibold text-slate-200">{title}</h3>
        </div>
        <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${styles.badge}`}>
          {styles.icon}
          {styles.label}
        </span>
      </div>
      <p className="mt-3 text-sm text-slate-300">{detail}</p>
      {subdetail && <p className="mt-1.5 text-xs text-slate-400 break-words">{subdetail}</p>}
    </div>
  );
}
