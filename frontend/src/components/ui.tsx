import React from 'react';
import { AlertTriangle, Loader2, Inbox } from 'lucide-react';

export function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    SUBMITTED: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
    UNDER_VERIFICATION: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
    VERIFIED: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
    ASSIGNED: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
    IN_PROGRESS: 'bg-violet-500/20 text-violet-300 border-violet-500/40',
    RESOLVED: 'bg-teal-500/20 text-teal-300 border-teal-500/40',
    REJECTED: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
    REOPENED: 'bg-orange-500/20 text-orange-300 border-orange-500/40',
    OPEN: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
    PARTIAL: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
    CLOSED: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
    AVAILABLE: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
    RESERVED: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
    DISPATCHED: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
    OFFLINE: 'bg-slate-600/30 text-slate-300 border-slate-500/40',
    RECOMMENDED: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
    APPROVED: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
    ACCEPTED: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
    EN_ROUTE: 'bg-violet-500/20 text-violet-300 border-violet-500/40',
    ON_SITE: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40',
    COMPLETED: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  };

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${
        styles[status] || 'bg-slate-700/50 text-slate-200 border-slate-600'
      }`}
    >
      {status}
    </span>
  );
}

export function SeverityBadge({ severity }: { severity: string }) {
  const styles: Record<string, string> = {
    CRITICAL: 'bg-rose-600/30 text-rose-200 border-rose-500/60',
    HIGH: 'bg-orange-600/30 text-orange-200 border-orange-500/60',
    MEDIUM: 'bg-amber-600/20 text-amber-200 border-amber-500/40',
    LOW: 'bg-slate-600/30 text-slate-300 border-slate-500/40',
  };

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-bold border ${
        styles[severity] || 'bg-slate-700 text-slate-200 border-slate-600'
      }`}
    >
      {severity}
    </span>
  );
}

export function LoadingState({ label = 'Loading operational data...' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-10 text-slate-400">
      <Loader2 className="w-5 h-5 animate-spin text-cyan-400" />
      <span className="text-sm">{label}</span>
    </div>
  );
}

export function EmptyState({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-10 px-4 text-center border border-dashed border-slate-800 rounded-xl bg-slate-900/40">
      <Inbox className="w-8 h-8 text-slate-500 mb-2" />
      <p className="text-sm font-medium text-slate-300">{title}</p>
      {subtitle && <p className="text-xs text-slate-500 mt-1 max-w-md">{subtitle}</p>}
    </div>
  );
}

export function ErrorBanner({ message, onDismiss }: { message: string; onDismiss?: () => void }) {
  if (!message) return null;
  return (
    <div className="flex items-start justify-between gap-3 p-3 rounded-lg bg-rose-950/60 border border-rose-500/50 text-rose-200 text-sm">
      <div className="flex items-center gap-2">
        <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
        <span>{message}</span>
      </div>
      {onDismiss && (
        <button onClick={onDismiss} className="text-xs underline text-rose-300 hover:text-white">
          Dismiss
        </button>
      )}
    </div>
  );
}
