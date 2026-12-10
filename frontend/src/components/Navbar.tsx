import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Shield, Radio, LogOut, Activity, MapPin, Truck } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { useI18n } from '../i18n/I18nContext';
import { LanguageSwitcher } from './LanguageSwitcher';

export function Navbar({ wsConnected }: { wsConnected: boolean }) {
  const { user, logout } = useAuth();
  const { t } = useI18n();
  const location = useLocation();

  if (!user) return null;

  const canCitizen = user.role === 'CITIZEN' || user.role === 'ADMIN';
  const canCommand = ['OPERATOR', 'DISPATCHER', 'ADMIN'].includes(user.role);
  const canField = user.role === 'FIELD_RESPONDER' || user.role === 'ADMIN';

  const navLink = (to: string, label: string, icon: React.ReactNode) => {
    const active = location.pathname.startsWith(to);
    return (
      <Link
        to={to}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
          active
            ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
            : 'text-slate-300 hover:bg-slate-800 border border-transparent'
        }`}
      >
        {icon}
        {label}
      </Link>
    );
  };

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950/90 backdrop-blur">
      <div className="max-w-7xl mx-auto px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <Shield className="w-6 h-6 text-cyan-400" />
            <div>
              <span className="font-bold tracking-wider text-white text-sm">AURA</span>
              <span className="hidden sm:inline text-xs text-slate-400 ml-2">
                {t('appSubtitle')}
              </span>
            </div>
          </div>

          <nav className="flex items-center gap-1.5 ml-2">
            {canCitizen && navLink('/citizen', t('citizenPortalTitle').split(' ')[0] + ' Portal', <MapPin className="w-3.5 h-3.5" />)}
            {canCommand && navLink('/command', 'Command Centre', <Activity className="w-3.5 h-3.5" />)}
            {canField && navLink('/field', 'Field Response', <Truck className="w-3.5 h-3.5" />)}
          </nav>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <LanguageSwitcher compact />

          <div
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs border ${
              wsConnected
                ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                : 'bg-slate-800 text-slate-400 border-slate-700'
            }`}
          >
            <Radio className={`w-3 h-3 ${wsConnected ? 'animate-pulse text-emerald-400' : ''}`} />
            <span>{wsConnected ? 'Live Sync' : 'Polling/Standby'}</span>
          </div>

          <div className="text-right hidden sm:block">
            <div className="text-xs font-semibold text-slate-200">{user.name}</div>
            <div className="text-[11px] text-cyan-400 font-mono">{user.role}</div>
          </div>

          <button
            onClick={logout}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
          >
            <LogOut className="w-3.5 h-3.5" />
            {t('signOut')}
          </button>
        </div>
      </div>
    </header>
  );
}
