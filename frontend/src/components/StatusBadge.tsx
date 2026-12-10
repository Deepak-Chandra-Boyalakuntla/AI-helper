import React from 'react';

const COLOR_MAP: Record<string, string> = {
  critical: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
  high: 'bg-orange-500/20 text-orange-300 border-orange-500/40',
  medium: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  low: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
  reported: 'bg-slate-500/20 text-slate-300 border-slate-500/40',
  verified: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  dispatched: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
  in_progress: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40',
  resolved: 'bg-teal-500/20 text-teal-300 border-teal-500/40',
  official: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  ai_estimate: 'bg-violet-500/20 text-violet-300 border-violet-500/40',
  simulated: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  'Awaiting Authorisation': 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  Sent: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
};

export const StatusBadge: React.FC<{ value: string; className?: string }> = ({ value, className = '' }) => {
  const cls = COLOR_MAP[value] || 'bg-slate-600/20 text-slate-300 border-slate-500/40';
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${cls} ${className}`}>
      {value.replace(/_/g, ' ')}
    </span>
  );
};
