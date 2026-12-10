import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bot,
  Compass,
  Map,
  MessageSquare,
  Mic,
  ShieldCheck,
  Siren,
  Warehouse,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { apiRequest } from '../services/api';
import { loadOperationalSnapshot } from '../services/offlineSafetyCache';
import { StatusBadge } from '../components/StatusBadge';

export const LandingPage: React.FC = () => {
  const { t, language, isOnline, pendingOfflineCount } = useApp();
  const [analytics, setAnalytics] = useState<any>(null);
  const [alerts, setAlerts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isOnline) {
      const snap = loadOperationalSnapshot();
      if (snap) setAlerts(snap.alerts || []);
      setLoading(false);
      return;
    }
    Promise.all([apiRequest('/api/analytics'), apiRequest('/api/alerts')])
      .then(([an, al]) => {
        setAnalytics(an);
        setAlerts(al.items || []);
      })
      .catch(() => {
        const snap = loadOperationalSnapshot();
        if (snap) setAlerts(snap.alerts || []);
      })
      .finally(() => setLoading(false));
  }, [isOnline]);

  const kpis = analytics?.kpis;

  return (
    <div className="space-y-8">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-2xl border border-slate-800 bg-gradient-to-br from-slate-900 via-slate-900 to-blue-950/60 p-6 md:p-10">
        <div className="max-w-3xl space-y-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 text-xs font-semibold">
            <ShieldCheck className="w-4 h-4" />
            {t('tagline')}
          </div>
          <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight text-white">
            {t('heroTitle')}
          </h1>
          <p className="text-slate-300 text-sm md:text-base leading-relaxed">
            {t('heroSubtitle')}
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Link
              to="/report"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm shadow-lg shadow-blue-600/25"
            >
              <AlertTriangle className="w-4 h-4" />
              {t('reportEmergencyBtn')}
            </Link>
            <Link
              to="/sos"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-semibold text-sm shadow-lg shadow-rose-600/25"
            >
              <Siren className="w-4 h-4" />
              {t('sosBtn')}
            </Link>
            <Link
              to="/map"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold text-sm border border-slate-700"
            >
              <Map className="w-4 h-4" />
              {t('openMapBtn')}
            </Link>
            <Link
              to="/offline"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-600/20 hover:bg-amber-600/30 text-amber-300 font-semibold text-sm border border-amber-500/40"
            >
              {t('navOffline')} {pendingOfflineCount > 0 ? `(${pendingOfflineCount})` : ''}
            </Link>
          </div>
        </div>
      </section>

      {/* Live Backend KPI Strip */}
      <section className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: 'Total Incidents (DB)', value: loading ? '—' : kpis?.total_incidents ?? 0, sub: `${kpis?.active_emergencies ?? 0} active` },
          { label: 'AI Agents Orchestrated', value: '22', sub: `${kpis?.agent_executions ?? 0} logged runs` },
          { label: 'Pending Dispatch Approvals', value: loading ? '—' : kpis?.pending_dispatch_approvals ?? 0, sub: 'Human-in-the-loop required' },
          { label: 'Shelter Beds Available', value: loading ? '—' : Math.max(0, (kpis?.shelter_capacity ?? 0) - (kpis?.shelter_occupancy ?? 0)), sub: `${kpis?.inventory_shortages ?? 0} stock shortages` },
        ].map((card) => (
          <div key={card.label} className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="text-xs text-slate-400 font-medium">{card.label}</div>
            <div className="text-2xl font-bold mt-1 text-white">{card.value}</div>
            <div className="text-xs text-cyan-400 mt-1">{card.sub}</div>
          </div>
        ))}
      </section>

      {/* Quick Workflows */}
      <section className="grid md:grid-cols-3 gap-4">
        {[
          {
            title: 'Multilingual Voice & Text Reporting',
            desc: 'Report floods, cyclones, fires, or medical emergencies in English, Telugu, or Hindi with automatic translation and coordinate confirmation.',
            to: '/voice',
            icon: Mic,
            cta: 'Open Voice Reporting',
          },
          {
            title: 'WhatsApp Emergency Assistant',
            desc: 'Test the complete stateful WhatsApp Business Cloud API flow (HI -> Telugu -> Flood Report -> Location Confirm -> Live Status Updates).',
            to: '/whatsapp',
            icon: MessageSquare,
            cta: 'Launch WhatsApp Simulator',
          },
          {
            title: '22-Agent AI Command Centre',
            desc: 'Watch the Central Coordinator orchestrate Hazard, Risk, Weather, Inventory, Route, Vehicle, Shelter, and Communication agents.',
            to: '/admin',
            icon: Compass,
            cta: 'Open Admin Command Centre',
          },
          {
            title: 'Personal AI Safety Assistant',
            desc: 'Get hazard-specific safety preparedness guidance with clear distinction between official alerts and AI-generated advice.',
            to: '/assistant',
            icon: Bot,
            cta: 'Ask Safety Assistant',
          },
          {
            title: 'Supply Chain & Relief Logistics',
            desc: 'Track warehouse inventory shortages, approve relief orders, assign simulated vehicles, and inspect blocked-road bypass routes.',
            to: '/relief-orders',
            icon: Warehouse,
            cta: 'Manage Relief Orders',
          },
          {
            title: 'Disaster Simulation Lab',
            desc: 'Simulate floods, cyclones, fires, earthquakes, or landslides with what-if blocked roads and stock shortages.',
            to: '/simulation',
            icon: Activity,
            cta: 'Run Simulation',
          },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.to}
              to={item.to}
              className="group rounded-xl border border-slate-800 bg-slate-900/60 hover:border-blue-500/50 p-5 flex flex-col justify-between transition-colors"
            >
              <div className="space-y-2.5">
                <div className="w-10 h-10 rounded-lg bg-blue-500/10 border border-blue-500/30 flex items-center justify-center text-blue-400">
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className="font-semibold text-base text-white">{item.title}</h3>
                <p className="text-xs text-slate-400 leading-relaxed">{item.desc}</p>
              </div>
              <div className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-cyan-400 group-hover:gap-2 transition-all">
                {item.cta} <ArrowRight className="w-3.5 h-3.5" />
              </div>
            </Link>
          );
        })}
      </section>

      {/* Active Warnings */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-white">Active Multi-Hazard Warnings & Advisories</h2>
            <p className="text-xs text-slate-400">
              Clearly distinguishes Official Guidance, AI Estimates, and Simulated Demo Alerts. Earthquakes are never claimed as AI-predictable.
            </p>
          </div>
          <Link to="/monitoring" className="text-xs font-semibold text-cyan-400 hover:underline">
            View Live Monitor
          </Link>
        </div>
        <div className="grid md:grid-cols-3 gap-3">
          {alerts.slice(0, 6).map((a) => {
            const localizedMsg =
              language === 'te' && a.message_te
                ? a.message_te
                : language === 'hi' && a.message_hi
                ? a.message_hi
                : a.message;
            return (
              <div key={a.id} className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <StatusBadge value={a.source_type} />
                  <StatusBadge value={a.severity} />
                </div>
                <div className="font-semibold text-sm text-white">{a.title}</div>
                <p className="text-xs text-slate-300 leading-relaxed">{localizedMsg}</p>
                <div className="text-[11px] text-slate-500">
                  {a.area_name} • {a.source_name}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
