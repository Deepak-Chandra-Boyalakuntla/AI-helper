import React from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  CloudOff,
  Database,
  HardDrive,
  PhoneCall,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { deleteOfflineReport } from '../services/offlineDb';
import {
  loadOperationalSnapshot,
  OFFLINE_SAFETY_GUIDES,
  OFFICIAL_HELPLINES,
} from '../services/offlineSafetyCache';

export const OfflineCenterPage: React.FC = () => {
  const {
    language,
    isOnline,
    simulatedOffline,
    setSimulatedOffline,
    offlineReports,
    pendingOfflineCount,
    isSyncingOffline,
    syncOfflineNow,
    refreshOfflineQueue,
    swRegistered,
    autoSyncOnReconnect,
    setAutoSyncOnReconnect,
    addToast,
  } = useApp();

  const snapshot = loadOperationalSnapshot();

  const handleDelete = async (clientReportId: string) => {
    await deleteOfflineReport(clientReportId);
    await refreshOfflineQueue();
    addToast('Removed local report entry from IndexedDB', 'info');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <CloudOff className="w-6 h-6 text-amber-400" />
            Offline Emergency Mode (PWA + IndexedDB)
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Create and queue emergency reports locally when internet is down, view cached safety instructions, and synchronize automatically on reconnect without duplicate incidents.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSimulatedOffline(!simulatedOffline)}
            className={`px-3 py-2 rounded-lg text-xs font-semibold border ${
              simulatedOffline
                ? 'bg-amber-600 text-white border-amber-400'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
            }`}
          >
            {simulatedOffline ? 'Switch Back to Online' : 'Simulate Offline Connectivity Loss'}
          </button>
          <button
            type="button"
            onClick={() => syncOfflineNow(true)}
            disabled={isSyncingOffline || !isOnline}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-semibold"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncingOffline ? 'animate-spin' : ''}`} />
            {isSyncingOffline ? 'Synchronizing...' : `Sync Queued Reports (${pendingOfflineCount})`}
          </button>
        </div>
      </div>

      {/* Connectivity & Storage Status Cards */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-1">
          <div className="text-slate-400 flex items-center gap-1.5">
            {isOnline ? <Wifi className="w-4 h-4 text-emerald-400" /> : <WifiOff className="w-4 h-4 text-rose-400" />}
            Connectivity Status
          </div>
          <div className={`text-lg font-bold ${isOnline ? 'text-emerald-400' : 'text-rose-400'}`}>
            {isOnline ? 'ONLINE' : 'OFFLINE MODE'}
          </div>
          <div className="text-[11px] text-slate-400">
            {simulatedOffline ? 'Simulated network disconnect active' : 'Real browser & /api/health detection'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-1">
          <div className="text-slate-400 flex items-center gap-1.5">
            <HardDrive className="w-4 h-4 text-cyan-400" />
            PWA Service Worker
          </div>
          <div className="text-lg font-bold text-white">
            {swRegistered ? 'Active & Caching Shell' : 'Registered / Browser Check'}
          </div>
          <div className="text-[11px] text-slate-400">Caches app shell, safety refs & viewed OSM tiles</div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-1">
          <div className="text-slate-400 flex items-center gap-1.5">
            <Database className="w-4 h-4 text-amber-400" />
            IndexedDB Queue
          </div>
          <div className="text-lg font-bold text-white">{pendingOfflineCount} Pending / {offlineReports.length} Total</div>
          <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer pt-0.5">
            <input
              type="checkbox"
              checked={autoSyncOnReconnect}
              onChange={(e) => setAutoSyncOnReconnect(e.target.checked)}
            />
            Auto-sync when online
          </label>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-2">
          <div className="text-slate-400 font-semibold">Create Offline Report</div>
          <div className="flex gap-2">
            <Link to="/report" className="flex-1 text-center py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold">
              Report Form
            </Link>
            <Link to="/sos" className="flex-1 text-center py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold">
              SOS Form
            </Link>
          </div>
        </div>
      </div>

      {/* Honest Offline Limitations Notice */}
      <div className="rounded-xl border border-rose-500/40 bg-rose-950/20 p-4 text-xs text-rose-200 space-y-1.5">
        <div className="font-bold flex items-center gap-2 text-rose-300">
          <ShieldAlert className="w-4 h-4" />
          Offline Delivery & Connectivity Boundary Notice
        </div>
        <p>
          <strong>Never assume an offline report has reached emergency services.</strong> Reports marked{' '}
          <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-semibold">PENDING SYNC</span> or{' '}
          <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 font-semibold">SYNC FAILED</span> are stored ONLY inside this device&apos;s IndexedDB and have NOT been received by authorised responders. Real-time weather monitoring, WhatsApp messaging, online AI agents, uncached live map tiles, and rescue-team dispatch all require internet connectivity. In life-threatening emergencies without connectivity, dial <strong>112</strong> directly via cellular voice.
        </p>
      </div>

      {/* IndexedDB Queued Reports List */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-bold text-sm text-white">Local IndexedDB Emergency Reports ({offlineReports.length})</h2>
          <span className="text-[11px] text-slate-400">Stored in browser IndexedDB (`resqnet_offline_db`)</span>
        </div>

        {offlineReports.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-400 rounded-lg border border-dashed border-slate-800">
            No offline reports queued yet. Toggle &quot;Simulate Offline&quot; (or switch browser DevTools to Offline) and submit a report on the{' '}
            <Link to="/report" className="text-cyan-400 underline">Emergency Report</Link> page to test offline persistence and sync.
          </div>
        ) : (
          <div className="space-y-3">
            {offlineReports.map((rep) => {
              const isSynced = rep.sync_status === 'SYNCED';
              const isFailed = rep.sync_status === 'SYNC FAILED';
              return (
                <div
                  key={rep.client_report_id}
                  className={`rounded-xl border p-4 text-xs space-y-2 ${
                    isSynced
                      ? 'border-emerald-500/40 bg-emerald-950/15'
                      : isFailed
                      ? 'border-rose-500/40 bg-rose-950/20'
                      : 'border-amber-500/40 bg-amber-950/15'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-full font-bold border ${
                          isSynced
                            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                            : isFailed
                            ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                            : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                        }`}
                      >
                        {rep.sync_status}
                      </span>
                      <span className="font-mono text-slate-400">{rep.client_report_id}</span>
                      <span className="px-2 py-0.5 rounded bg-slate-800 text-cyan-300 uppercase font-semibold">
                        {rep.hazard_type} ({Math.round(rep.local_confidence * 100)}% local rule match)
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      {isSynced ? (
                        <span className="inline-flex items-center gap-1 text-emerald-300 font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Received by Backend ({rep.server_report_code})
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-amber-300 font-semibold">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          Local Device Only — Not Yet Delivered
                        </span>
                      )}
                      {isSynced && (
                        <button
                          onClick={() => handleDelete(rep.client_report_id)}
                          title="Remove synced record from local queue"
                          className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="font-semibold text-white">{rep.title}</div>
                  <div className="text-slate-300">{rep.description}</div>
                  <div className="text-[11px] text-slate-400 flex flex-wrap gap-3">
                    <span>Location: {rep.location.name} ({rep.location.latitude}, {rep.location.longitude})</span>
                    <span>Recorded Offline: {new Date(rep.recorded_offline_at).toLocaleString()}</span>
                    <span>Rule Note: {rep.local_classification_note}</span>
                  </div>
                  {rep.sync_error && (
                    <div className="text-rose-300 bg-rose-950/40 border border-rose-500/30 rounded p-2">
                      Last Sync Error (report preserved): {rep.sync_error}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Cached Offline Emergency Safety Instructions & Official Helplines */}
      <div className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
          <h2 className="font-bold text-sm text-white">
            Cached Multilingual Safety Instructions (Available Offline — {language.toUpperCase()})
          </h2>
          <div className="grid sm:grid-cols-2 gap-3">
            {OFFLINE_SAFETY_GUIDES.map((g) => (
              <div key={g.hazard} className="rounded-lg border border-slate-800 bg-slate-950/70 p-3.5 space-y-2 text-xs">
                <div className="font-bold text-cyan-400">{g.title[language]}</div>
                <ul className="list-disc list-inside space-y-1 text-slate-300">
                  {g.steps[language].map((st, idx) => (
                    <li key={idx}>{st}</li>
                  ))}
                </ul>
                <div className="text-[10px] text-slate-500">{g.sourceNote}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-2.5 text-xs">
            <div className="font-bold text-sm text-white flex items-center gap-2">
              <PhoneCall className="w-4 h-4 text-emerald-400" />
              Official Emergency Helplines (Voice Call)
            </div>
            {OFFICIAL_HELPLINES.map((h) => (
              <div key={h.number} className="flex items-center justify-between p-2 rounded bg-slate-950/60 border border-slate-800">
                <span className="text-slate-300">{h.label}</span>
                <span className="font-mono font-bold text-emerald-400">{h.number}</span>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-2 text-xs">
            <div className="font-bold text-sm text-white">Last Cached Shelter Snapshot</div>
            {snapshot ? (
              <>
                <div className="text-[11px] text-slate-400">
                  Cached at: {new Date(snapshot.updatedAt).toLocaleString()}
                </div>
                <div className="space-y-1.5">
                  {snapshot.shelters.slice(0, 4).map((s: any) => (
                    <div key={s.id} className="p-2 rounded bg-slate-950/60 border border-slate-800">
                      <div className="font-semibold text-white">{s.name}</div>
                      <div className="text-[11px] text-slate-400">
                        Beds Free: {s.available_beds}/{s.capacity} • {s.district}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="text-slate-400">Connect once while online to cache shelter & alert snapshots.</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
