import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bot,
  CloudOff,
  Compass,
  FlaskConical,
  Home,
  LayoutDashboard,
  LogIn,
  LogOut,
  Map,
  Menu,
  MessageSquare,
  Mic,
  Moon,
  Navigation,
  Package,
  PhoneCall,
  Radio,
  RefreshCw,
  Settings,
  ShieldAlert,
  Siren,
  Sun,
  Tent,
  Truck,
  Users,
  Warehouse,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { LanguageCode } from '../translations';

export const CommandLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    user,
    logout,
    language,
    setLanguage,
    t,
    theme,
    toggleTheme,
    toasts,
    wsConnected,
    isOnline,
    simulatedOffline,
    setSimulatedOffline,
    pendingOfflineCount,
    isSyncingOffline,
    syncOfflineNow,
  } = useApp();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const navGroups = [
    {
      label: 'Public & Reporting',
      items: [
        { to: '/', label: t('navHome'), icon: Home },
        { to: '/offline', label: t('navOffline'), icon: CloudOff, badge: pendingOfflineCount },
        { to: '/report', label: t('navReport'), icon: AlertTriangle },
        { to: '/sos', label: t('navSos'), icon: Siren },
        { to: '/voice', label: t('navVoice'), icon: Mic },
        { to: '/whatsapp', label: t('navWhatsapp'), icon: MessageSquare },
        { to: '/assistant', label: t('navAssistant'), icon: Bot },
      ],
    },
    {
      label: 'Command & Intelligence',
      items: [
        { to: '/map', label: t('navMap'), icon: Map },
        { to: '/monitoring', label: t('navMonitoring'), icon: Activity },
        { to: '/admin', label: t('navAdmin'), icon: LayoutDashboard },
        { to: '/rescue', label: t('navRescue'), icon: ShieldAlert },
        { to: '/incidents', label: t('navIncidents'), icon: Radio },
        { to: '/agents', label: t('navAgents'), icon: Compass },
      ],
    },
    {
      label: 'Logistics & Operations',
      items: [
        { to: '/inventory', label: t('navInventory'), icon: Warehouse },
        { to: '/relief-orders', label: t('navRelief'), icon: Package },
        { to: '/vehicles', label: t('navVehicles'), icon: Truck },
        { to: '/routes', label: t('navRoutes'), icon: Navigation },
        { to: '/shelters', label: t('navShelters'), icon: Tent },
        { to: '/volunteers', label: t('navVolunteers'), icon: Users },
        { to: '/communications', label: t('navComms'), icon: PhoneCall },
      ],
    },
    {
      label: 'Lab & System',
      items: [
        { to: '/simulation', label: t('navSimulation'), icon: FlaskConical },
        { to: '/analytics', label: t('navAnalytics'), icon: BarChart3 },
        { to: '/settings', label: t('navSettings'), icon: Settings },
      ],
    },
  ];

  const isDark = theme === 'dark';

  return (
    <div className={`min-h-screen flex ${isDark ? 'bg-slate-950 text-slate-100' : 'bg-slate-50 text-slate-900'}`}>
      {/* Mobile Sidebar Overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/60 z-40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-50 w-64 flex-shrink-0 border-r transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        } ${isDark ? 'bg-slate-900/95 border-slate-800' : 'bg-white border-slate-200'} flex flex-col`}
      >
        <div className="p-4 border-b border-slate-800/70 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-blue-600 to-cyan-500 flex items-center justify-center shadow-lg shadow-blue-500/20">
              <ShieldAlert className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="font-bold tracking-tight text-sm leading-tight">RESQNET AI</div>
              <div className="text-[10px] text-cyan-400 font-medium">COMMAND & RELIEF</div>
            </div>
          </Link>
          <button onClick={() => setSidebarOpen(false)} className="lg:hidden p-1 rounded hover:bg-slate-800">
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-5">
          {navGroups.map((group) => (
            <div key={group.label}>
              <div className="px-2 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                {group.label}
              </div>
              <div className="space-y-0.5">
                {group.items.map((item: any) => {
                  const Icon = item.icon;
                  const active = location.pathname === item.to;
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      onClick={() => setSidebarOpen(false)}
                      className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors ${
                        active
                          ? 'bg-blue-600 text-white shadow-sm'
                          : isDark
                          ? 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                          : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon className="w-4 h-4 flex-shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.badge > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500 text-slate-950">
                          {item.badge}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="p-3 border-t border-slate-800/70 text-xs">
          {user ? (
            <div className="space-y-2">
              <div className="px-2 py-1.5 rounded-lg bg-slate-800/60">
                <div className="font-semibold truncate">{user.full_name}</div>
                <div className="text-[11px] text-cyan-400 uppercase">{user.role}</div>
              </div>
              <button
                onClick={logout}
                className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
              >
                <LogOut className="w-3.5 h-3.5" /> Sign Out
              </button>
            </div>
          ) : (
            <Link
              to="/login"
              className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium"
            >
              <LogIn className="w-3.5 h-3.5" /> {t('navLogin')}
            </Link>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Topbar */}
        <header
          className={`sticky top-0 z-30 border-b px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 backdrop-blur ${
            isDark ? 'bg-slate-900/85 border-slate-800' : 'bg-white/90 border-slate-200'
          }`}
        >
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => setSidebarOpen(true)} className="lg:hidden p-1.5 rounded-lg border border-slate-700">
              <Menu className="w-5 h-5" />
            </button>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-500/15 text-amber-400 border border-amber-500/30">
              <FlaskConical className="w-3.5 h-3.5" />
              {t('demoBadge')}
            </span>

            {/* Connectivity / Offline Indicator */}
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                isOnline
                  ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                  : 'bg-rose-500/20 text-rose-300 border-rose-500/40 animate-pulse'
              }`}
            >
              {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              {isOnline ? (wsConnected ? 'ONLINE • Live' : 'ONLINE') : 'OFFLINE MODE'}
            </span>

            {/* Offline Simulation Toggle for local PWA testing */}
            <button
              type="button"
              onClick={() => setSimulatedOffline(!simulatedOffline)}
              title="Simulate internet loss locally to test PWA Offline Mode & IndexedDB sync"
              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition ${
                simulatedOffline
                  ? 'bg-amber-600 text-white border-amber-400'
                  : 'bg-slate-800/80 text-slate-300 border-slate-700 hover:bg-slate-700'
              }`}
            >
              {simulatedOffline ? 'Simulated Offline: ON (Reconnect)' : 'Test Offline Mode'}
            </button>
          </div>

          <div className="flex items-center gap-2">
            {pendingOfflineCount > 0 && (
              <button
                type="button"
                onClick={() => syncOfflineNow(true)}
                disabled={isSyncingOffline || !isOnline}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white text-xs font-semibold"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncingOffline ? 'animate-spin' : ''}`} />
                {pendingOfflineCount} {t('pendingSyncLabel')}
              </button>
            )}

            <Link
              to="/sos"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-sm"
            >
              <Siren className="w-3.5 h-3.5" /> SOS
            </Link>

            {/* Global Language Selector */}
            <div className="inline-flex rounded-lg border border-slate-700/70 overflow-hidden text-xs">
              {(
                [
                  { code: 'en', label: 'EN' },
                  { code: 'te', label: 'తెలుగు' },
                  { code: 'hi', label: 'हिंदी' },
                ] as { code: LanguageCode; label: string }[]
              ).map((lang) => (
                <button
                  key={lang.code}
                  onClick={() => setLanguage(lang.code)}
                  className={`px-2.5 py-1.5 font-medium transition-colors ${
                    language === lang.code
                      ? 'bg-blue-600 text-white'
                      : isDark
                      ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {lang.label}
                </button>
              ))}
            </div>

            <button
              onClick={toggleTheme}
              title="Toggle Dark/Light Theme"
              className={`p-2 rounded-lg border ${isDark ? 'border-slate-700 hover:bg-slate-800' : 'border-slate-300 hover:bg-slate-100'}`}
            >
              {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-700" />}
            </button>
          </div>
        </header>

        {/* Global OFFLINE MODE Banner */}
        {!isOnline && (
          <div className="bg-amber-950/90 border-b border-amber-500/50 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-200">
            <div className="flex items-center gap-2">
              <CloudOff className="w-4 h-4 text-amber-400 flex-shrink-0" />
              <span>{t('offlineBanner')}</span>
            </div>
            <div className="flex items-center gap-2">
              <Link
                to="/offline"
                className="px-2.5 py-1 rounded bg-amber-500 text-slate-950 font-bold hover:bg-amber-400"
              >
                Open Offline Hub ({pendingOfflineCount} queued)
              </Link>
            </div>
          </div>
        )}

        <main className="flex-1 p-4 md:p-6 max-w-[1600px] w-full mx-auto">{children}</main>
      </div>

      {/* Toast Container */}
      <div className="fixed bottom-4 right-4 z-50 space-y-2 max-w-sm">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`px-4 py-3 rounded-xl shadow-xl border text-xs font-medium backdrop-blur ${
              toast.type === 'error'
                ? 'bg-rose-950/95 border-rose-500/50 text-rose-200'
                : toast.type === 'success'
                ? 'bg-emerald-950/95 border-emerald-500/50 text-emerald-200'
                : toast.type === 'warning'
                ? 'bg-amber-950/95 border-amber-500/50 text-amber-200'
                : 'bg-slate-900/95 border-slate-700 text-slate-100'
            }`}
          >
            {toast.message}
          </div>
        ))}
      </div>
    </div>
  );
};
